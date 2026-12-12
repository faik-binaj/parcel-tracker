package handlers

import "net/http"

// Routes returns the full handler: every route wrapped in the shared middleware.
func (h *Handlers) Routes() http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /healthz", h.Healthcheck)

	mux.HandleFunc("GET /openapi.yaml", h.OpenAPISpec)
	mux.HandleFunc("GET /docs", h.SwaggerUI)

	mux.HandleFunc("GET /api/me", h.middleware.RequireAuthenticatedUser(h.ShowCurrentUser))

	mux.HandleFunc("POST /api/shipments", h.middleware.RequireAuthenticatedUser(h.CreateShipment))
	mux.HandleFunc("GET /api/shipments", h.middleware.RequireAuthenticatedUser(h.ListShipments))
	mux.HandleFunc("GET /api/shipments/{id}", h.middleware.RequireAuthenticatedUser(h.ShowShipment))

	mux.HandleFunc("POST /webhooks/carrier", h.ReceiveCarrierEvent)

	// recover → log → authenticate → routes
	return h.middleware.RecoverPanic(h.middleware.LogRequest(h.middleware.Authenticate(mux)))
}
