package middleware

import (
	"net/http"
	"time"
)

// LogRequest must wrap RecoverPanic: a panic unwinds past anything inside it and would leave no request line.
func (m *Middleware) LogRequest(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		sw := &statusWriter{ResponseWriter: w, status: http.StatusOK}
		next.ServeHTTP(sw, r)
		m.logger.Info("request",
			"method", r.Method, "uri", r.URL.RequestURI(), "status", sw.status,
			"remote", r.RemoteAddr, "duration", time.Since(start).String())
	})
}
