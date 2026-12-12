package validators

import "github.com/faikbinaj/parcel-tracker/api/internal/repositories"

const (
	maxRecipientNameBytes = 200
	maxAddressBytes       = 500
	// The column is numeric(7,3): below a gram rounds to 0 and fails the database check.
	minWeightKg = 0.001
	maxWeightKg = 1000
)

func ValidateShipment(v *Validator, s *repositories.Shipment) {
	v.Check(s.RecipientName != "", "recipient_name", "must be provided")
	v.Check(len(s.RecipientName) <= maxRecipientNameBytes, "recipient_name", "must not exceed 200 bytes")

	v.Check(s.Address != "", "address", "must be provided")
	v.Check(len(s.Address) <= maxAddressBytes, "address", "must not exceed 500 bytes")

	v.Check(s.WeightKg > 0, "weight_kg", "must be greater than zero")
	v.Check(s.WeightKg >= minWeightKg, "weight_kg", "must be at least 0.001 kg")
	v.Check(s.WeightKg <= maxWeightKg, "weight_kg", "must not exceed 1000 kg")
}

const (
	maxPage        = 1_000_000
	maxPageSize    = 100
	maxSearchBytes = 50
)

func ValidateShipmentFilters(v *Validator, f repositories.ShipmentFilters) {
	for _, status := range f.Statuses {
		v.Check(PermittedValue(status, repositories.ValidStatuses...), "status", "must be a valid shipment status")
	}
	v.Check(len(f.Search) <= maxSearchBytes, "search", "must not exceed 50 bytes")

	v.Check(f.Page > 0, "page", "must be greater than zero")
	// Caps OFFSET, which PostgreSQL has to scan past: an unbounded page is a cheap way to load the database.
	v.Check(f.Page <= maxPage, "page", "must be a maximum of 1 million")
	v.Check(f.PageSize > 0, "page_size", "must be greater than zero")
	v.Check(f.PageSize <= maxPageSize, "page_size", "must be a maximum of 100")
}

const (
	maxEventIDBytes  = 200
	maxLocationBytes = 200
)

// ValidateCarrierEvent uses the carrier's field names as keys, since the carrier reads these messages.
func ValidateCarrierEvent(v *Validator, e repositories.CarrierEvent) {
	v.Check(e.EventID != "", "eventId", "must be provided")
	v.Check(len(e.EventID) <= maxEventIDBytes, "eventId", "must not exceed 200 bytes")

	v.Check(e.TrackingNumber != "", "trackingNumber", "must be provided")
	v.Check(len(e.TrackingNumber) <= maxSearchBytes, "trackingNumber", "must not exceed 50 bytes")

	v.Check(e.Status != "", "status", "must be provided")
	// CREATED is ours alone: a carrier sending it could move a shipment back to the start.
	v.Check(PermittedValue(e.Status, repositories.CarrierStatuses...), "status", "must be one of PICKED_UP, IN_TRANSIT, OUT_FOR_DELIVERY, DELIVERED, EXCEPTION")

	v.Check(len(e.Location) <= maxLocationBytes, "location", "must not exceed 200 bytes")
}
