package main

import (
	"bytes"
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/faikbinaj/parcel-tracker/api/internal/handlers"
	"github.com/faikbinaj/parcel-tracker/api/internal/middleware"
	"github.com/faikbinaj/parcel-tracker/api/internal/repositories"
	"github.com/faikbinaj/parcel-tracker/api/internal/services/tracking"
	"github.com/faikbinaj/parcel-tracker/api/internal/testsupport"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const knownTracking = "PT-100234"

// memoryEvents applies the real status rule in memory, so scenarios run against the real handler without PostgreSQL.
type memoryEvents struct {
	mu      sync.Mutex
	seen    map[string]bool
	state   tracking.State
	history []repositories.CarrierEvent
}

func (m *memoryEvents) Record(_ context.Context, e repositories.CarrierEvent) (repositories.RecordResult, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if e.TrackingNumber != knownTracking {
		return "", repositories.ErrRecordNotFound
	}
	if m.seen[e.EventID] {
		return repositories.EventDuplicate, nil
	}
	m.seen[e.EventID] = true
	m.history = append(m.history, e)
	if tracking.Applies(m.state, e.Status, e.OccurredAt) {
		m.state = tracking.State{Status: e.Status, OccurredAt: e.OccurredAt}
		return repositories.EventApplied, nil
	}
	return repositories.EventRecorded, nil
}

func newAPI(t *testing.T) (*httptest.Server, *memoryEvents) {
	t.Helper()
	logger := testsupport.DiscardLogger()
	events := &memoryEvents{seen: map[string]bool{}, state: tracking.State{Status: repositories.StatusCreated}}
	h := handlers.New(logger, middleware.New(logger, testsupport.NewFakeUsers()), &testsupport.FakeShipments{}, events, &testsupport.FakeHealth{},
		handlers.Config{Env: "test", Version: "test", WebhookSecret: testsupport.WebhookSecret})
	srv := httptest.NewServer(h.Routes())
	t.Cleanup(srv.Close)
	return srv, events
}

func simulate(t *testing.T, srv *httptest.Server, scenario, secret string) (int, string) {
	t.Helper()
	var out bytes.Buffer
	opts := options{url: srv.URL, secret: secret, tracking: knownTracking, scenario: scenario, spacing: time.Second}
	failed, err := run(opts, srv.Client(), &out, "test", time.Now(), func(time.Duration) {})
	require.NoError(t, err)
	return failed, out.String()
}

// Every scenario, run against the real webhook handler, must get exactly the answers it expects.
func TestRun_EveryScenarioGetsTheExpectedAnswers(t *testing.T) {
	for _, name := range scenarioNames() {
		t.Run(name, func(t *testing.T) {
			srv, _ := newAPI(t)

			failed, out := simulate(t, srv, name, testsupport.WebhookSecret)

			assert.Zero(t, failed, out)
			assert.Contains(t, out, "answered as expected")
		})
	}
}

func TestRun_FinalStatusPerScenario(t *testing.T) {
	tests := []struct {
		scenario   string
		wantStatus string
		wantStored int
	}{
		{"happy-path", "DELIVERED", 4},
		{"exception", "OUT_FOR_DELIVERY", 5},
		// Five calls, two distinct events.
		{"duplicates", "IN_TRANSIT", 2},
		{"out-of-order", "OUT_FOR_DELIVERY", 3},
		{"after-delivery", "DELIVERED", 3},
		{"bad-signature", "CREATED", 0},
		{"unknown-tracking", "CREATED", 0},
	}
	for _, tt := range tests {
		t.Run(tt.scenario, func(t *testing.T) {
			srv, events := newAPI(t)

			simulate(t, srv, tt.scenario, testsupport.WebhookSecret)

			assert.Equal(t, tt.wantStatus, events.state.Status)
			assert.Len(t, events.history, tt.wantStored)
		})
	}
}

func TestRun_OutOfOrder_SendsTheNewerEventFirst(t *testing.T) {
	srv, events := newAPI(t)

	_, out := simulate(t, srv, "out-of-order", testsupport.WebhookSecret)

	require.Len(t, events.history, 3)
	assert.True(t, events.history[0].OccurredAt.After(events.history[1].OccurredAt), "the first call carries the later time")
	assert.Contains(t, out, "recorded")
}

// A simulator with the wrong secret is told so on every call, and reports failure.
func TestRun_WrongSecret_ReportsUnexpectedAnswers(t *testing.T) {
	srv, events := newAPI(t)

	failed, out := simulate(t, srv, "happy-path", "not-the-secret")

	assert.Equal(t, 4, failed)
	assert.Contains(t, out, "UNEXPECTED, wanted 200")
	assert.Empty(t, events.history)
}

func TestRun_APIUnreachable_ReturnsAnError(t *testing.T) {
	srv, _ := newAPI(t)
	url := srv.URL
	srv.Close()
	opts := options{url: url, secret: "s", tracking: knownTracking, scenario: "happy-path", spacing: time.Second}

	_, err := run(opts, http.DefaultClient, io.Discard, "test", time.Now(), func(time.Duration) {})

	assert.ErrorContains(t, err, "could not reach the API")
}

func TestRun_WaitsBetweenCallsButNotBeforeTheFirst(t *testing.T) {
	srv, _ := newAPI(t)
	var pauses []time.Duration
	opts := options{url: srv.URL, secret: testsupport.WebhookSecret, tracking: knownTracking, scenario: "happy-path", delay: 3 * time.Second, spacing: time.Second}

	_, err := run(opts, srv.Client(), io.Discard, "test", time.Now(), func(d time.Duration) { pauses = append(pauses, d) })

	require.NoError(t, err)
	assert.Equal(t, []time.Duration{3 * time.Second, 3 * time.Second, 3 * time.Second}, pauses)
}

// Without --delay the happy path is slow on purpose: each stage must be watchable in the app.
func TestRun_HappyPath_WaitsSixtyToNinetySecondsByDefault(t *testing.T) {
	srv, _ := newAPI(t)
	var pauses []time.Duration
	var out bytes.Buffer
	opts := options{url: srv.URL, secret: testsupport.WebhookSecret, tracking: knownTracking, scenario: "happy-path", delay: delayFromScenario, spacing: time.Second}

	_, err := run(opts, srv.Client(), &out, "test", time.Now(), func(d time.Duration) { pauses = append(pauses, d) })

	require.NoError(t, err)
	require.Len(t, pauses, 3)
	for _, p := range pauses {
		assert.GreaterOrEqual(t, p, 60*time.Second)
		assert.LessOrEqual(t, p, 90*time.Second)
	}
	assert.Contains(t, out.String(), "next event in")
}

func TestRun_OtherScenariosKeepTheShortDefaultPause(t *testing.T) {
	srv, _ := newAPI(t)
	var pauses []time.Duration
	opts := options{url: srv.URL, secret: testsupport.WebhookSecret, tracking: knownTracking, scenario: "exception", delay: delayFromScenario, spacing: time.Second}

	_, err := run(opts, srv.Client(), io.Discard, "test", time.Now(), func(d time.Duration) { pauses = append(pauses, d) })

	require.NoError(t, err)
	assert.Equal(t, []time.Duration{defaultPause, defaultPause, defaultPause, defaultPause}, pauses)
}

// Each happy-path event carries the time it was sent, so the app shows when a stage really arrived.
func TestRun_HappyPath_StampsEventsWhenTheyAreSent(t *testing.T) {
	srv, events := newAPI(t)
	start := time.Date(2026, 12, 12, 10, 0, 0, 0, time.UTC)
	opts := options{url: srv.URL, secret: testsupport.WebhookSecret, tracking: knownTracking, scenario: "happy-path", delay: 40 * time.Second, spacing: time.Second}

	_, err := run(opts, srv.Client(), io.Discard, "test", start, func(time.Duration) {})

	require.NoError(t, err)
	require.Len(t, events.history, 4)
	for i, e := range events.history {
		assert.Equal(t, start.Add(time.Duration(i)*40*time.Second), e.OccurredAt.UTC())
	}
}

func TestScenarioPause_StaysWithinItsBounds(t *testing.T) {
	sc := scenario{minPause: 30 * time.Second, maxPause: 45 * time.Second}
	seen := map[time.Duration]bool{}

	for i := 0; i < 500; i++ {
		p := sc.pause()
		require.GreaterOrEqual(t, p, 30*time.Second)
		require.LessOrEqual(t, p, 45*time.Second)
		seen[p] = true
	}

	assert.Greater(t, len(seen), 1, "the pause varies")
	assert.Equal(t, defaultPause, scenario{}.pause())
}

func TestBuilder_EventsEndNowAndNeverLieInTheFuture(t *testing.T) {
	now := time.Date(2026, 12, 12, 10, 0, 0, 0, time.UTC)

	for _, name := range scenarioNames() {
		t.Run(name, func(t *testing.T) {
			steps := scenarios[name].build(builder{tracking: knownTracking, runID: "r", end: now, spacing: time.Minute})

			require.NotEmpty(t, steps)
			for _, s := range steps {
				at, err := time.Parse(time.RFC3339Nano, s.event.OccurredAt)
				require.NoError(t, err)
				assert.False(t, at.After(now), "%s is in the future", s.event.EventID)
				assert.True(t, strings.HasPrefix(s.event.EventID, "sim-r-"))
			}
		})
	}
}

func TestParseFlags(t *testing.T) {
	env := func(values map[string]string) func(string) string {
		return func(key string) string { return values[key] }
	}

	t.Run("defaults, with the secret from the environment", func(t *testing.T) {
		opts, err := parseFlags([]string{"--tracking", "PT-1"}, env(map[string]string{"WEBHOOK_SECRET": "s3cret"}), io.Discard)

		require.NoError(t, err)
		assert.Equal(t, options{url: "http://localhost:8080", secret: "s3cret", tracking: "PT-1", scenario: "happy-path", delay: delayFromScenario, spacing: time.Second}, opts)
	})

	t.Run("--secret wins over the environment", func(t *testing.T) {
		opts, err := parseFlags([]string{"--tracking", "PT-1", "--secret", "flag"}, env(map[string]string{"WEBHOOK_SECRET": "env"}), io.Discard)

		require.NoError(t, err)
		assert.Equal(t, "flag", opts.secret)
	})

	t.Run("unknown-tracking needs no tracking number", func(t *testing.T) {
		_, err := parseFlags([]string{"--scenario", "unknown-tracking", "--secret", "s"}, env(nil), io.Discard)

		assert.NoError(t, err)
	})

	failures := []struct {
		name string
		args []string
		want string
	}{
		{"no tracking number", []string{"--secret", "s"}, "--tracking is required"},
		{"no secret", []string{"--tracking", "PT-1"}, "no webhook secret"},
		{"unknown scenario", []string{"--tracking", "PT-1", "--secret", "s", "--scenario", "teleport"}, `unknown scenario "teleport"`},
		{"zero spacing", []string{"--tracking", "PT-1", "--secret", "s", "--spacing", "0s"}, "--spacing must be greater than zero"},
	}
	for _, tt := range failures {
		t.Run(tt.name, func(t *testing.T) {
			_, err := parseFlags(tt.args, env(nil), io.Discard)

			assert.ErrorContains(t, err, tt.want)
		})
	}
}
