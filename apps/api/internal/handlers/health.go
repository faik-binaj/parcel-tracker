package handlers

import (
	"encoding/json"
	"net/http"

	"github.com/faikbinaj/parcel-tracker/api/internal/response"
)

// Healthcheck reports liveness, environment, and version for compose/CI probes.
func (h *Handlers) Healthcheck(w http.ResponseWriter, r *http.Request) {
	data := map[string]string{
		"status":      "available",
		"environment": h.env,
		"version":     h.version,
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(data)
}

func (h *Handlers) Metrics(w http.ResponseWriter, r *http.Request) {
	if err := h.response.JSON(w, http.StatusOK, response.Envelope{"metrics": h.middleware.Metrics()}, nil); err != nil {
		h.response.ServerError(w, r, err)
	}
}
