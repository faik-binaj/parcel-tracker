package repositories

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

type HealthRepository struct {
	DB *pgxpool.Pool
}

// Ping's deadline is shorter than the probe's own timeout, so a hung database is reported as down and not as a probe timeout.
func (r HealthRepository) Ping(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()

	return r.DB.Ping(ctx)
}
