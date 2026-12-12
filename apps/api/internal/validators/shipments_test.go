package validators

import (
	"strings"
	"testing"

	"github.com/faikbinaj/parcel-tracker/api/internal/repositories"
	"github.com/stretchr/testify/assert"
)

func validShipment() *repositories.Shipment {
	return &repositories.Shipment{
		RecipientName: "Lena Hoffmann",
		Address:       "Leopoldstraße 42, 80802 München, Germany",
		WeightKg:      2.4,
	}
}

func TestValidateShipment_Valid(t *testing.T) {
	v := New()

	ValidateShipment(v, validShipment())

	assert.True(t, v.Valid(), "unexpected errors: %v", v.Errors)
}

func TestValidateShipment_Boundaries(t *testing.T) {
	tests := []struct {
		name   string
		mutate func(*repositories.Shipment)
		field  string // empty means the shipment must be valid
		want   string
	}{
		{"recipient at the limit", func(s *repositories.Shipment) { s.RecipientName = strings.Repeat("a", 200) }, "", ""},
		{"recipient over the limit", func(s *repositories.Shipment) { s.RecipientName = strings.Repeat("a", 201) }, "recipient_name", "must not exceed 200 bytes"},
		{"empty recipient", func(s *repositories.Shipment) { s.RecipientName = "" }, "recipient_name", "must be provided"},

		{"address at the limit", func(s *repositories.Shipment) { s.Address = strings.Repeat("a", 500) }, "", ""},
		{"address over the limit", func(s *repositories.Shipment) { s.Address = strings.Repeat("a", 501) }, "address", "must not exceed 500 bytes"},
		{"empty address", func(s *repositories.Shipment) { s.Address = "" }, "address", "must be provided"},

		{"lightest storable weight", func(s *repositories.Shipment) { s.WeightKg = 0.001 }, "", ""},
		// numeric(7,3) would round this to 0 and trip the database check.
		{"lighter than a gram", func(s *repositories.Shipment) { s.WeightKg = 0.0004 }, "weight_kg", "must be at least 0.001 kg"},
		{"zero weight", func(s *repositories.Shipment) { s.WeightKg = 0 }, "weight_kg", "must be greater than zero"},
		{"negative weight", func(s *repositories.Shipment) { s.WeightKg = -1 }, "weight_kg", "must be greater than zero"},
		{"heaviest allowed weight", func(s *repositories.Shipment) { s.WeightKg = 1000 }, "", ""},
		{"over the weight limit", func(s *repositories.Shipment) { s.WeightKg = 1000.001 }, "weight_kg", "must not exceed 1000 kg"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := validShipment()
			tt.mutate(s)
			v := New()

			ValidateShipment(v, s)

			if tt.field == "" {
				assert.True(t, v.Valid(), "unexpected errors: %v", v.Errors)
				return
			}
			assert.Equal(t, map[string]string{tt.field: tt.want}, v.Errors)
		})
	}
}

func TestValidator(t *testing.T) {
	t.Run("starts valid", func(t *testing.T) {
		assert.True(t, New().Valid())
	})

	t.Run("keeps the first message per field", func(t *testing.T) {
		v := New()
		v.AddError("weight_kg", "first")
		v.AddError("weight_kg", "second")

		assert.Equal(t, map[string]string{"weight_kg": "first"}, v.Errors)
		assert.False(t, v.Valid())
	})

	t.Run("Check records only failures", func(t *testing.T) {
		v := New()
		v.Check(true, "a", "should not appear")
		v.Check(false, "b", "appears")

		assert.Equal(t, map[string]string{"b": "appears"}, v.Errors)
	})

	t.Run("PermittedValue", func(t *testing.T) {
		assert.True(t, PermittedValue("CREATED", repositories.ValidStatuses...))
		assert.False(t, PermittedValue("LOST", repositories.ValidStatuses...))
	})
}

func TestValidateShipmentFilters(t *testing.T) {
	valid := repositories.ShipmentFilters{Page: 1, PageSize: 20}

	tests := []struct {
		name   string
		mutate func(*repositories.ShipmentFilters)
		field  string // empty means the filters must be valid
		want   string
	}{
		{"defaults", func(f *repositories.ShipmentFilters) {}, "", ""},
		{"every status is accepted", func(f *repositories.ShipmentFilters) { f.Statuses = []string{repositories.StatusOutForDelivery} }, "", ""},
		{"several statuses", func(f *repositories.ShipmentFilters) { f.Statuses = repositories.ValidStatuses }, "", ""},
		{"unknown status", func(f *repositories.ShipmentFilters) { f.Statuses = []string{"LOST"} }, "status", "must be a valid shipment status"},
		{"one unknown among valid ones", func(f *repositories.ShipmentFilters) { f.Statuses = []string{repositories.StatusCreated, "LOST"} }, "status", "must be a valid shipment status"},
		{"search at the limit", func(f *repositories.ShipmentFilters) { f.Search = strings.Repeat("9", 50) }, "", ""},
		{"search over the limit", func(f *repositories.ShipmentFilters) { f.Search = strings.Repeat("9", 51) }, "search", "must not exceed 50 bytes"},
		{"page zero", func(f *repositories.ShipmentFilters) { f.Page = 0 }, "page", "must be greater than zero"},
		{"largest page", func(f *repositories.ShipmentFilters) { f.Page = 1_000_000 }, "", ""},
		{"page over the limit", func(f *repositories.ShipmentFilters) { f.Page = 1_000_001 }, "page", "must be a maximum of 1 million"},
		{"page size zero", func(f *repositories.ShipmentFilters) { f.PageSize = 0 }, "page_size", "must be greater than zero"},
		{"largest page size", func(f *repositories.ShipmentFilters) { f.PageSize = 100 }, "", ""},
		{"page size over the limit", func(f *repositories.ShipmentFilters) { f.PageSize = 101 }, "page_size", "must be a maximum of 100"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			f := valid
			tt.mutate(&f)
			v := New()

			ValidateShipmentFilters(v, f)

			if tt.field == "" {
				assert.True(t, v.Valid(), "unexpected errors: %v", v.Errors)
				return
			}
			assert.Equal(t, map[string]string{tt.field: tt.want}, v.Errors)
		})
	}
}

func TestValidateCarrierEvent(t *testing.T) {
	valid := repositories.CarrierEvent{EventID: "evt_1", TrackingNumber: "PT-100234", Status: repositories.StatusInTransit, Location: "Tirana Hub"}

	t.Run("a complete event is valid", func(t *testing.T) {
		v := New()

		ValidateCarrierEvent(v, valid)

		assert.True(t, v.Valid(), v.Errors)
	})

	t.Run("every carrier status is accepted", func(t *testing.T) {
		for _, status := range repositories.CarrierStatuses {
			v := New()
			e := valid
			e.Status = status

			ValidateCarrierEvent(v, e)

			assert.True(t, v.Valid(), status)
		}
	})

	t.Run("location is optional", func(t *testing.T) {
		v := New()
		e := valid
		e.Location = ""

		ValidateCarrierEvent(v, e)

		assert.True(t, v.Valid(), v.Errors)
	})

	tests := []struct {
		name   string
		change func(e *repositories.CarrierEvent)
		field  string
	}{
		{"empty event id", func(e *repositories.CarrierEvent) { e.EventID = "" }, "eventId"},
		{"event id over 200 bytes", func(e *repositories.CarrierEvent) { e.EventID = strings.Repeat("x", 201) }, "eventId"},
		{"empty tracking number", func(e *repositories.CarrierEvent) { e.TrackingNumber = "" }, "trackingNumber"},
		{"tracking number over 50 bytes", func(e *repositories.CarrierEvent) { e.TrackingNumber = strings.Repeat("x", 51) }, "trackingNumber"},
		{"empty status", func(e *repositories.CarrierEvent) { e.Status = "" }, "status"},
		{"unknown status", func(e *repositories.CarrierEvent) { e.Status = "LOST" }, "status"},
		{"CREATED belongs to the API", func(e *repositories.CarrierEvent) { e.Status = repositories.StatusCreated }, "status"},
		{"location over 200 bytes", func(e *repositories.CarrierEvent) { e.Location = strings.Repeat("x", 201) }, "location"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			v := New()
			e := valid
			tt.change(&e)

			ValidateCarrierEvent(v, e)

			assert.Contains(t, v.Errors, tt.field)
			assert.Len(t, v.Errors, 1)
		})
	}
}
