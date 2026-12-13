// Package lifecycle starts the HTTP server and shuts it down gracefully.
package lifecycle

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
)

// Serve starts the HTTP server and blocks until a shutdown signal arrives. On
// SIGINT/SIGTERM it stops accepting connections, lets in-flight requests finish
// up to a deadline, then returns.
func Serve(logger *slog.Logger, port int, handler http.Handler) error {
	srv := &http.Server{
		Addr:         fmt.Sprintf(":%d", port),
		Handler:      handler,
		IdleTimeout:  time.Minute,
		ReadTimeout:  5 * time.Second,
		WriteTimeout: 10 * time.Second,
		ErrorLog:     slog.NewLogLogger(logger.Handler(), slog.LevelError),
	}

	// shutdownError relays any error from the shutdown goroutine to the main flow.
	shutdownError := make(chan error)

	go func() {
		quit := make(chan os.Signal, 1)
		signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
		s := <-quit

		logger.Info("shutting down server", "signal", s.String())

		ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer cancel()

		// Shutdown returns once every in-flight request has finished, or with an error when the deadline passes first.
		shutdownError <- srv.Shutdown(ctx)
	}()

	logger.Info("starting server", "addr", srv.Addr)

	err := srv.ListenAndServe()
	if !errors.Is(err, http.ErrServerClosed) {
		return err
	}

	// Clean shutdown in progress: wait for the goroutine's result.
	if err := <-shutdownError; err != nil {
		return err
	}

	logger.Info("stopped server", "addr", srv.Addr)
	return nil
}
