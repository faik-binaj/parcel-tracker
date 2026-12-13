// Package handlers holds the HTTP handlers and the route table.
package handlers

import (
	"log/slog"

	"github.com/faikbinaj/parcel-tracker/api/internal/middleware"
	"github.com/faikbinaj/parcel-tracker/api/internal/repositories"
	"github.com/faikbinaj/parcel-tracker/api/internal/response"
)

// Handlers carries the dependencies every handler shares.
type Handlers struct {
	env           string
	version       string
	webhookSecret string
	logger        *slog.Logger
	middleware    *middleware.Middleware
	shipments     repositories.ShipmentStore
	events        repositories.EventStore
	health        repositories.HealthStore
	response      response.Writer
}

// Config groups plain settings so New does not grow a parameter per value.
type Config struct {
	Env     string
	Version string
	// WebhookSecret verifies the carrier's signature; with an empty one every webhook call is rejected.
	WebhookSecret string
}

func New(logger *slog.Logger, mw *middleware.Middleware, shipments repositories.ShipmentStore, events repositories.EventStore, health repositories.HealthStore, cfg Config) *Handlers {
	return &Handlers{
		env:           cfg.Env,
		version:       cfg.Version,
		webhookSecret: cfg.WebhookSecret,
		logger:        logger,
		middleware:    mw,
		shipments:     shipments,
		events:        events,
		health:        health,
		response:      response.Writer{Logger: logger},
	}
}
