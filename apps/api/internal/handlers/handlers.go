// Package handlers holds the HTTP handlers and the route table.
package handlers

import (
	"log/slog"

	"github.com/faikbinaj/parcel-tracker/api/internal/middleware"
	"github.com/faikbinaj/parcel-tracker/api/internal/response"
)

// Handlers carries the dependencies every handler shares.
type Handlers struct {
	env        string
	version    string
	middleware *middleware.Middleware
	response   response.Writer
}

func New(logger *slog.Logger, mw *middleware.Middleware, env, version string) *Handlers {
	return &Handlers{
		env:        env,
		version:    version,
		middleware: mw,
		response:   response.Writer{Logger: logger},
	}
}
