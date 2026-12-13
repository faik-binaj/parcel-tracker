package handlers

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/faikbinaj/parcel-tracker/api/internal/repositories"
	"github.com/faikbinaj/parcel-tracker/api/internal/testsupport"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const (
	shipmentID = "8b1f6c2e-5a4d-4c3b-9e2f-1a0b9c8d7e6f"
	unknownID  = "00000000-0000-0000-0000-00000000dead"
)

func get(t *testing.T, h *Handlers, key, target string) *httptest.ResponseRecorder {
	t.Helper()
	auth := ""
	if key != "" {
		auth = "Bearer " + key
	}
	return do(t, h, http.MethodGet, target, auth)
}

func sampleShipment() repositories.Shipment {
	at := time.Date(2026, 12, 6, 10, 14, 0, 0, time.UTC)
	return repositories.Shipment{
		ID:               shipmentID,
		TrackingNumber:   "PT-100234",
		RecipientName:    "Lena Hoffmann",
		Address:          "Leopoldstraße 42\n80802 München\nGermany",
		WeightKg:         2.4,
		Status:           repositories.StatusInTransit,
		StatusOccurredAt: at.Add(9 * time.Hour),
		CreatedAt:        at,
	}
}

// shopAOwnsShipment gives shop A one shipment with two events; shop B owns nothing.
func shopAOwnsShipment(store *testsupport.FakeShipments) {
	s := sampleShipment()
	store.Details = map[string]map[string]*repositories.ShipmentDetail{
		testsupport.ShopAID: {
			shipmentID: {
				Shipment: s,
				Events: []*repositories.Event{
					{ID: "e1", EventID: "evt_1", Status: repositories.StatusPickedUp, Location: "Tiranë", OccurredAt: s.CreatedAt.Add(5 * time.Hour), ReceivedAt: s.CreatedAt.Add(5 * time.Hour)},
					{ID: "e2", EventID: "evt_2", Status: repositories.StatusInTransit, Location: "Durrës port", OccurredAt: s.CreatedAt.Add(9 * time.Hour), ReceivedAt: s.CreatedAt.Add(9 * time.Hour)},
				},
			},
		},
	}
}

func TestShowShipment_Success(t *testing.T) {
	h, store := newTestHandlersWithShipments()
	shopAOwnsShipment(store)

	rec := get(t, h, testsupport.ShopAKey, "/api/shipments/"+shipmentID)

	require.Equal(t, http.StatusOK, rec.Code)
	shipment, ok := testsupport.DecodeJSON(t, rec)["shipment"].(map[string]any)
	require.True(t, ok, "response must wrap the shipment in a \"shipment\" envelope")
	assert.Equal(t, shipmentID, shipment["id"])
	assert.Equal(t, "PT-100234", shipment["tracking_number"])
	assert.Equal(t, "Lena Hoffmann", shipment["recipient_name"])
	assert.Equal(t, "IN_TRANSIT", shipment["status"])
	assert.Equal(t, 2.4, shipment["weight_kg"])

	events, ok := shipment["events"].([]any)
	require.True(t, ok, "the shipment must carry its event history")
	require.Len(t, events, 2)
	first := events[0].(map[string]any)
	assert.Equal(t, "evt_1", first["event_id"])
	assert.Equal(t, "PICKED_UP", first["status"])
	assert.Equal(t, "Tiranë", first["location"])
	assert.Contains(t, first, "occurred_at")
	assert.Equal(t, "evt_2", events[1].(map[string]any)["event_id"])
}

// The timeline iterates over events, so a shipment without any must send [] rather than null.
func TestShowShipment_NoEvents_ReturnsEmptyArray(t *testing.T) {
	h, store := newTestHandlersWithShipments()
	store.Details = map[string]map[string]*repositories.ShipmentDetail{
		testsupport.ShopAID: {shipmentID: {Shipment: sampleShipment(), Events: []*repositories.Event{}}},
	}

	rec := get(t, h, testsupport.ShopAKey, "/api/shipments/"+shipmentID)

	require.Equal(t, http.StatusOK, rec.Code)
	assert.Contains(t, rec.Body.String(), `"events":[]`)
}

// The brief's core separation rule: another shop's shipment is a 404, not a 403.
func TestShowShipment_OtherShopsShipment_Returns404(t *testing.T) {
	h, store := newTestHandlersWithShipments()
	shopAOwnsShipment(store)

	rec := get(t, h, testsupport.ShopBKey, "/api/shipments/"+shipmentID)

	assert.Equal(t, http.StatusNotFound, rec.Code)
	assert.NotContains(t, rec.Body.String(), "PT-100234")
	assert.NotContains(t, rec.Body.String(), "Lena")
}

// A probing client must not be able to tell "exists but not yours" from "does not exist".
func TestShowShipment_OtherShopsAndMissingLookIdentical(t *testing.T) {
	h, store := newTestHandlersWithShipments()
	shopAOwnsShipment(store)

	foreign := get(t, h, testsupport.ShopBKey, "/api/shipments/"+shipmentID)
	missing := get(t, h, testsupport.ShopBKey, "/api/shipments/"+unknownID)

	assert.Equal(t, http.StatusNotFound, missing.Code)
	assert.Equal(t, missing.Code, foreign.Code)
	assert.Equal(t, missing.Body.String(), foreign.Body.String())
}

func TestShowShipment_NotFound(t *testing.T) {
	tests := []struct {
		name string
		id   string
	}{
		{"unknown uuid", unknownID},
		// Without the format check these reach PostgreSQL's uuid parser and come back as a 500.
		{"not a uuid", "PT-100234"},
		{"number", "42"},
		{"uuid with trailing text", shipmentID + "x"},
		{"sql fragment", "1%27%20OR%20%271%27=%271"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			h, store := newTestHandlersWithShipments()
			shopAOwnsShipment(store)

			rec := get(t, h, testsupport.ShopAKey, "/api/shipments/"+tt.id)

			assert.Equal(t, http.StatusNotFound, rec.Code)
			assert.Equal(t, "the requested resource could not be found", testsupport.ErrorMessage(t, rec))
		})
	}
}

func TestShowShipment_RequiresAuthentication(t *testing.T) {
	h, store := newTestHandlersWithShipments()
	shopAOwnsShipment(store)

	rec := get(t, h, "", "/api/shipments/"+shipmentID)

	assert.Equal(t, http.StatusUnauthorized, rec.Code)
	assert.NotContains(t, rec.Body.String(), "PT-100234")
}

func TestShowShipment_StoreFailure_Returns500WithoutDetails(t *testing.T) {
	h, store := newTestHandlersWithShipments()
	store.Err = errors.New("dial tcp 10.0.0.5:5432: connection refused")

	rec := get(t, h, testsupport.ShopAKey, "/api/shipments/"+shipmentID)

	assert.Equal(t, http.StatusInternalServerError, rec.Code)
	assert.NotContains(t, rec.Body.String(), "connection refused")
}

func TestListShipments_Success(t *testing.T) {
	h, store := newTestHandlersWithShipments()
	s := sampleShipment()
	store.ListResult = []*repositories.Shipment{&s}
	store.ListTotal = 137

	rec := get(t, h, testsupport.ShopAKey, "/api/shipments")

	require.Equal(t, http.StatusOK, rec.Code)
	body := testsupport.DecodeJSON(t, rec)

	shipments, ok := body["shipments"].([]any)
	require.True(t, ok)
	require.Len(t, shipments, 1)
	first := shipments[0].(map[string]any)
	assert.Equal(t, "PT-100234", first["tracking_number"])
	assert.Equal(t, "IN_TRANSIT", first["status"])
	assert.NotContains(t, first, "events", "the list must not carry each shipment's history")

	assert.Equal(t, map[string]any{
		"current_page":  float64(1),
		"page_size":     float64(20),
		"first_page":    float64(1),
		"last_page":     float64(7),
		"total_records": float64(137),
	}, body["metadata"])
}

func TestListShipments_DefaultsAndOwner(t *testing.T) {
	h, store := newTestHandlersWithShipments()

	rec := get(t, h, testsupport.ShopBKey, "/api/shipments")

	require.Equal(t, http.StatusOK, rec.Code)
	require.Len(t, store.ListCalls, 1)
	assert.Equal(t, testsupport.ShopBID, store.ListCalls[0].UserID)
	assert.Equal(t, repositories.ShipmentFilters{Page: 1, PageSize: 20}, store.ListCalls[0].Filters)
}

func TestListShipments_PassesFiltersToTheStore(t *testing.T) {
	h, store := newTestHandlersWithShipments()

	rec := get(t, h, testsupport.ShopAKey, "/api/shipments?status=EXCEPTION&search=%20PT-10%20&page=3&page_size=50")

	require.Equal(t, http.StatusOK, rec.Code)
	require.Len(t, store.ListCalls, 1)
	assert.Equal(t, repositories.ShipmentFilters{
		Statuses: []string{repositories.StatusException},
		Search:   "PT-10",
		Page:     3,
		PageSize: 50,
	}, store.ListCalls[0].Filters)
}

func TestListShipments_SeveralStatuses(t *testing.T) {
	tests := []struct {
		name  string
		query string
		want  []string
	}{
		{"two statuses", "status=IN_TRANSIT,EXCEPTION", []string{"IN_TRANSIT", "EXCEPTION"}},
		{"spaces around the values", "status=IN_TRANSIT%20,%20EXCEPTION", []string{"IN_TRANSIT", "EXCEPTION"}},
		{"repeats and empty parts are dropped", "status=DELIVERED,,DELIVERED,", []string{"DELIVERED"}},
		{"empty value means any status", "status=", nil},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			h, store := newTestHandlersWithShipments()

			rec := get(t, h, testsupport.ShopAKey, "/api/shipments?"+tt.query)

			require.Equal(t, http.StatusOK, rec.Code)
			require.Len(t, store.ListCalls, 1)
			assert.Equal(t, tt.want, store.ListCalls[0].Filters.Statuses)
		})
	}
}

// A client cannot list another shop's shipments by naming it: the parameter has no effect.
func TestListShipments_OwnerCannotBeChosenByParameter(t *testing.T) {
	h, store := newTestHandlersWithShipments()

	rec := get(t, h, testsupport.ShopAKey, "/api/shipments?user_id="+testsupport.ShopBID)

	require.Equal(t, http.StatusOK, rec.Code)
	require.Len(t, store.ListCalls, 1)
	assert.Equal(t, testsupport.ShopAID, store.ListCalls[0].UserID)
}

// The list page iterates over shipments, so "none" must be [] with a zero total, not null.
func TestListShipments_Empty(t *testing.T) {
	h, _ := newTestHandlersWithShipments()

	rec := get(t, h, testsupport.ShopAKey, "/api/shipments?status=DELIVERED")

	require.Equal(t, http.StatusOK, rec.Code)
	assert.Contains(t, rec.Body.String(), `"shipments":[]`)
	assert.Equal(t, map[string]any{
		"current_page":  float64(1),
		"page_size":     float64(20),
		"first_page":    float64(1),
		"last_page":     float64(1),
		"total_records": float64(0),
	}, testsupport.DecodeJSON(t, rec)["metadata"])
}

func TestListShipments_ValidationErrors(t *testing.T) {
	tests := []struct {
		name  string
		query string
		field string
		want  string
	}{
		{"unknown status", "status=LOST", "status", "must be a valid shipment status"},
		{"lowercase status", "status=delivered", "status", "must be a valid shipment status"},
		{"one unknown status among valid ones", "status=DELIVERED,LOST", "status", "must be a valid shipment status"},
		{"page zero", "page=0", "page", "must be greater than zero"},
		{"negative page", "page=-1", "page", "must be greater than zero"},
		{"page not a number", "page=two", "page", "must be an integer value"},
		{"huge page", "page=1000001", "page", "must be a maximum of 1 million"},
		{"page size zero", "page_size=0", "page_size", "must be greater than zero"},
		{"page size too large", "page_size=101", "page_size", "must be a maximum of 100"},
		{"page size not a number", "page_size=all", "page_size", "must be an integer value"},
		{"null character in search", "search=PT%00", "search", "must not contain null characters or invalid UTF-8"},
		{"invalid UTF-8 in search", "search=PT%ff", "search", "must not contain null characters or invalid UTF-8"},
		{"search too long", "search=" + strings.Repeat("9", 51), "search", "must not exceed 50 bytes"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			h, store := newTestHandlersWithShipments()

			rec := get(t, h, testsupport.ShopAKey, "/api/shipments?"+tt.query)

			require.Equal(t, http.StatusUnprocessableEntity, rec.Code)
			assert.Equal(t, tt.want, fieldErrors(t, rec)[tt.field])
			assert.Empty(t, store.ListCalls, "an invalid query must not reach the store")
		})
	}
}

func TestListShipments_ReportsAllInvalidParametersTogether(t *testing.T) {
	h, _ := newTestHandlersWithShipments()

	rec := get(t, h, testsupport.ShopAKey, "/api/shipments?status=LOST&page=x&page_size=500")

	require.Equal(t, http.StatusUnprocessableEntity, rec.Code)
	fields := fieldErrors(t, rec)
	assert.Contains(t, fields, "status")
	assert.Contains(t, fields, "page")
	assert.Contains(t, fields, "page_size")
}

func TestListShipments_RequiresAuthentication(t *testing.T) {
	h, store := newTestHandlersWithShipments()

	rec := get(t, h, "", "/api/shipments")

	assert.Equal(t, http.StatusUnauthorized, rec.Code)
	assert.Empty(t, store.ListCalls)
}

func TestListShipments_StoreFailure_Returns500WithoutDetails(t *testing.T) {
	h, store := newTestHandlersWithShipments()
	store.Err = errors.New("dial tcp 10.0.0.5:5432: connection refused")

	rec := get(t, h, testsupport.ShopAKey, "/api/shipments")

	assert.Equal(t, http.StatusInternalServerError, rec.Code)
	assert.NotContains(t, rec.Body.String(), "connection refused")
}
