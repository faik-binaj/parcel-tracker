// Package middleware holds the HTTP middleware that wraps every route.
package middleware

import (
	"log/slog"

	"github.com/faikbinaj/parcel-tracker/api/internal/repositories"
	"github.com/faikbinaj/parcel-tracker/api/internal/response"
)

// Middleware carries the dependencies the middleware functions share.
type Middleware struct {
	logger   *slog.Logger
	users    repositories.UserStore
	response response.Writer
	metrics  *metrics
}

func New(logger *slog.Logger, users repositories.UserStore) *Middleware {
	return &Middleware{
		logger:   logger,
		users:    users,
		response: response.Writer{Logger: logger},
		metrics:  &metrics{byStatus: make(map[int]int64)},
	}
}
