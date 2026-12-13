package handlers

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/faikbinaj/parcel-tracker/api/internal/testsupport"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const validShipmentBody = `{"recipient_name":"Lena Hoffmann","address":"Leopoldstraße 42, 80802 München, Germany","weight_kg":2.4}`

func createShipment(t *testing.T, h *Handlers, key, body string) *httptest.ResponseRecorder {
	t.Helper()
	auth := ""
	if key != "" {
		auth = "Bearer " + key
	}
	return doBody(t, h, http.MethodPost, "/api/shipments", auth, body)
}

func fieldErrors(t *testing.T, rec *httptest.ResponseRecorder) map[string]any {
	t.Helper()
	fields, ok := testsupport.DecodeJSON(t, rec)["error"].(map[string]any)
	require.True(t, ok, "a validation error must carry a field→message map, got %s", rec.Body.String())
	return fields
}

func TestCreateShipment_Success(t *testing.T) {
	h, store := newTestHandlersWithShipments()

	rec := createShipment(t, h, testsupport.ShopAKey, validShipmentBody)

	require.Equal(t, http.StatusCreated, rec.Code)
	shipment, ok := testsupport.DecodeJSON(t, rec)["shipment"].(map[string]any)
	require.True(t, ok, "response must wrap the shipment in a \"shipment\" envelope")

	assert.Equal(t, "Lena Hoffmann", shipment["recipient_name"])
	assert.Equal(t, "Leopoldstraße 42, 80802 München, Germany", shipment["address"])
	assert.Equal(t, 2.4, shipment["weight_kg"])
	assert.Equal(t, "CREATED", shipment["status"])
	assert.Equal(t, "PT-100000", shipment["tracking_number"])
	assert.NotEmpty(t, shipment["id"])
	assert.Contains(t, shipment, "created_at")
	assert.Contains(t, shipment, "status_occurred_at")
	assert.Equal(t, "/api/shipments/"+shipment["id"].(string), rec.Header().Get("Location"))

	require.Len(t, store.Inserted, 1)
	assert.Equal(t, testsupport.ShopAID, store.Inserted[0].UserID)
}

// The owner is never part of the API: it must not appear in the response.
func TestCreateShipment_ResponseDoesNotExposeOwner(t *testing.T) {
	h, _ := newTestHandlersWithShipments()

	rec := createShipment(t, h, testsupport.ShopAKey, validShipmentBody)

	require.Equal(t, http.StatusCreated, rec.Code)
	assert.NotContains(t, rec.Body.String(), "user_id")
	assert.NotContains(t, rec.Body.String(), testsupport.ShopAID)
}

func TestCreateShipment_OwnerIsTheAuthenticatedShop(t *testing.T) {
	h, store := newTestHandlersWithShipments()

	require.Equal(t, http.StatusCreated, createShipment(t, h, testsupport.ShopAKey, validShipmentBody).Code)
	require.Equal(t, http.StatusCreated, createShipment(t, h, testsupport.ShopBKey, validShipmentBody).Code)

	require.Len(t, store.Inserted, 2)
	assert.Equal(t, testsupport.ShopAID, store.Inserted[0].UserID)
	assert.Equal(t, testsupport.ShopBID, store.Inserted[1].UserID)
}

// A client must not be able to choose the owner, tracking number or status.
func TestCreateShipment_ServerControlledFieldsAreRejected(t *testing.T) {
	tests := []struct {
		name  string
		extra string
	}{
		{"owner", `"user_id":"` + testsupport.ShopBID + `"`},
		{"tracking number", `"tracking_number":"PT-000001"`},
		{"status", `"status":"DELIVERED"`},
		{"id", `"id":"11111111-1111-1111-1111-111111111111"`},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			h, store := newTestHandlersWithShipments()
			body := `{"recipient_name":"Lena","address":"Somewhere 1","weight_kg":1,` + tt.extra + `}`

			rec := createShipment(t, h, testsupport.ShopAKey, body)

			assert.Equal(t, http.StatusBadRequest, rec.Code)
			assert.Contains(t, testsupport.ErrorMessage(t, rec), "unknown key")
			assert.Empty(t, store.Inserted)
		})
	}
}

func TestCreateShipment_RequiresAuthentication(t *testing.T) {
	t.Run("no key", func(t *testing.T) {
		h, store := newTestHandlersWithShipments()

		rec := createShipment(t, h, "", validShipmentBody)

		assert.Equal(t, http.StatusUnauthorized, rec.Code)
		assert.NotEmpty(t, testsupport.ErrorMessage(t, rec))
		assert.Empty(t, store.Inserted)
	})

	t.Run("unknown key", func(t *testing.T) {
		h, store := newTestHandlersWithShipments()

		rec := createShipment(t, h, "not-a-real-key", validShipmentBody)

		assert.Equal(t, http.StatusUnauthorized, rec.Code)
		assert.Empty(t, store.Inserted)
	})
}

func TestCreateShipment_ValidationErrors(t *testing.T) {
	tests := []struct {
		name  string
		body  string
		field string
		want  string
	}{
		{"missing recipient", `{"address":"Somewhere 1","weight_kg":1}`, "recipient_name", "must be provided"},
		{"blank recipient", `{"recipient_name":"   ","address":"Somewhere 1","weight_kg":1}`, "recipient_name", "must be provided"},
		{"missing address", `{"recipient_name":"Lena","weight_kg":1}`, "address", "must be provided"},
		{"blank address", `{"recipient_name":"Lena","address":"\t \n","weight_kg":1}`, "address", "must be provided"},
		// PostgreSQL cannot store a NUL in text; unchecked, these were a 500.
		{"null character in recipient", `{"recipient_name":"Le\u0000na","address":"Somewhere 1","weight_kg":1}`, "recipient_name", "must not contain null characters or invalid UTF-8"},
		{"null character in address", `{"recipient_name":"Lena","address":"Some\u0000where 1","weight_kg":1}`, "address", "must not contain null characters or invalid UTF-8"},
		{"missing weight", `{"recipient_name":"Lena","address":"Somewhere 1"}`, "weight_kg", "must be greater than zero"},
		{"zero weight", `{"recipient_name":"Lena","address":"Somewhere 1","weight_kg":0}`, "weight_kg", "must be greater than zero"},
		{"negative weight", `{"recipient_name":"Lena","address":"Somewhere 1","weight_kg":-2}`, "weight_kg", "must be greater than zero"},
		{"weight over the limit", `{"recipient_name":"Lena","address":"Somewhere 1","weight_kg":30.5}`, "weight_kg", "must not exceed 30 kg"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			h, store := newTestHandlersWithShipments()

			rec := createShipment(t, h, testsupport.ShopAKey, tt.body)

			require.Equal(t, http.StatusUnprocessableEntity, rec.Code)
			fields := fieldErrors(t, rec)
			assert.Equal(t, tt.want, fields[tt.field])
			assert.Len(t, fields, 1, "only the invalid field should be reported")
			assert.Empty(t, store.Inserted, "nothing may be stored when validation fails")
		})
	}
}

// The create form shows every problem at once, so all invalid fields must come back together.
func TestCreateShipment_ReportsAllInvalidFieldsTogether(t *testing.T) {
	h, _ := newTestHandlersWithShipments()

	rec := createShipment(t, h, testsupport.ShopAKey, `{"recipient_name":"","address":"","weight_kg":-2}`)

	require.Equal(t, http.StatusUnprocessableEntity, rec.Code)
	fields := fieldErrors(t, rec)
	assert.Contains(t, fields, "recipient_name")
	assert.Contains(t, fields, "address")
	assert.Contains(t, fields, "weight_kg")
}

func TestCreateShipment_TrimsWhitespace(t *testing.T) {
	h, store := newTestHandlersWithShipments()

	rec := createShipment(t, h, testsupport.ShopAKey,
		`{"recipient_name":"  Lena Hoffmann ","address":" Leopoldstraße 42\n","weight_kg":2.4}`)

	require.Equal(t, http.StatusCreated, rec.Code)
	require.Len(t, store.Inserted, 1)
	assert.Equal(t, "Lena Hoffmann", store.Inserted[0].Shipment.RecipientName)
	assert.Equal(t, "Leopoldstraße 42", store.Inserted[0].Shipment.Address)
}

func TestCreateShipment_MalformedBody(t *testing.T) {
	tests := []struct {
		name string
		body string
		want string
	}{
		{"empty body", "", "body must not be empty"},
		{"not JSON", "recipient=Lena", "badly-formed JSON"},
		{"truncated JSON", `{"recipient_name":"Lena"`, "badly-formed JSON"},
		{"weight as a string", `{"recipient_name":"Lena","address":"Somewhere 1","weight_kg":"2.4"}`, `incorrect JSON type for field "weight_kg"`},
		{"recipient as a number", `{"recipient_name":42,"address":"Somewhere 1","weight_kg":1}`, `incorrect JSON type for field "recipient_name"`},
		{"an array instead of an object", `[]`, "incorrect JSON type"},
		{"two JSON values", validShipmentBody + validShipmentBody, "single JSON value"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			h, store := newTestHandlersWithShipments()

			rec := createShipment(t, h, testsupport.ShopAKey, tt.body)

			assert.Equal(t, http.StatusBadRequest, rec.Code)
			assert.Contains(t, testsupport.ErrorMessage(t, rec), tt.want)
			assert.Empty(t, store.Inserted)
		})
	}
}

func TestCreateShipment_BodyTooLarge(t *testing.T) {
	h, store := newTestHandlersWithShipments()
	body := `{"recipient_name":"` + strings.Repeat("a", maxBodyBytes) + `","address":"Somewhere 1","weight_kg":1}`

	rec := createShipment(t, h, testsupport.ShopAKey, body)

	assert.Equal(t, http.StatusBadRequest, rec.Code)
	assert.Contains(t, testsupport.ErrorMessage(t, rec), "must not be larger than")
	assert.Empty(t, store.Inserted)
}

func TestCreateShipment_StoreFailure_Returns500WithoutDetails(t *testing.T) {
	h, store := newTestHandlersWithShipments()
	store.Err = errors.New(`pq: relation "shipments" does not exist`)

	rec := createShipment(t, h, testsupport.ShopAKey, validShipmentBody)

	assert.Equal(t, http.StatusInternalServerError, rec.Code)
	assert.NotContains(t, rec.Body.String(), "relation")
	assert.NotEmpty(t, testsupport.ErrorMessage(t, rec))
}
