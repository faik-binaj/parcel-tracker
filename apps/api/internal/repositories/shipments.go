package repositories

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	StatusCreated        = "CREATED"
	StatusPickedUp       = "PICKED_UP"
	StatusInTransit      = "IN_TRANSIT"
	StatusOutForDelivery = "OUT_FOR_DELIVERY"
	StatusDelivered      = "DELIVERED"
	StatusException      = "EXCEPTION"
)

var ValidStatuses = []string{
	StatusCreated, StatusPickedUp, StatusInTransit,
	StatusOutForDelivery, StatusDelivered, StatusException,
}

// Shipment has no owner field on purpose: the owner is always the caller and never leaves the server.
type Shipment struct {
	ID               string    `json:"id"`
	TrackingNumber   string    `json:"tracking_number"`
	RecipientName    string    `json:"recipient_name"`
	Address          string    `json:"address"`
	WeightKg         float64   `json:"weight_kg"`
	Status           string    `json:"status"`
	StatusOccurredAt time.Time `json:"status_occurred_at"`
	CreatedAt        time.Time `json:"created_at"`
}

type ShipmentRepository struct {
	DB *pgxpool.Pool
}

// Insert reads weight_kg back because the column rounds to grams and the response must show what was stored.
func (m ShipmentRepository) Insert(ctx context.Context, userID string, s *Shipment) error {
	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()

	return m.DB.QueryRow(ctx,
		`INSERT INTO shipments (user_id, recipient_name, address, weight_kg)
		 VALUES ($1, $2, $3, $4)
		 RETURNING id, tracking_number, weight_kg, status, status_occurred_at, created_at`,
		userID, s.RecipientName, s.Address, s.WeightKg,
	).Scan(&s.ID, &s.TrackingNumber, &s.WeightKg, &s.Status, &s.StatusOccurredAt, &s.CreatedAt)
}
