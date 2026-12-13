package middleware

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/faikbinaj/parcel-tracker/api/internal/testsupport"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// requestLine reads the real JSON log output, so the tests check what an operator would see.
func requestLine(t *testing.T, wrap func(m *Middleware, h http.Handler) http.Handler, h http.Handler) map[string]any {
	t.Helper()
	var out bytes.Buffer
	m := New(slog.New(slog.NewJSONHandler(&out, nil)), testsupport.NewFakeUsers())

	wrap(m, h).ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodPost, "/api/shipments?page=2", nil))

	for _, raw := range bytes.Split(bytes.TrimSpace(out.Bytes()), []byte("\n")) {
		var line map[string]any
		require.NoError(t, json.Unmarshal(raw, &line))
		if line["msg"] == "request" {
			return line
		}
	}
	require.Fail(t, "no request line was logged", out.String())
	return nil
}

func logOnly(m *Middleware, h http.Handler) http.Handler { return m.LogRequest(h) }

func TestLogRequest_LogsTheStatusTheClientReceived(t *testing.T) {
	tests := []struct {
		name    string
		handler http.Handler
		want    int
	}{
		{"explicit status", status(http.StatusNotFound), http.StatusNotFound},
		{"server error", status(http.StatusInternalServerError), http.StatusInternalServerError},
		// A handler that only writes a body has sent a 200 without ever calling WriteHeader.
		{"body without WriteHeader", http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte("ok")) }), http.StatusOK},
		{"nothing written at all", http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}), http.StatusOK},
		// Only the first WriteHeader reaches the client; a later one must not rewrite the log.
		{"second WriteHeader is ignored", http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(http.StatusCreated)
			w.WriteHeader(http.StatusInternalServerError)
		}), http.StatusCreated},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			line := requestLine(t, logOnly, tt.handler)

			assert.EqualValues(t, tt.want, line["status"])
		})
	}
}

func TestLogRequest_KeepsTheOtherFields(t *testing.T) {
	line := requestLine(t, logOnly, status(http.StatusOK))

	assert.Equal(t, http.MethodPost, line["method"])
	assert.Equal(t, "/api/shipments?page=2", line["uri"])
	assert.NotEmpty(t, line["remote"])
	assert.NotEmpty(t, line["duration"])
}

// This is the order the routes use: a panic must still get its request line, and the line must say 500.
func TestLogRequest_AroundRecoverPanic_LogsThe500(t *testing.T) {
	line := requestLine(t,
		func(m *Middleware, h http.Handler) http.Handler { return m.LogRequest(m.RecoverPanic(h)) },
		http.HandlerFunc(func(http.ResponseWriter, *http.Request) { panic("boom") }))

	assert.EqualValues(t, http.StatusInternalServerError, line["status"])
}
