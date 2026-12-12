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
	"sync"
	"syscall"
	"time"
)

// Serve starts the HTTP server and blocks until a shutdown signal arrives. On
// SIGINT/SIGTERM it stops accepting connections, lets in-flight requests finish
// up to a deadline, waits for the background goroutines tracked by wg, then returns.
func Serve(logger *slog.Logger, port int, handler http.Handler, wg *sync.WaitGroup) error {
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

		if err := srv.Shutdown(ctx); err != nil {
			shutdownError <- err
			return
		}

		// Wait for background goroutines before reporting clean shutdown.
		logger.Info("completing background tasks", "addr", srv.Addr)
		wg.Wait()
		shutdownError <- nil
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
