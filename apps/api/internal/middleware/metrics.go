package middleware

import (
	"net/http"
	"strconv"
	"sync"
	"time"
)

// metrics holds its own counters, not package-level ones, so each test (and each server) starts from zero.
type metrics struct {
	mu             sync.Mutex
	received       int64
	sent           int64
	byStatus       map[int]int64
	processingTime time.Duration
}

// MetricsSnapshot is a copy of the counters at one moment, safe to encode while requests keep arriving.
type MetricsSnapshot struct {
	TotalRequestsReceived      int64            `json:"total_requests_received"`
	TotalResponsesSent         int64            `json:"total_responses_sent"`
	TotalResponsesSentByStatus map[string]int64 `json:"total_responses_sent_by_status"`
	TotalProcessingTimeMs      float64          `json:"total_processing_time_ms"`
	AverageLatencyMs           float64          `json:"average_latency_ms"`
}

// RecordMetrics counts every request and how long it took; it wraps the whole chain so recovered panics count as 500s.
func (m *Middleware) RecordMetrics(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		m.metrics.mu.Lock()
		m.metrics.received++
		m.metrics.mu.Unlock()

		sw := &statusWriter{ResponseWriter: w, status: http.StatusOK}
		next.ServeHTTP(sw, r)

		m.metrics.mu.Lock()
		m.metrics.sent++
		m.metrics.byStatus[sw.status]++
		m.metrics.processingTime += time.Since(start)
		m.metrics.mu.Unlock()
	})
}

func (m *Middleware) Metrics() MetricsSnapshot {
	m.metrics.mu.Lock()
	defer m.metrics.mu.Unlock()

	snapshot := MetricsSnapshot{
		TotalRequestsReceived:      m.metrics.received,
		TotalResponsesSent:         m.metrics.sent,
		TotalResponsesSentByStatus: make(map[string]int64, len(m.metrics.byStatus)),
		TotalProcessingTimeMs:      milliseconds(m.metrics.processingTime),
	}
	for status, count := range m.metrics.byStatus {
		snapshot.TotalResponsesSentByStatus[strconv.Itoa(status)] = count
	}
	// Guarded so the first call, before any response, does not divide by zero.
	if m.metrics.sent > 0 {
		snapshot.AverageLatencyMs = milliseconds(m.metrics.processingTime) / float64(m.metrics.sent)
	}
	return snapshot
}

func milliseconds(d time.Duration) float64 {
	return float64(d.Microseconds()) / 1000
}

// statusWriter remembers the status code, which http.ResponseWriter does not let a middleware read back.
type statusWriter struct {
	http.ResponseWriter
	status      int
	wroteHeader bool
}

func (w *statusWriter) WriteHeader(status int) {
	// Only the first call counts: that is the status the client actually received.
	if !w.wroteHeader {
		w.status = status
		w.wroteHeader = true
	}
	w.ResponseWriter.WriteHeader(status)
}

func (w *statusWriter) Write(b []byte) (int, error) {
	// A handler that writes without calling WriteHeader has sent a 200.
	w.wroteHeader = true
	return w.ResponseWriter.Write(b)
}

// Unwrap lets http.ResponseController reach the real writer for flushing and deadlines.
func (w *statusWriter) Unwrap() http.ResponseWriter {
	return w.ResponseWriter
}
