package handlers

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/faikbinaj/parcel-tracker/api/internal/repositories"
	"github.com/faikbinaj/parcel-tracker/api/internal/response"
	"github.com/faikbinaj/parcel-tracker/api/internal/services/signature"
	"github.com/faikbinaj/parcel-tracker/api/internal/validators"
)

// carrierEventPayload uses the carrier's own field names (camelCase), unlike the shop-facing API.
type carrierEventPayload struct {
	EventID        string `json:"eventId"`
	TrackingNumber string `json:"trackingNumber"`
	Status         string `json:"status"`
	Location       string `json:"location"`
	OccurredAt     string `json:"occurredAt"`
}

// event trims and validates in one place, so the store only ever sees clean values.
func (p carrierEventPayload) event(v *validators.Validator) repositories.CarrierEvent {
	e := repositories.CarrierEvent{
		EventID:        strings.TrimSpace(p.EventID),
		TrackingNumber: strings.TrimSpace(p.TrackingNumber),
		Status:         strings.TrimSpace(p.Status),
		Location:       strings.TrimSpace(p.Location),
	}
	validators.ValidateCarrierEvent(v, e)

	occurredAt := strings.TrimSpace(p.OccurredAt)
	if occurredAt == "" {
		v.AddError("occurredAt", "must be provided")
		return e
	}
	// A time without an offset is ambiguous, so RFC 3339 (with "Z" or an offset) is required.
	at, err := time.Parse(time.RFC3339, occurredAt)
	if err != nil {
		v.AddError("occurredAt", "must be an RFC 3339 timestamp, for example 2026-12-12T10:15:00Z")
	}
	e.OccurredAt = at
	return e
}

// ReceiveCarrierEvent is authenticated by the body's signature, not by an API key: the carrier is not a shop.
func (h *Handlers) ReceiveCarrierEvent(w http.ResponseWriter, r *http.Request) {
	body, err := readRawBody(w, r)
	if err != nil {
		h.response.BadRequest(w, r, err)
		return
	}

	// Verified before anything is parsed: an unsigned body is never interpreted.
	if !signature.Verify(h.webhookSecret, body, r.Header.Get(signature.Header)) {
		// Logged because repeated failures mean a wrong secret on one side, or someone probing.
		h.logger.Warn("carrier event rejected: invalid signature", "remote_addr", r.RemoteAddr)
		h.response.InvalidSignature(w, r)
		return
	}

	// Unknown fields are accepted here, unlike in the shop API: a carrier adding a field must not break tracking.
	var payload carrierEventPayload
	if err := json.Unmarshal(body, &payload); err != nil {
		h.response.BadRequest(w, r, errors.New("body must be a JSON object describing one event"))
		return
	}

	v := validators.New()
	event := payload.event(v)
	if !v.Valid() {
		h.response.FailedValidation(w, r, v.Errors)
		return
	}

	result, err := h.events.Record(r.Context(), event)
	switch {
	case errors.Is(err, repositories.ErrRecordNotFound):
		h.response.NotFound(w, r)
		return
	case err != nil:
		// A 5xx tells the carrier to send it again; the event id makes that retry safe.
		h.response.ServerError(w, r, err)
		return
	}

	h.logger.Info("carrier event received",
		"event_id", event.EventID,
		"tracking_number", event.TrackingNumber,
		"status", event.Status,
		"result", string(result),
	)
	// A duplicate is a success from the carrier's side: 200 stops it from retrying.
	if err := h.response.JSON(w, http.StatusOK, response.Envelope{"result": result}, nil); err != nil {
		h.response.ServerError(w, r, err)
	}
}
