package handlers

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/faikbinaj/parcel-tracker/api/internal/middleware"
	"github.com/faikbinaj/parcel-tracker/api/internal/repositories"
	"github.com/faikbinaj/parcel-tracker/api/internal/services/signature"
	"github.com/faikbinaj/parcel-tracker/api/internal/testsupport"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const validEvent = `{"eventId":"evt_7f3a91","trackingNumber":"PT-100234","status":"IN_TRANSIT","location":"Tirana Hub","occurredAt":"2026-12-12T10:15:00Z"}`

// post takes the signature as given ("" sends none), so tests can send wrong ones.
func post(t *testing.T, h *Handlers, body, sig string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, "/webhooks/carrier", strings.NewReader(body))
	if sig != "" {
		req.Header.Set(signature.Header, sig)
	}
	rec := httptest.NewRecorder()
	h.Routes().ServeHTTP(rec, req)
	return rec
}

func postSigned(t *testing.T, h *Handlers, body string) *httptest.ResponseRecorder {
	t.Helper()
	return post(t, h, body, signature.Sign(testsupport.WebhookSecret, []byte(body)))
}

func TestReceiveCarrierEvent_ValidEvent_IsStored(t *testing.T) {
	h, events := newTestHandlersWithEvents()

	rec := postSigned(t, h, validEvent)

	require.Equal(t, http.StatusOK, rec.Code)
	assert.Equal(t, "applied", testsupport.DecodeJSON(t, rec)["result"])
	require.Len(t, events.Recorded, 1)
	assert.Equal(t, repositories.CarrierEvent{
		EventID:        "evt_7f3a91",
		TrackingNumber: "PT-100234",
		Status:         "IN_TRANSIT",
		Location:       "Tirana Hub",
		OccurredAt:     time.Date(2026, 12, 12, 10, 15, 0, 0, time.UTC),
	}, events.Recorded[0])
}

// The carrier is not a shop: it has no API key, and must not need one.
func TestReceiveCarrierEvent_NeedsNoAPIKey(t *testing.T) {
	h, _ := newTestHandlersWithEvents()

	rec := postSigned(t, h, validEvent)

	assert.Equal(t, http.StatusOK, rec.Code)
}

// And a shop's API key is not a substitute for the signature.
func TestReceiveCarrierEvent_APIKeyDoesNotReplaceTheSignature(t *testing.T) {
	h, events := newTestHandlersWithEvents()
	req := httptest.NewRequest(http.MethodPost, "/webhooks/carrier", strings.NewReader(validEvent))
	req.Header.Set("Authorization", "Bearer "+testsupport.ShopAKey)
	rec := httptest.NewRecorder()

	h.Routes().ServeHTTP(rec, req)

	assert.Equal(t, http.StatusUnauthorized, rec.Code)
	assert.Empty(t, events.Recorded)
}

func TestReceiveCarrierEvent_BadSignature_Returns401AndStoresNothing(t *testing.T) {
	valid := signature.Sign(testsupport.WebhookSecret, []byte(validEvent))

	tests := []struct {
		name string
		body string
		sig  string
	}{
		{"missing signature", validEvent, ""},
		{"not hex", validEvent, "not-a-signature"},
		{"signed with another secret", validEvent, signature.Sign("wrong-secret", []byte(validEvent))},
		{"truncated signature", validEvent, valid[:len(valid)-4]},
		// A real signature replayed with an altered body: the status was changed to DELIVERED.
		{"body changed after signing", strings.Replace(validEvent, "IN_TRANSIT", "DELIVERED", 1), valid},
		// Not even parseable, but the signature is still what gets it rejected.
		{"unsigned garbage", "{not json", ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			h, events := newTestHandlersWithEvents()

			rec := post(t, h, tt.body, tt.sig)

			assert.Equal(t, http.StatusUnauthorized, rec.Code)
			assert.Equal(t, "invalid or missing signature", testsupport.ErrorMessage(t, rec))
			assert.Empty(t, events.Recorded, "an unverified event must never reach the store")
		})
	}
}

// With no secret configured nothing can be verified, so everything is refused, including a body "signed" with "".
func TestReceiveCarrierEvent_NoSecretConfigured_RejectsEverything(t *testing.T) {
	logger := testsupport.DiscardLogger()
	events := &testsupport.FakeEvents{}
	h := New(logger, middleware.New(logger, testsupport.NewFakeUsers()), &testsupport.FakeShipments{}, events, &testsupport.FakeHealth{},
		Config{Env: "test", Version: testVersion, WebhookSecret: ""})

	rec := post(t, h, validEvent, signature.Sign("", []byte(validEvent)))

	assert.Equal(t, http.StatusUnauthorized, rec.Code)
	assert.Empty(t, events.Recorded)
}

// The carrier retries when it gets no answer; the copy must look like a success so it stops.
func TestReceiveCarrierEvent_Duplicate_Returns200(t *testing.T) {
	h, events := newTestHandlersWithEvents()
	events.Result = repositories.EventDuplicate

	rec := postSigned(t, h, validEvent)

	require.Equal(t, http.StatusOK, rec.Code)
	assert.Equal(t, "duplicate", testsupport.DecodeJSON(t, rec)["result"])
}

func TestReceiveCarrierEvent_LateEvent_Returns200Recorded(t *testing.T) {
	h, events := newTestHandlersWithEvents()
	events.Result = repositories.EventRecorded

	rec := postSigned(t, h, validEvent)

	require.Equal(t, http.StatusOK, rec.Code)
	assert.Equal(t, "recorded", testsupport.DecodeJSON(t, rec)["result"])
}

func TestReceiveCarrierEvent_UnknownTrackingNumber_Returns404(t *testing.T) {
	h, events := newTestHandlersWithEvents()
	events.NotFound = true

	rec := postSigned(t, h, validEvent)

	assert.Equal(t, http.StatusNotFound, rec.Code)
	assert.Equal(t, "the requested resource could not be found", testsupport.ErrorMessage(t, rec))
}

func TestReceiveCarrierEvent_ValidationErrors(t *testing.T) {
	tests := []struct {
		name  string
		body  string
		field string
		want  string
	}{
		{"missing eventId", `{"trackingNumber":"PT-1","status":"IN_TRANSIT","occurredAt":"2026-12-12T10:15:00Z"}`, "eventId", "must be provided"},
		{"blank eventId", `{"eventId":"  ","trackingNumber":"PT-1","status":"IN_TRANSIT","occurredAt":"2026-12-12T10:15:00Z"}`, "eventId", "must be provided"},
		{"missing trackingNumber", `{"eventId":"e","status":"IN_TRANSIT","occurredAt":"2026-12-12T10:15:00Z"}`, "trackingNumber", "must be provided"},
		{"missing status", `{"eventId":"e","trackingNumber":"PT-1","occurredAt":"2026-12-12T10:15:00Z"}`, "status", "must be provided"},
		{"unknown status", `{"eventId":"e","trackingNumber":"PT-1","status":"LOST","occurredAt":"2026-12-12T10:15:00Z"}`, "status", "must be one of PICKED_UP, IN_TRANSIT, OUT_FOR_DELIVERY, DELIVERED, EXCEPTION"},
		{"CREATED is not the carrier's to send", `{"eventId":"e","trackingNumber":"PT-1","status":"CREATED","occurredAt":"2026-12-12T10:15:00Z"}`, "status", "must be one of PICKED_UP, IN_TRANSIT, OUT_FOR_DELIVERY, DELIVERED, EXCEPTION"},
		{"lowercase status", `{"eventId":"e","trackingNumber":"PT-1","status":"delivered","occurredAt":"2026-12-12T10:15:00Z"}`, "status", "must be one of PICKED_UP, IN_TRANSIT, OUT_FOR_DELIVERY, DELIVERED, EXCEPTION"},
		{"missing occurredAt", `{"eventId":"e","trackingNumber":"PT-1","status":"IN_TRANSIT"}`, "occurredAt", "must be provided"},
		{"occurredAt without a time zone", `{"eventId":"e","trackingNumber":"PT-1","status":"IN_TRANSIT","occurredAt":"2026-12-12T10:15:00"}`, "occurredAt", "must be an RFC 3339 timestamp, for example 2026-12-12T10:15:00Z"},
		{"occurredAt not a date", `{"eventId":"e","trackingNumber":"PT-1","status":"IN_TRANSIT","occurredAt":"yesterday"}`, "occurredAt", "must be an RFC 3339 timestamp, for example 2026-12-12T10:15:00Z"},
		// A 500 would have the carrier resend these for ever; PostgreSQL cannot store a NUL in text.
		{"null character in eventId", `{"eventId":"e\u0000","trackingNumber":"PT-1","status":"IN_TRANSIT","occurredAt":"2026-12-12T10:15:00Z"}`, "eventId", "must not contain null characters or invalid UTF-8"},
		{"null character in trackingNumber", `{"eventId":"e","trackingNumber":"PT-\u00001","status":"IN_TRANSIT","occurredAt":"2026-12-12T10:15:00Z"}`, "trackingNumber", "must not contain null characters or invalid UTF-8"},
		{"null character in location", `{"eventId":"e","trackingNumber":"PT-1","status":"IN_TRANSIT","occurredAt":"2026-12-12T10:15:00Z","location":"Tirana\u0000Hub"}`, "location", "must not contain null characters or invalid UTF-8"},
		{"location too long", `{"eventId":"e","trackingNumber":"PT-1","status":"IN_TRANSIT","occurredAt":"2026-12-12T10:15:00Z","location":"` + strings.Repeat("x", 201) + `"}`, "location", "must not exceed 200 bytes"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			h, events := newTestHandlersWithEvents()

			rec := postSigned(t, h, tt.body)

			require.Equal(t, http.StatusUnprocessableEntity, rec.Code)
			assert.Equal(t, tt.want, fieldErrors(t, rec)[tt.field])
			assert.Empty(t, events.Recorded)
		})
	}
}

func TestReceiveCarrierEvent_ReportsAllInvalidFieldsTogether(t *testing.T) {
	h, _ := newTestHandlersWithEvents()

	rec := postSigned(t, h, `{"status":"LOST"}`)

	require.Equal(t, http.StatusUnprocessableEntity, rec.Code)
	fields := fieldErrors(t, rec)
	assert.Contains(t, fields, "eventId")
	assert.Contains(t, fields, "trackingNumber")
	assert.Contains(t, fields, "status")
	assert.Contains(t, fields, "occurredAt")
}

func TestReceiveCarrierEvent_AcceptsWhatACarrierMightSend(t *testing.T) {
	tests := []struct {
		name string
		body string
		want repositories.CarrierEvent
	}{
		{
			"no location",
			`{"eventId":"e1","trackingNumber":"PT-1","status":"PICKED_UP","occurredAt":"2026-12-12T10:15:00Z"}`,
			repositories.CarrierEvent{EventID: "e1", TrackingNumber: "PT-1", Status: "PICKED_UP", OccurredAt: time.Date(2026, 12, 12, 10, 15, 0, 0, time.UTC)},
		},
		{
			// A carrier adding a field must not break tracking.
			"extra fields",
			`{"eventId":"e1","trackingNumber":"PT-1","status":"PICKED_UP","occurredAt":"2026-12-12T10:15:00Z","driver":"A. Kola","attempt":2}`,
			repositories.CarrierEvent{EventID: "e1", TrackingNumber: "PT-1", Status: "PICKED_UP", OccurredAt: time.Date(2026, 12, 12, 10, 15, 0, 0, time.UTC)},
		},
		{
			"padded values",
			`{"eventId":" e1 ","trackingNumber":" PT-1 ","status":"PICKED_UP","location":" Tiranë ","occurredAt":"2026-12-12T10:15:00Z"}`,
			repositories.CarrierEvent{EventID: "e1", TrackingNumber: "PT-1", Status: "PICKED_UP", Location: "Tiranë", OccurredAt: time.Date(2026, 12, 12, 10, 15, 0, 0, time.UTC)},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			h, events := newTestHandlersWithEvents()

			rec := postSigned(t, h, tt.body)

			require.Equal(t, http.StatusOK, rec.Code)
			require.Len(t, events.Recorded, 1)
			assert.Equal(t, tt.want, events.Recorded[0])
		})
	}
}

// 10:15 in Tirana and 09:15 UTC are the same moment and must be stored as such.
func TestReceiveCarrierEvent_KeepsTheInstantOfAnOffsetTime(t *testing.T) {
	h, events := newTestHandlersWithEvents()

	rec := postSigned(t, h, `{"eventId":"e1","trackingNumber":"PT-1","status":"PICKED_UP","occurredAt":"2026-12-12T10:15:00+01:00"}`)

	require.Equal(t, http.StatusOK, rec.Code)
	require.Len(t, events.Recorded, 1)
	assert.True(t, events.Recorded[0].OccurredAt.Equal(time.Date(2026, 12, 12, 9, 15, 0, 0, time.UTC)))
}

func TestReceiveCarrierEvent_SignedButNotJSON_Returns400(t *testing.T) {
	for _, body := range []string{"{not json", `["an","array"]`, `"a string"`, ""} {
		t.Run(body, func(t *testing.T) {
			h, events := newTestHandlersWithEvents()

			rec := postSigned(t, h, body)

			assert.Equal(t, http.StatusBadRequest, rec.Code)
			assert.Empty(t, events.Recorded)
		})
	}
}

func TestReceiveCarrierEvent_OversizedBody_Returns400(t *testing.T) {
	h, events := newTestHandlersWithEvents()
	body := `{"eventId":"` + strings.Repeat("x", maxBodyBytes) + `"}`

	rec := postSigned(t, h, body)

	assert.Equal(t, http.StatusBadRequest, rec.Code)
	assert.Equal(t, "body must not be larger than 1048576 bytes", testsupport.ErrorMessage(t, rec))
	assert.Empty(t, events.Recorded)
}

// A 5xx makes the carrier retry, which is right for a database outage; the details stay in the log.
func TestReceiveCarrierEvent_StoreFailure_Returns500WithoutDetails(t *testing.T) {
	h, events := newTestHandlersWithEvents()
	events.Err = errors.New("dial tcp 10.0.0.5:5432: connection refused")

	rec := postSigned(t, h, validEvent)

	assert.Equal(t, http.StatusInternalServerError, rec.Code)
	assert.NotContains(t, rec.Body.String(), "connection refused")
}

func TestReceiveCarrierEvent_OnlyPOST(t *testing.T) {
	h, _ := newTestHandlersWithEvents()

	rec := do(t, h, http.MethodGet, "/webhooks/carrier", "")

	assert.Equal(t, http.StatusMethodNotAllowed, rec.Code)
}
