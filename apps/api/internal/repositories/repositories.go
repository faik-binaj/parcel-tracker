// Package repositories holds all database access.
package repositories

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrRecordNotFound = errors.New("record not found")

// UserStore is what the HTTP layer needs from user storage. It is an interface so
// handler and middleware tests can swap in an in-memory fake and stay off the database.
type UserStore interface {
	GetForAPIKey(ctx context.Context, key string) (*User, error)
}

// ShipmentStore is an interface so handler tests can use an in-memory fake.
type ShipmentStore interface {
	Insert(ctx context.Context, userID string, s *Shipment) error
	Get(ctx context.Context, userID, id string) (*ShipmentDetail, error)
	List(ctx context.Context, userID string, f ShipmentFilters) ([]*Shipment, int, error)
}

// EventStore is an interface so the webhook handler can be tested without a database.
type EventStore interface {
	Record(ctx context.Context, e CarrierEvent) (RecordResult, error)
}

// HealthStore is an interface so the health check can be tested against a database that is down.
type HealthStore interface {
	Ping(ctx context.Context) error
}

// Repositories is the single DB access point, built once in main and injected.
type Repositories struct {
	Users     UserStore
	Shipments ShipmentStore
	Events    EventStore
	Health    HealthStore
}

func New(db *pgxpool.Pool) Repositories {
	return Repositories{
		Users:     UserRepository{DB: db},
		Shipments: ShipmentRepository{DB: db},
		Events:    EventRepository{DB: db},
		Health:    HealthRepository{DB: db},
	}
}
