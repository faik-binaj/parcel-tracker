package handlers

import (
	"net/http"

	"github.com/faikbinaj/parcel-tracker/api/internal/middleware"
	"github.com/faikbinaj/parcel-tracker/api/internal/response"
)

// ShowCurrentUser returns the authenticated user ("whoami"), letting the frontend
// both validate an API key (200 vs 401) and learn which shop it belongs to.
func (h *Handlers) ShowCurrentUser(w http.ResponseWriter, r *http.Request) {
	user := middleware.ContextGetUser(r)
	if err := h.response.JSON(w, http.StatusOK, response.Envelope{"user": user}, nil); err != nil {
		h.response.ServerError(w, r, err)
	}
}
