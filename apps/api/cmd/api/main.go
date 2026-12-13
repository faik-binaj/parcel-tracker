package main

import (
	"context"
	"errors"
	"log/slog"
	"os"
	"strconv"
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
	// seedDemo is off unless asked for, so a production database is never given invented shipments.
	seedDemo bool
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

	if cfg.seedDemo {
		seeded, err := repositories.SeedDemoShipments(context.Background(), db, time.Now())
		switch {
		// Demo data is a convenience: failing to add it is no reason to refuse to serve.
		case err != nil:
			logger.Error("demo data not seeded", "err", err)
		case seeded > 0:
			logger.Info("demo data seeded", "shipments", seeded)
		default:
			logger.Info("demo data skipped: shipments already exist")
		}
	}

	// Dependencies are wired here once and injected, so no package holds globals.
	repos := repositories.New(db)
	mw := middleware.New(logger, repos.Users)
	h := handlers.New(logger, mw, repos.Shipments, repos.Events, repos.Health, handlers.Config{
		Env:           cfg.env,
		Version:       version,
		WebhookSecret: cfg.webhook.secret,
	})

	logger.Info("starting api", "env", cfg.env, "version", version)
	if err := lifecycle.Serve(logger, cfg.port, h.Routes()); err != nil {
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
	cfg.seedDemo = envBool("SEED_DEMO_DATA", false)
	return cfg
}

// validate fails at startup, not on the first webhook call, when a required setting is missing.
func (cfg config) validate() error {
	// Without this pgx falls back to libpq defaults and the failure is a confusing connection error.
	if cfg.db.dsn == "" {
		return errors.New("DATABASE_URL must be set: the API cannot run without its database")
	}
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

func envBool(key string, fallback bool) bool {
	if v, ok := os.LookupEnv(key); ok {
		if b, err := strconv.ParseBool(v); err == nil {
			return b
		}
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
