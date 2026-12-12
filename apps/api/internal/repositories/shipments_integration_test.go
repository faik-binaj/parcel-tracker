package repositories

import (
	"context"
	"regexp"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func seededUserID(t *testing.T, db *pgxpool.Pool, name string) string {
	t.Helper()
	var id string
	require.NoError(t, db.QueryRow(context.Background(),
		`SELECT id FROM users WHERE name = $1`, name).Scan(&id))
	return id
}

func TestShipmentRepository_Insert_Integration(t *testing.T) {
	db := newTestDB(t)
	shipments := ShipmentRepository{DB: db}
	ctx := context.Background()
	shopA := seededUserID(t, db, "shop-a")
	shopB := seededUserID(t, db, "shop-b")

	t.Run("fills in the generated fields and stores the row for its owner", func(t *testing.T) {
		before := time.Now().Add(-time.Minute)
		s := &Shipment{RecipientName: "Lena Hoffmann", Address: "Leopoldstraße 42, München", WeightKg: 2.4}

		require.NoError(t, shipments.Insert(ctx, shopA, s))

		assert.NotEmpty(t, s.ID)
		assert.Regexp(t, regexp.MustCompile(`^PT-\d{6}$`), s.TrackingNumber)
		assert.Equal(t, StatusCreated, s.Status)
		assert.True(t, s.CreatedAt.After(before))
		assert.Equal(t, s.CreatedAt, s.StatusOccurredAt, "a new shipment's status dates from its creation")

		var owner, recipient, address string
		var weight float64
		require.NoError(t, db.QueryRow(ctx,
			`SELECT user_id, recipient_name, address, weight_kg FROM shipments WHERE id = $1`, s.ID,
		).Scan(&owner, &recipient, &address, &weight))
		assert.Equal(t, shopA, owner)
		assert.Equal(t, "Lena Hoffmann", recipient)
		assert.Equal(t, "Leopoldstraße 42, München", address)
		assert.Equal(t, 2.4, weight)
	})

	t.Run("each shipment gets its own tracking number, across shops", func(t *testing.T) {
		seen := map[string]bool{}
		for i, owner := range []string{shopA, shopB, shopA, shopB} {
			s := &Shipment{RecipientName: "R", Address: "A", WeightKg: 1}
			require.NoError(t, shipments.Insert(ctx, owner, s), "insert %d", i)
			assert.False(t, seen[s.TrackingNumber], "tracking number %s was issued twice", s.TrackingNumber)
			seen[s.TrackingNumber] = true
		}
	})

	// The column keeps grams, and the response must show what was stored.
	t.Run("returns the weight as stored, rounded to grams", func(t *testing.T) {
		s := &Shipment{RecipientName: "R", Address: "A", WeightKg: 2.34567}

		require.NoError(t, shipments.Insert(ctx, shopA, s))

		assert.Equal(t, 2.346, s.WeightKg)
	})

	t.Run("the database rejects a non-positive weight", func(t *testing.T) {
		err := shipments.Insert(ctx, shopA, &Shipment{RecipientName: "R", Address: "A", WeightKg: 0})

		var pgErr *pgconn.PgError
		require.ErrorAs(t, err, &pgErr)
		assert.Equal(t, "shipments_weight_kg_check", pgErr.ConstraintName)
	})

	t.Run("the database rejects an owner that does not exist", func(t *testing.T) {
		err := shipments.Insert(ctx, "00000000-0000-0000-0000-000000000000",
			&Shipment{RecipientName: "R", Address: "A", WeightKg: 1})

		var pgErr *pgconn.PgError
		require.ErrorAs(t, err, &pgErr)
		assert.Equal(t, "shipments_user_id_fkey", pgErr.ConstraintName)
	})
}
