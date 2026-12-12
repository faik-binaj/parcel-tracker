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
