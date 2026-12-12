package main

import (
	"context"
	"errors"
	"log/slog"
	"os"
	"strconv"
	"sync"
	"time"

	"github.com/faikbinaj/parcel-tracker/api/internal/handlers"
	"github.com/faikbinaj/parcel-tracker/api/internal/lifecycle"
	"github.com/faikbinaj/parcel-tracker/api/internal/middleware"
	"github.com/faikbinaj/parcel-tracker/api/internal/repositories"
	"github.com/jackc/pgx/v5/pgxpool"
)

// version is reported by the health endpoint.
const version = "1.0.0"

// config holds all runtime configuration. Every value comes from the environment
// so the same binary runs unchanged in docker compose and in tests.
type config struct {
	port int
	env  string
	db   struct {
		dsn string
	}
	webhook struct {
		// secret verifies the carrier's HMAC-SHA256 signature over the raw request body.
		secret string
	}
}

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	cfg := loadConfig()
	if err := cfg.validate(); err != nil {
		logger.Error("invalid configuration", "err", err)
		os.Exit(1)
	}

	db, err := openDB(cfg)
	if err != nil {
		logger.Error("database connection failed", "err", err)
		os.Exit(1)
	}
	defer db.Close()
	logger.Info("database connection pool established")

	// Dependencies are wired here once and injected, so no package holds globals.
	repos := repositories.New(db)
	mw := middleware.New(logger, repos.Users)
	h := handlers.New(logger, mw, repos.Shipments, repos.Events, handlers.Config{
		Env:           cfg.env,
		Version:       version,
		WebhookSecret: cfg.webhook.secret,
	})

	// wg tracks background goroutines so shutdown can wait for them.
	var wg sync.WaitGroup

	logger.Info("starting api", "env", cfg.env, "version", version)
	if err := lifecycle.Serve(logger, cfg.port, h.Routes(), &wg); err != nil {
		logger.Error("server error", "err", err)
		os.Exit(1)
	}
}

func openDB(cfg config) (*pgxpool.Pool, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, cfg.db.dsn)
	if err != nil {
		return nil, err
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, err
	}
	return pool, nil
}

// loadConfig reads configuration from the environment with sensible fallbacks.
func loadConfig() config {
	var cfg config
	cfg.port = envInt("PORT", 8080)
	cfg.env = envStr("ENV", "development")
	cfg.db.dsn = envStr("DATABASE_URL", "")
	cfg.webhook.secret = envStr("WEBHOOK_SECRET", "")
	return cfg
}

// validate fails at startup, not on the first webhook call, when a required setting is missing.
func (cfg config) validate() error {
	if cfg.webhook.secret == "" {
		return errors.New("WEBHOOK_SECRET must be set: without it carrier events cannot be verified")
	}
	return nil
}

func envStr(key, fallback string) string {
	if v, ok := os.LookupEnv(key); ok {
		return v
	}
	return fallback
}

func envInt(key string, fallback int) int {
	if v, ok := os.LookupEnv(key); ok {
		if n, err := strconv.Atoi(v); err == nil {
			return n
		}
	}
	return fallback
}
