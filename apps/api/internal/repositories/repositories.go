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

// Repositories is the single DB access point, built once in main and injected.
type Repositories struct {
	Users UserStore
}

func New(db *pgxpool.Pool) Repositories {
	return Repositories{
		Users: UserRepository{DB: db},
	}
}
