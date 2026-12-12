package handlers

import (
	"net/http"
	"strings"

	"github.com/faikbinaj/parcel-tracker/api/internal/middleware"
	"github.com/faikbinaj/parcel-tracker/api/internal/repositories"
	"github.com/faikbinaj/parcel-tracker/api/internal/response"
	"github.com/faikbinaj/parcel-tracker/api/internal/validators"
)

// CreateShipment takes the owner from the API key, never the body, so a shop cannot create for another shop.
func (h *Handlers) CreateShipment(w http.ResponseWriter, r *http.Request) {
	var input struct {
		RecipientName string  `json:"recipient_name"`
		Address       string  `json:"address"`
		WeightKg      float64 `json:"weight_kg"`
	}
	if err := readJSON(w, r, &input); err != nil {
		h.response.BadRequest(w, r, err)
		return
	}

	// Trim first so a whitespace-only value fails "must be provided".
	shipment := &repositories.Shipment{
		RecipientName: strings.TrimSpace(input.RecipientName),
		Address:       strings.TrimSpace(input.Address),
		WeightKg:      input.WeightKg,
	}
	v := validators.New()
	if validators.ValidateShipment(v, shipment); !v.Valid() {
		h.response.FailedValidation(w, r, v.Errors)
		return
	}

	user := middleware.ContextGetUser(r)
	if err := h.shipments.Insert(r.Context(), user.ID, shipment); err != nil {
		h.response.ServerError(w, r, err)
		return
	}

	headers := make(http.Header)
	headers.Set("Location", "/api/shipments/"+shipment.ID)
	if err := h.response.JSON(w, http.StatusCreated, response.Envelope{"shipment": shipment}, headers); err != nil {
		h.response.ServerError(w, r, err)
	}
}
