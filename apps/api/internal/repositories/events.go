package repositories

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/faikbinaj/parcel-tracker/api/internal/services/tracking"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Event is one carrier update; ReceivedAt differs from OccurredAt because events can arrive late.
type Event struct {
	ID         string    `json:"id"`
	EventID    string    `json:"event_id"`
	Status     string    `json:"status"`
	Location   string    `json:"location"`
	OccurredAt time.Time `json:"occurred_at"`
	ReceivedAt time.Time `json:"received_at"`
}

// CarrierEvent is addressed by tracking number because the carrier never learns our shipment ids.
type CarrierEvent struct {
	EventID        string
	TrackingNumber string
	Status         string
	Location       string
	OccurredAt     time.Time
}

type RecordResult string

const (
	EventApplied   RecordResult = "applied"
	EventRecorded  RecordResult = "recorded"
	EventDuplicate RecordResult = "duplicate"
)

type EventRepository struct {
	DB *pgxpool.Pool
}

// Record stores the event and updates the shipment's status in one transaction, so neither can happen without the other.
func (r EventRepository) Record(ctx context.Context, e CarrierEvent) (RecordResult, error) {
	// Shorter than the 5 seconds the carrier waits, so it gets our 500 and not its own timeout.
	ctx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()

	tx, err := r.DB.Begin(ctx)
	if err != nil {
		return "", fmt.Errorf("begin: %w", err)
	}
	// A no-op after Commit; on any early return it releases the row lock.
	defer func() { _ = tx.Rollback(ctx) }()

	// FOR UPDATE makes events for one shipment take turns: each decides against the status the previous one left.
	var shipmentID string
	var current tracking.State
	err = tx.QueryRow(ctx,
		`SELECT id, status, status_occurred_at FROM shipments WHERE tracking_number = $1 FOR UPDATE`,
		e.TrackingNumber,
	).Scan(&shipmentID, &current.Status, &current.OccurredAt)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return "", ErrRecordNotFound
		}
		return "", fmt.Errorf("lock shipment: %w", err)
	}

	// The unique event_id is what makes a redelivery harmless, even when two copies arrive at the same instant.
	tag, err := tx.Exec(ctx,
		`INSERT INTO events (shipment_id, event_id, status, location, occurred_at)
		 VALUES ($1, $2, $3, $4, $5)
		 ON CONFLICT (event_id) DO NOTHING`,
		shipmentID, e.EventID, e.Status, e.Location, e.OccurredAt)
	if err != nil {
		return "", fmt.Errorf("insert event: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return EventDuplicate, nil
	}

	result := EventRecorded
	if tracking.Applies(current, e.Status, e.OccurredAt) {
		if _, err := tx.Exec(ctx,
			`UPDATE shipments SET status = $1, status_occurred_at = $2 WHERE id = $3`,
			e.Status, e.OccurredAt, shipmentID); err != nil {
			return "", fmt.Errorf("update status: %w", err)
		}
		result = EventApplied
	}

	if err := tx.Commit(ctx); err != nil {
		return "", fmt.Errorf("commit: %w", err)
	}
	return result, nil
}
