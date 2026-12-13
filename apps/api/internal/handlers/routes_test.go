package handlers

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/faikbinaj/parcel-tracker/api/internal/middleware"
	"github.com/faikbinaj/parcel-tracker/api/internal/testsupport"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const testVersion = "9.9.9-test"

func newTestHandlers() *Handlers {
	h, _ := newTestHandlersWithShipments()
	return h
}

// Returns the fake store too, so tests can assert on what was written or make it fail.
func newTestHandlersWithShipments() (*Handlers, *testsupport.FakeShipments) {
	logger := testsupport.DiscardLogger()
	mw := middleware.New(logger, testsupport.NewFakeUsers())
	shipments := &testsupport.FakeShipments{}
	return New(logger, mw, shipments, &testsupport.FakeEvents{}, &testsupport.FakeHealth{}, testConfig()), shipments
}

func testConfig() Config {
	return Config{Env: "test", Version: testVersion, WebhookSecret: testsupport.WebhookSecret}
}

func newTestHandlersWithEvents() (*Handlers, *testsupport.FakeEvents) {
	logger := testsupport.DiscardLogger()
	mw := middleware.New(logger, testsupport.NewFakeUsers())
	events := &testsupport.FakeEvents{}
	return New(logger, mw, &testsupport.FakeShipments{}, events, &testsupport.FakeHealth{}, testConfig()), events
}

// do sends a request through the full middleware chain and returns the recorded response.
func do(t *testing.T, h *Handlers, method, target, authorization string) *httptest.ResponseRecorder {
	t.Helper()
	return doBody(t, h, method, target, authorization, "")
}

func doBody(t *testing.T, h *Handlers, method, target, authorization, body string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(method, target, strings.NewReader(body))
	if authorization != "" {
		req.Header.Set("Authorization", authorization)
	}
	rec := httptest.NewRecorder()
	h.Routes().ServeHTTP(rec, req)
	return rec
}

func TestHealthcheck_IsPublic(t *testing.T) {
	h := newTestHandlers()

	rec := do(t, h, http.MethodGet, "/healthz", "")

	require.Equal(t, http.StatusOK, rec.Code)
	body := testsupport.DecodeJSON(t, rec)
	assert.Equal(t, "available", body["status"])
	assert.Equal(t, "test", body["environment"])
	assert.Equal(t, testVersion, body["version"])
}

// Without its database the API cannot serve a shop request, so probes must see it as down.
func TestHealthcheck_DatabaseDown_Returns503(t *testing.T) {
	logger := testsupport.DiscardLogger()
	mw := middleware.New(logger, testsupport.NewFakeUsers())
	health := &testsupport.FakeHealth{Err: errors.New("dial tcp 10.0.0.5:5432: connection refused")}
	h := New(logger, mw, &testsupport.FakeShipments{}, &testsupport.FakeEvents{}, health, testConfig())

	rec := do(t, h, http.MethodGet, "/healthz", "")

	require.Equal(t, http.StatusServiceUnavailable, rec.Code)
	assert.Equal(t, "application/json", rec.Header().Get("Content-Type"))
	body := testsupport.DecodeJSON(t, rec)
	assert.Equal(t, "unavailable", body["status"])
	assert.Equal(t, "test", body["environment"])
	assert.Equal(t, testVersion, body["version"])
	// The endpoint is public, so the database's address and error must stay in the log.
	assert.NotContains(t, rec.Body.String(), "10.0.0.5")
	assert.NotContains(t, rec.Body.String(), "refused")
}

func TestShowCurrentUser(t *testing.T) {
	t.Run("returns the shop that owns the key", func(t *testing.T) {
		h := newTestHandlers()

		rec := do(t, h, http.MethodGet, "/api/me", "Bearer "+testsupport.ShopAKey)

		require.Equal(t, http.StatusOK, rec.Code)
		user, ok := testsupport.DecodeJSON(t, rec)["user"].(map[string]any)
		require.True(t, ok, "response must wrap the user in a \"user\" envelope")
		assert.Equal(t, "shop-a", user["name"])
		assert.Equal(t, testsupport.ShopAID, user["id"])
		assert.Contains(t, user, "created_at")
	})

	// Each key resolves to its own shop: this is the base of user separation.
	t.Run("a different key resolves to a different shop", func(t *testing.T) {
		h := newTestHandlers()

		rec := do(t, h, http.MethodGet, "/api/me", "Bearer "+testsupport.ShopBKey)

		require.Equal(t, http.StatusOK, rec.Code)
		user := testsupport.DecodeJSON(t, rec)["user"].(map[string]any)
		assert.Equal(t, "shop-b", user["name"])
	})

	t.Run("no key returns 401", func(t *testing.T) {
		h := newTestHandlers()

		rec := do(t, h, http.MethodGet, "/api/me", "")

		assert.Equal(t, http.StatusUnauthorized, rec.Code)
		assert.NotEmpty(t, testsupport.ErrorMessage(t, rec))
	})

	t.Run("unknown key returns 401", func(t *testing.T) {
		h := newTestHandlers()

		rec := do(t, h, http.MethodGet, "/api/me", "Bearer nope")

		assert.Equal(t, http.StatusUnauthorized, rec.Code)
		assert.NotEmpty(t, testsupport.ErrorMessage(t, rec))
	})

	t.Run("wrong method is not allowed", func(t *testing.T) {
		h := newTestHandlers()

		rec := do(t, h, http.MethodPost, "/api/me", "Bearer "+testsupport.ShopAKey)

		assert.Equal(t, http.StatusMethodNotAllowed, rec.Code)
	})
}

func TestDocs(t *testing.T) {
	h := newTestHandlers()

	t.Run("serves the embedded OpenAPI document", func(t *testing.T) {
		rec := do(t, h, http.MethodGet, "/openapi.yaml", "")

		require.Equal(t, http.StatusOK, rec.Code)
		assert.Equal(t, "application/yaml", rec.Header().Get("Content-Type"))
		assert.Contains(t, rec.Body.String(), "openapi: 3.1.0")
		// Guards against the spec drifting from the routes that actually exist.
		assert.Contains(t, rec.Body.String(), "/api/me:")
		assert.Contains(t, rec.Body.String(), "/healthz:")
		assert.Contains(t, rec.Body.String(), "/api/shipments:")
		assert.Contains(t, rec.Body.String(), "/api/shipments/{id}:")
	})

	// A floating tag or a missing hash would let the CDN change the code this page runs.
	t.Run("loads Swagger UI at an exact version with integrity hashes", func(t *testing.T) {
		rec := do(t, h, http.MethodGet, "/docs", "")

		page := rec.Body.String()
		assert.Equal(t, 2, strings.Count(page, "https://unpkg.com/"), "one stylesheet and one script")
		assert.Equal(t, 2, strings.Count(page, `integrity="sha384-`))
		assert.Equal(t, 2, strings.Count(page, `crossorigin="anonymous"`))
		assert.Regexp(t, `swagger-ui-dist@\d+\.\d+\.\d+/swagger-ui\.css`, page)
		assert.Regexp(t, `swagger-ui-dist@\d+\.\d+\.\d+/swagger-ui-bundle\.js`, page)
	})

	t.Run("serves Swagger UI pointed at the local spec", func(t *testing.T) {
		rec := do(t, h, http.MethodGet, "/docs", "")

		require.Equal(t, http.StatusOK, rec.Code)
		assert.Contains(t, rec.Header().Get("Content-Type"), "text/html")
		assert.Contains(t, rec.Body.String(), "url: '/openapi.yaml'")
	})
}

// Clients parse every error the same way, so the two answers the router itself gives must be JSON too.
func TestRoutes_UnknownRouteAndWrongMethod_AnswerInJSON(t *testing.T) {
	tests := []struct {
		name      string
		method    string
		target    string
		auth      string
		want      int
		wantError string
		wantAllow string
	}{
		{"unknown route", http.MethodGet, "/nope", "", http.StatusNotFound, "the requested resource could not be found", ""},
		{"unknown route under /api", http.MethodGet, "/api/parcels", "Bearer " + testsupport.ShopAKey, http.StatusNotFound, "the requested resource could not be found", ""},
		{"the root", http.MethodGet, "/", "", http.StatusNotFound, "the requested resource could not be found", ""},
		{"wrong method on a shop route", http.MethodDelete, "/api/shipments", "Bearer " + testsupport.ShopAKey, http.StatusMethodNotAllowed, "the DELETE method is not supported for this resource", "GET, HEAD, POST"},
		{"wrong method on the webhook", http.MethodGet, "/webhooks/carrier", "", http.StatusMethodNotAllowed, "the GET method is not supported for this resource", "POST"},
		{"wrong method on the health check", http.MethodPost, "/healthz", "", http.StatusMethodNotAllowed, "the POST method is not supported for this resource", "GET, HEAD"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			h := newTestHandlers()

			rec := do(t, h, tt.method, tt.target, tt.auth)

			require.Equal(t, tt.want, rec.Code)
			assert.Equal(t, "application/json", rec.Header().Get("Content-Type"))
			assert.Equal(t, tt.wantError, testsupport.ErrorMessage(t, rec))
			assert.Equal(t, tt.wantAllow, rec.Header().Get("Allow"))
		})
	}
}

// The wrapper must not get in the way of routes that do exist.
func TestRoutes_KnownRoutesAreUntouched(t *testing.T) {
	h := newTestHandlers()

	assert.Equal(t, http.StatusOK, do(t, h, http.MethodGet, "/healthz", "").Code)
	assert.Equal(t, http.StatusOK, do(t, h, http.MethodHead, "/healthz", "").Code)
	assert.Equal(t, http.StatusOK, do(t, h, http.MethodGet, "/api/me", "Bearer "+testsupport.ShopAKey).Code)
}

func TestMetrics_IsPublicAndCountsRequests(t *testing.T) {
	h := newTestHandlers()
	routes := h.Routes()
	call := func(method, target, auth string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, target, nil)
		if auth != "" {
			req.Header.Set("Authorization", auth)
		}
		rec := httptest.NewRecorder()
		routes.ServeHTTP(rec, req)
		return rec
	}
	call(http.MethodGet, "/healthz", "")
	call(http.MethodGet, "/api/me", "Bearer "+testsupport.ShopAKey)
	call(http.MethodGet, "/api/me", "")
	call(http.MethodGet, "/nope", "")

	rec := call(http.MethodGet, "/metrics", "")

	require.Equal(t, http.StatusOK, rec.Code)
	metrics := testsupport.DecodeJSON(t, rec)["metrics"].(map[string]any)
	// The request for the metrics is itself received, but not yet answered, when the numbers are read.
	assert.EqualValues(t, 5, metrics["total_requests_received"])
	assert.EqualValues(t, 4, metrics["total_responses_sent"])
	assert.Equal(t, map[string]any{"200": 2.0, "401": 1.0, "404": 1.0}, metrics["total_responses_sent_by_status"])
	assert.Contains(t, metrics, "average_latency_ms")
	assert.Contains(t, metrics, "total_processing_time_ms")
}
