package middleware

import (
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"github.com/faikbinaj/parcel-tracker/api/internal/testsupport"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func newMetricsMiddleware() *Middleware {
	return New(testsupport.DiscardLogger(), testsupport.NewFakeUsers())
}

func serve(h http.Handler) {
	h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/", nil))
}

func status(code int) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(code) })
}

func TestMetrics_StartAtZero(t *testing.T) {
	got := newMetricsMiddleware().Metrics()

	assert.Zero(t, got.TotalRequestsReceived)
	assert.Zero(t, got.TotalResponsesSent)
	assert.Empty(t, got.TotalResponsesSentByStatus)
	assert.Zero(t, got.AverageLatencyMs)
}

func TestRecordMetrics_CountsRequestsByStatus(t *testing.T) {
	m := newMetricsMiddleware()

	serve(m.RecordMetrics(status(http.StatusOK)))
	serve(m.RecordMetrics(status(http.StatusOK)))
	serve(m.RecordMetrics(status(http.StatusNotFound)))
	serve(m.RecordMetrics(status(http.StatusInternalServerError)))

	got := m.Metrics()
	assert.EqualValues(t, 4, got.TotalRequestsReceived)
	assert.EqualValues(t, 4, got.TotalResponsesSent)
	assert.Equal(t, map[string]int64{"200": 2, "404": 1, "500": 1}, got.TotalResponsesSentByStatus)
}

// A handler that only writes a body never calls WriteHeader; the client still got a 200.
func TestRecordMetrics_BodyWithoutWriteHeader_Is200(t *testing.T) {
	m := newMetricsMiddleware()
	h := m.RecordMetrics(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte("ok"))
	}))

	serve(h)

	assert.Equal(t, map[string]int64{"200": 1}, m.Metrics().TotalResponsesSentByStatus)
}

// Only the first status reaches the client, so a second WriteHeader must not change the count.
func TestRecordMetrics_KeepsTheFirstStatus(t *testing.T) {
	m := newMetricsMiddleware()
	h := m.RecordMetrics(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusCreated)
		w.WriteHeader(http.StatusInternalServerError)
	}))

	serve(h)

	assert.Equal(t, map[string]int64{"201": 1}, m.Metrics().TotalResponsesSentByStatus)
}

func TestRecordMetrics_MeasuresLatency(t *testing.T) {
	m := newMetricsMiddleware()
	slow := m.RecordMetrics(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		time.Sleep(20 * time.Millisecond)
		w.WriteHeader(http.StatusOK)
	}))

	serve(slow)
	serve(slow)

	got := m.Metrics()
	assert.GreaterOrEqual(t, got.TotalProcessingTimeMs, 40.0)
	assert.GreaterOrEqual(t, got.AverageLatencyMs, 20.0)
	assert.InDelta(t, got.TotalProcessingTimeMs/2, got.AverageLatencyMs, 0.001)
}

// A panic is answered with a 500 by RecoverPanic; wrapped around it, the metrics must count that response.
func TestRecordMetrics_CountsARecoveredPanicAs500(t *testing.T) {
	m := newMetricsMiddleware()
	h := m.RecordMetrics(m.RecoverPanic(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
		panic("boom")
	})))

	serve(h)

	got := m.Metrics()
	assert.EqualValues(t, 1, got.TotalResponsesSent)
	assert.Equal(t, map[string]int64{"500": 1}, got.TotalResponsesSentByStatus)
}

// Run with -race: many requests at once must neither lose counts nor race on the map.
func TestRecordMetrics_IsSafeUnderConcurrency(t *testing.T) {
	m := newMetricsMiddleware()
	h := m.RecordMetrics(status(http.StatusOK))

	const requests = 200
	var wg sync.WaitGroup
	for i := 0; i < requests; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			serve(h)
			_ = m.Metrics()
		}()
	}
	wg.Wait()

	got := m.Metrics()
	require.EqualValues(t, requests, got.TotalRequestsReceived)
	assert.EqualValues(t, requests, got.TotalResponsesSentByStatus["200"])
}

// Each Middleware has its own counters, so one server (or test) never sees another's traffic.
func TestMetrics_AreNotShared(t *testing.T) {
	a, b := newMetricsMiddleware(), newMetricsMiddleware()

	serve(a.RecordMetrics(status(http.StatusOK)))

	assert.EqualValues(t, 1, a.Metrics().TotalRequestsReceived)
	assert.Zero(t, b.Metrics().TotalRequestsReceived)
}

// The wrapper must not hide the real writer from http.ResponseController.
func TestStatusWriter_Unwrap(t *testing.T) {
	rec := httptest.NewRecorder()
	sw := &statusWriter{ResponseWriter: rec}

	assert.Same(t, rec, sw.Unwrap())
	assert.NoError(t, http.NewResponseController(sw).Flush())
}
