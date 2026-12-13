package handlers

import "net/http"

// Routes returns the full handler: every route wrapped in the shared middleware.
func (h *Handlers) Routes() http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /healthz", h.Healthcheck)
	mux.HandleFunc("GET /metrics", h.Metrics)

	mux.HandleFunc("GET /openapi.yaml", h.OpenAPISpec)
	mux.HandleFunc("GET /docs", h.SwaggerUI)

	mux.HandleFunc("GET /api/me", h.middleware.RequireAuthenticatedUser(h.ShowCurrentUser))

	mux.HandleFunc("POST /api/shipments", h.middleware.RequireAuthenticatedUser(h.CreateShipment))
	mux.HandleFunc("GET /api/shipments", h.middleware.RequireAuthenticatedUser(h.ListShipments))
	mux.HandleFunc("GET /api/shipments/{id}", h.middleware.RequireAuthenticatedUser(h.ShowShipment))

	mux.HandleFunc("POST /webhooks/carrier", h.ReceiveCarrierEvent)

	// metrics → log → recover → authenticate → routes: the first two sit outside recover so a panic is still counted and logged as a 500.
	return h.middleware.RecordMetrics(h.middleware.LogRequest(h.middleware.RecoverPanic(h.middleware.Authenticate(h.jsonErrors(mux)))))
}

// jsonErrors replaces the mux's plain-text 404 and 405 with the JSON shape every other error has.
func (h *Handlers) jsonErrors(mux *http.ServeMux) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if _, pattern := mux.Handler(r); pattern != "" {
			mux.ServeHTTP(w, r)
			return
		}

		// The mux still decides between 404 and 405, and which methods to allow; only its body is dropped.
		probe := &statusRecorder{header: http.Header{}}
		mux.ServeHTTP(probe, r)
		if probe.status == http.StatusMethodNotAllowed {
			w.Header().Set("Allow", probe.header.Get("Allow"))
			h.response.MethodNotAllowed(w, r)
			return
		}
		h.response.NotFound(w, r)
	})
}

// statusRecorder keeps the status and headers of a response and throws the body away.
type statusRecorder struct {
	header http.Header
	status int
}

func (s *statusRecorder) Header() http.Header         { return s.header }
func (s *statusRecorder) WriteHeader(status int)      { s.status = status }
func (s *statusRecorder) Write(b []byte) (int, error) { return len(b), nil }
