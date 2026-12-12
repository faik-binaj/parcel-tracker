package middleware

import (
	"net/http"
	"time"
)

func (m *Middleware) LogRequest(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		next.ServeHTTP(w, r)
		m.logger.Info("request",
			"method", r.Method, "uri", r.URL.RequestURI(),
			"remote", r.RemoteAddr, "duration", time.Since(start).String())
	})
}
