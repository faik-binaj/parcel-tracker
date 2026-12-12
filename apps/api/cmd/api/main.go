package main

import (
	"context"
	"log/slog"
	"os"
	"strconv"
	"sync"
	"time"

	"github.com/faikbinaj/parcel-tracker/api/internal/data"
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

// application is the dependency-injection container shared by every handler and
// middleware, avoiding package-level globals.
type application struct {
	config config
	logger *slog.Logger
	models data.Models
	wg     sync.WaitGroup // tracks background goroutines for graceful shutdown
}

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	cfg := loadConfig()

	db, err := openDB(cfg)
	if err != nil {
		logger.Error("database connection failed", "err", err)
		os.Exit(1)
	}
	defer db.Close()
	logger.Info("database connection pool established")

	app := &application{
		config: cfg,
		logger: logger,
		models: data.NewModels(db),
	}
	if err := app.serve(); err != nil {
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
