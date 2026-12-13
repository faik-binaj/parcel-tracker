package repositories

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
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

// CarrierStatuses are the ones a carrier event may carry: every status except CREATED, which only the API sets.
var CarrierStatuses = []string{
	StatusPickedUp,
	StatusInTransit,
	StatusOutForDelivery,
	StatusDelivered,
	StatusException,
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

// ShipmentDetail adds the history; Events is never nil so a new shipment serialises as "events": [].
type ShipmentDetail struct {
	Shipment
	Events []*Event `json:"events"`
}

// CreatedEventIDPrefix marks the event the API writes itself when a shipment is created.
const CreatedEventIDPrefix = "pt-created-"

type ShipmentRepository struct {
	DB *pgxpool.Pool
}

// Insert reads weight_kg back because the column rounds to grams and the response must show what was stored.
func (r ShipmentRepository) Insert(ctx context.Context, userID string, s *Shipment) error {
	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()

	tx, err := r.DB.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	err = tx.QueryRow(ctx,
		`INSERT INTO shipments (user_id, recipient_name, address, weight_kg)
		 VALUES ($1, $2, $3, $4)
		 RETURNING id, tracking_number, weight_kg, status, status_occurred_at, created_at`,
		userID, s.RecipientName, s.Address, s.WeightKg,
	).Scan(&s.ID, &s.TrackingNumber, &s.WeightKg, &s.Status, &s.StatusOccurredAt, &s.CreatedAt)
	if err != nil {
		return err
	}

	// The history starts with the creation itself, so a new shipment's timeline is never empty.
	// The id is prefixed so it cannot collide with an id the carrier chooses.
	if _, err := tx.Exec(ctx,
		`INSERT INTO events (shipment_id, event_id, status, occurred_at)
		 VALUES ($1, $2, $3, $4)`,
		s.ID, CreatedEventIDPrefix+s.ID, StatusCreated, s.CreatedAt); err != nil {
		return err
	}

	return tx.Commit(ctx)
}

// Get filters by owner in SQL, so another shop's id matches no row and looks exactly like a missing one.
func (r ShipmentRepository) Get(ctx context.Context, userID, id string) (*ShipmentDetail, error) {
	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()

	d := ShipmentDetail{Events: []*Event{}}
	err := r.DB.QueryRow(ctx,
		`SELECT id, tracking_number, recipient_name, address, weight_kg,
		        status, status_occurred_at, created_at
		 FROM shipments
		 WHERE id = $1 AND user_id = $2`, id, userID,
	).Scan(&d.ID, &d.TrackingNumber, &d.RecipientName, &d.Address, &d.WeightKg,
		&d.Status, &d.StatusOccurredAt, &d.CreatedAt)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrRecordNotFound
		}
		return nil, err
	}

	// The creation leads whatever the clocks say: a carrier event timed just before it is clock skew, not history.
	// received_at breaks ties so two events with the same occurred_at keep a stable order.
	rows, err := r.DB.Query(ctx,
		`SELECT id, event_id, status, location, occurred_at, received_at
		 FROM events
		 WHERE shipment_id = $1
		 ORDER BY (event_id = $2) DESC, occurred_at ASC, received_at ASC, id ASC`, d.ID, CreatedEventIDPrefix+d.ID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	for rows.Next() {
		var e Event
		if err := rows.Scan(&e.ID, &e.EventID, &e.Status, &e.Location, &e.OccurredAt, &e.ReceivedAt); err != nil {
			return nil, err
		}
		d.Events = append(d.Events, &e)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return &d, nil
}

// likeEscaper makes a search term literal, so "%" or "_" typed by a user cannot match everything.
var likeEscaper = strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)

const shipmentListWhere = `
	WHERE user_id = $1
	  AND (cardinality($2::text[]) = 0 OR status = ANY($2::text[]))
	  AND ($3 = '' OR tracking_number ILIKE '%' || $3 || '%')`

// List counts separately from the page query, so a page past the end still reports the real total.
func (r ShipmentRepository) List(ctx context.Context, userID string, f ShipmentFilters) ([]*Shipment, int, error) {
	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()

	search := likeEscaper.Replace(f.Search)
	// A nil slice is sent as NULL, which would match no row; an empty array means "any status".
	statuses := f.Statuses
	if statuses == nil {
		statuses = []string{}
	}

	var total int
	err := r.DB.QueryRow(ctx,
		`SELECT count(*) FROM shipments`+shipmentListWhere,
		userID, statuses, search,
	).Scan(&total)
	if err != nil {
		return nil, 0, err
	}

	// id breaks ties so shipments created in the same instant do not swap places between pages.
	rows, err := r.DB.Query(ctx,
		`SELECT id, tracking_number, recipient_name, address, weight_kg,
		        status, status_occurred_at, created_at
		 FROM shipments`+shipmentListWhere+`
		 ORDER BY created_at DESC, id DESC
		 LIMIT $4 OFFSET $5`,
		userID, statuses, search, f.limit(), f.offset())
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	shipments := []*Shipment{}
	for rows.Next() {
		var s Shipment
		if err := rows.Scan(&s.ID, &s.TrackingNumber, &s.RecipientName, &s.Address, &s.WeightKg,
			&s.Status, &s.StatusOccurredAt, &s.CreatedAt); err != nil {
			return nil, 0, err
		}
		shipments = append(shipments, &s)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	return shipments, total, nil
}
