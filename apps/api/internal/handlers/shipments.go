package handlers

import (
	"errors"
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

const defaultPageSize = 20

// ListShipments returns only the caller's shipments: the owner comes from the API key, never from a parameter.
func (h *Handlers) ListShipments(w http.ResponseWriter, r *http.Request) {
	v := validators.New()
	qs := r.URL.Query()
	filters := repositories.ShipmentFilters{
		Status:   readString(qs, "status", ""),
		Search:   readString(qs, "search", ""),
		Page:     readInt(qs, "page", 1, v),
		PageSize: readInt(qs, "page_size", defaultPageSize, v),
	}
	if validators.ValidateShipmentFilters(v, filters); !v.Valid() {
		h.response.FailedValidation(w, r, v.Errors)
		return
	}

	user := middleware.ContextGetUser(r)
	shipments, total, err := h.shipments.List(r.Context(), user.ID, filters)
	if err != nil {
		h.response.ServerError(w, r, err)
		return
	}

	env := response.Envelope{
		"shipments": shipments,
		"metadata":  repositories.CalculateMetadata(total, filters.Page, filters.PageSize),
	}
	if err := h.response.JSON(w, http.StatusOK, env, nil); err != nil {
		h.response.ServerError(w, r, err)
	}
}

// ShowShipment answers 404 for a missing id and for another shop's id alike, so ids cannot be probed.
func (h *Handlers) ShowShipment(w http.ResponseWriter, r *http.Request) {
	id, ok := readIDParam(r)
	if !ok {
		h.response.NotFound(w, r)
		return
	}

	user := middleware.ContextGetUser(r)
	shipment, err := h.shipments.Get(r.Context(), user.ID, id)
	if err != nil {
		if errors.Is(err, repositories.ErrRecordNotFound) {
			h.response.NotFound(w, r)
			return
		}
		h.response.ServerError(w, r, err)
		return
	}

	if err := h.response.JSON(w, http.StatusOK, response.Envelope{"shipment": shipment}, nil); err != nil {
		h.response.ServerError(w, r, err)
	}
}
