package handlers

import (
	"encoding/json"
	"net/http"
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
