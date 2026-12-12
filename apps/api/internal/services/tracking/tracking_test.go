package tracking_test

import (
	"math/rand"
	"testing"
	"time"

	"github.com/faikbinaj/parcel-tracker/api/internal/repositories"
	"github.com/faikbinaj/parcel-tracker/api/internal/services/tracking"
	"github.com/stretchr/testify/assert"
)

var noon = time.Date(2026, 12, 9, 12, 0, 0, 0, time.UTC)

func at(hours float64) time.Time {
	return noon.Add(time.Duration(hours * float64(time.Hour)))
}

func TestApplies(t *testing.T) {
	tests := []struct {
		name    string
		current tracking.State
		status  string
		at      time.Time
		want    bool
	}{
		{"a later event moves the status", tracking.State{Status: "CREATED", OccurredAt: at(0)}, "PICKED_UP", at(1), true},
		{"the first carrier event applies even if the carrier's clock is behind ours", tracking.State{Status: "CREATED", OccurredAt: at(0)}, "PICKED_UP", at(-0.01), true},
		{"an older event that arrives late does not move it back", tracking.State{Status: "IN_TRANSIT", OccurredAt: at(5)}, "PICKED_UP", at(1), false},
		{"an event at the same instant does not replace the current one", tracking.State{Status: "IN_TRANSIT", OccurredAt: at(5)}, "OUT_FOR_DELIVERY", at(5), false},
		{"an exception is a status like any other", tracking.State{Status: "IN_TRANSIT", OccurredAt: at(5)}, "EXCEPTION", at(6), true},
		{"an exception can be followed by a later event", tracking.State{Status: "EXCEPTION", OccurredAt: at(6)}, "IN_TRANSIT", at(7), true},
		{"an older exception that arrives late is only history", tracking.State{Status: "OUT_FOR_DELIVERY", OccurredAt: at(8)}, "EXCEPTION", at(6), false},
		{"a later event may carry an earlier stage: time decides, not rank", tracking.State{Status: "OUT_FOR_DELIVERY", OccurredAt: at(8)}, "IN_TRANSIT", at(9), true},
		{"delivery applies", tracking.State{Status: "OUT_FOR_DELIVERY", OccurredAt: at(8)}, "DELIVERED", at(9), true},
		{"a delivery that arrives late still applies", tracking.State{Status: "IN_TRANSIT", OccurredAt: at(10)}, "DELIVERED", at(9), true},
		{"nothing follows delivered: a later event", tracking.State{Status: "DELIVERED", OccurredAt: at(9)}, "IN_TRANSIT", at(10), false},
		{"nothing follows delivered: an exception", tracking.State{Status: "DELIVERED", OccurredAt: at(9)}, "EXCEPTION", at(10), false},
		{"nothing follows delivered: a second delivery", tracking.State{Status: "DELIVERED", OccurredAt: at(9)}, "DELIVERED", at(11), false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			assert.Equal(t, tt.want, tracking.Applies(tt.current, tt.status, tt.at))
		})
	}
}

// The rule spells "DELIVERED" itself to avoid an import cycle; this keeps the two spellings equal.
func TestApplies_UsesTheSameDeliveredStatusAsTheRepository(t *testing.T) {
	current := tracking.State{Status: repositories.StatusDelivered, OccurredAt: at(0)}

	assert.False(t, tracking.Applies(current, repositories.StatusInTransit, at(1)))
	assert.True(t, tracking.Applies(tracking.State{Status: repositories.StatusCreated, OccurredAt: at(5)}, repositories.StatusDelivered, at(1)))
}

type event struct {
	status string
	at     time.Time
}

func replay(events []event) string {
	state := tracking.State{Status: "CREATED", OccurredAt: at(0)}
	for _, e := range events {
		if tracking.Applies(state, e.status, e.at) {
			state = tracking.State{Status: e.status, OccurredAt: e.at}
		}
	}
	return state.Status
}

// The property the webhook depends on: whatever order the carrier delivers events in, the status ends the same.
func TestApplies_FinalStatusDoesNotDependOnArrivalOrder(t *testing.T) {
	histories := map[string]struct {
		events []event
		want   string
	}{
		"delivered": {
			events: []event{{"PICKED_UP", at(1)}, {"IN_TRANSIT", at(2)}, {"EXCEPTION", at(3)}, {"IN_TRANSIT", at(4)}, {"OUT_FOR_DELIVERY", at(5)}, {"DELIVERED", at(6)}},
			want:   "DELIVERED",
		},
		"delivered, with a stray scan timed after the delivery": {
			events: []event{{"PICKED_UP", at(1)}, {"IN_TRANSIT", at(2)}, {"DELIVERED", at(3)}, {"IN_TRANSIT", at(4)}},
			want:   "DELIVERED",
		},
		"still on its way": {
			events: []event{{"PICKED_UP", at(1)}, {"IN_TRANSIT", at(2)}, {"EXCEPTION", at(3)}, {"IN_TRANSIT", at(4)}},
			want:   "IN_TRANSIT",
		},
		// Every event is timed before the creation: the carrier's clock is behind.
		"carrier clock behind ours": {
			events: []event{{"PICKED_UP", at(-3)}, {"IN_TRANSIT", at(-2)}, {"OUT_FOR_DELIVERY", at(-1)}},
			want:   "OUT_FOR_DELIVERY",
		},
		"stopped by an exception": {
			events: []event{{"PICKED_UP", at(1)}, {"IN_TRANSIT", at(2)}, {"OUT_FOR_DELIVERY", at(3)}, {"EXCEPTION", at(4)}},
			want:   "EXCEPTION",
		},
	}
	for name, h := range histories {
		t.Run(name, func(t *testing.T) {
			rng := rand.New(rand.NewSource(1))
			for i := 0; i < 200; i++ {
				shuffled := append([]event(nil), h.events...)
				rng.Shuffle(len(shuffled), func(a, b int) { shuffled[a], shuffled[b] = shuffled[b], shuffled[a] })

				assert.Equal(t, h.want, replay(shuffled), "arrival order %v", shuffled)
			}
		})
	}
}
