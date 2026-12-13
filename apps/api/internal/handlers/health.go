package handlers

import (
	"net/http"

	"github.com/faikbinaj/parcel-tracker/api/internal/response"
)

// Healthcheck pings the database because every shop route needs it: an API without it must not be given traffic.
func (h *Handlers) Healthcheck(w http.ResponseWriter, r *http.Request) {
	status, code := "available", http.StatusOK
	if err := h.health.Ping(r.Context()); err != nil {
		// Logged, not returned: the endpoint is public and must not describe the database.
		h.logger.Error("health check failed: database unreachable", "err", err)
		status, code = "unavailable", http.StatusServiceUnavailable
	}

	// Same shape for both answers, so a probe can read "status" either way.
	data := response.Envelope{
		"status":      status,
		"environment": h.env,
		"version":     h.version,
	}
	if err := h.response.JSON(w, code, data, nil); err != nil {
		h.response.ServerError(w, r, err)
	}
}

func (h *Handlers) Metrics(w http.ResponseWriter, r *http.Request) {
	if err := h.response.JSON(w, http.StatusOK, response.Envelope{"metrics": h.middleware.Metrics()}, nil); err != nil {
		h.response.ServerError(w, r, err)
	}
}
