package repositories

import (
	"context"
	"fmt"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

var baseTime = time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)

// seedShipment writes a row with a chosen status and age, which Insert cannot do.
func seedShipment(t *testing.T, db *pgxpool.Pool, userID, status string, createdAt time.Time) *Shipment {
	t.Helper()
	s := &Shipment{}
	require.NoError(t, db.QueryRow(context.Background(),
		`INSERT INTO shipments (user_id, recipient_name, address, weight_kg, status, status_occurred_at, created_at)
		 VALUES ($1, 'Recipient', 'Address 1', 1.5, $2, $3, $3)
		 RETURNING id, tracking_number, recipient_name, address, weight_kg, status, status_occurred_at, created_at`,
		userID, status, createdAt,
	).Scan(&s.ID, &s.TrackingNumber, &s.RecipientName, &s.Address, &s.WeightKg, &s.Status, &s.StatusOccurredAt, &s.CreatedAt))
	return s
}

func seedEvent(t *testing.T, db *pgxpool.Pool, shipmentID, eventID, status, location string, occurredAt, receivedAt time.Time) {
	t.Helper()
	_, err := db.Exec(context.Background(),
		`INSERT INTO events (shipment_id, event_id, status, location, occurred_at, received_at)
		 VALUES ($1, $2, $3, $4, $5, $6)`,
		shipmentID, eventID, status, location, occurredAt, receivedAt)
	require.NoError(t, err)
}

func trackingNumbers(shipments []*Shipment) []string {
	out := make([]string, len(shipments))
	for i, s := range shipments {
		out[i] = s.TrackingNumber
	}
	return out
}

func TestShipmentRepository_Get_Integration(t *testing.T) {
	db := newTestDB(t)
	repo := ShipmentRepository{DB: db}
	ctx := context.Background()
	shopA := seededUserID(t, db, "shop-a")
	shopB := seededUserID(t, db, "shop-b")
	mine := seedShipment(t, db, shopA, StatusInTransit, baseTime)

	t.Run("returns the owner's shipment with every field", func(t *testing.T) {
		got, err := repo.Get(ctx, shopA, mine.ID)

		require.NoError(t, err)
		assert.Equal(t, *mine, got.Shipment)
	})

	t.Run("a shipment without events has an empty, non-nil history", func(t *testing.T) {
		got, err := repo.Get(ctx, shopA, mine.ID)

		require.NoError(t, err)
		assert.NotNil(t, got.Events)
		assert.Empty(t, got.Events)
	})

	// The separation rule at the SQL level: shop B asking for shop A's id gets "not found".
	t.Run("another shop's shipment is not found", func(t *testing.T) {
		_, err := repo.Get(ctx, shopB, mine.ID)

		assert.ErrorIs(t, err, ErrRecordNotFound)
	})

	t.Run("an unknown id is not found", func(t *testing.T) {
		_, err := repo.Get(ctx, shopA, "00000000-0000-0000-0000-00000000dead")

		assert.ErrorIs(t, err, ErrRecordNotFound)
	})

	// Events are stored in arrival order but must read in the order they happened.
	t.Run("history is ordered by when events happened, not when they arrived", func(t *testing.T) {
		s := seedShipment(t, db, shopA, StatusInTransit, baseTime)
		seedEvent(t, db, s.ID, "evt_transit", StatusInTransit, "Tirana Hub", baseTime.Add(3*time.Hour), baseTime.Add(3*time.Hour))
		seedEvent(t, db, s.ID, "evt_exception", StatusException, "Durrës port", baseTime.Add(2*time.Hour), baseTime.Add(4*time.Hour))
		seedEvent(t, db, s.ID, "evt_pickup", StatusPickedUp, "Tiranë", baseTime.Add(1*time.Hour), baseTime.Add(5*time.Hour))

		got, err := repo.Get(ctx, shopA, s.ID)

		require.NoError(t, err)
		require.Len(t, got.Events, 3)
		assert.Equal(t, "evt_pickup", got.Events[0].EventID)
		assert.Equal(t, "evt_exception", got.Events[1].EventID)
		assert.Equal(t, "evt_transit", got.Events[2].EventID)

		first := got.Events[0]
		assert.NotEmpty(t, first.ID)
		assert.Equal(t, StatusPickedUp, first.Status)
		assert.Equal(t, "Tiranë", first.Location)
		assert.True(t, first.OccurredAt.Equal(baseTime.Add(1*time.Hour)))
		assert.True(t, first.ReceivedAt.Equal(baseTime.Add(5*time.Hour)))
	})

	t.Run("history contains only this shipment's events", func(t *testing.T) {
		a := seedShipment(t, db, shopA, StatusPickedUp, baseTime)
		b := seedShipment(t, db, shopA, StatusPickedUp, baseTime)
		seedEvent(t, db, a.ID, "evt_a", StatusPickedUp, "A", baseTime, baseTime)
		seedEvent(t, db, b.ID, "evt_b", StatusPickedUp, "B", baseTime, baseTime)

		got, err := repo.Get(ctx, shopA, a.ID)

		require.NoError(t, err)
		require.Len(t, got.Events, 1)
		assert.Equal(t, "evt_a", got.Events[0].EventID)
	})
}

func TestShipmentRepository_List_Integration(t *testing.T) {
	db := newTestDB(t)
	repo := ShipmentRepository{DB: db}
	ctx := context.Background()
	shopA := seededUserID(t, db, "shop-a")
	shopB := seededUserID(t, db, "shop-b")

	// Shop A: five shipments, oldest first, so a[4] is the newest.
	statuses := []string{StatusDelivered, StatusInTransit, StatusException, StatusInTransit, StatusCreated}
	a := make([]*Shipment, len(statuses))
	for i, status := range statuses {
		a[i] = seedShipment(t, db, shopA, status, baseTime.Add(time.Duration(i)*time.Hour))
	}
	theirs := seedShipment(t, db, shopB, StatusInTransit, baseTime.Add(10*time.Hour))

	all := ShipmentFilters{Page: 1, PageSize: 20}

	t.Run("returns only the caller's shipments, newest first", func(t *testing.T) {
		got, total, err := repo.List(ctx, shopA, all)

		require.NoError(t, err)
		assert.Equal(t, 5, total)
		assert.Equal(t, trackingNumbers([]*Shipment{a[4], a[3], a[2], a[1], a[0]}), trackingNumbers(got))
		assert.Equal(t, *a[4], *got[0], "list rows must carry every shipment field")
	})

	t.Run("the other shop sees only its own", func(t *testing.T) {
		got, total, err := repo.List(ctx, shopB, all)

		require.NoError(t, err)
		assert.Equal(t, 1, total)
		assert.Equal(t, []string{theirs.TrackingNumber}, trackingNumbers(got))
	})

	t.Run("filters by status", func(t *testing.T) {
		got, total, err := repo.List(ctx, shopA, ShipmentFilters{Statuses: []string{StatusInTransit}, Page: 1, PageSize: 20})

		require.NoError(t, err)
		assert.Equal(t, 2, total)
		assert.Equal(t, trackingNumbers([]*Shipment{a[3], a[1]}), trackingNumbers(got))
	})

	t.Run("filters by several statuses at once", func(t *testing.T) {
		got, total, err := repo.List(ctx, shopA, ShipmentFilters{Statuses: []string{StatusException, StatusCreated}, Page: 1, PageSize: 20})

		require.NoError(t, err)
		assert.Equal(t, 2, total)
		assert.Equal(t, trackingNumbers([]*Shipment{a[4], a[2]}), trackingNumbers(got))
	})

	t.Run("an empty status list means any status", func(t *testing.T) {
		_, total, err := repo.List(ctx, shopA, ShipmentFilters{Statuses: []string{}, Page: 1, PageSize: 20})

		require.NoError(t, err)
		assert.Equal(t, 5, total)
	})

	t.Run("a status with no shipments gives an empty, non-nil list", func(t *testing.T) {
		got, total, err := repo.List(ctx, shopA, ShipmentFilters{Statuses: []string{StatusOutForDelivery}, Page: 1, PageSize: 20})

		require.NoError(t, err)
		assert.Equal(t, 0, total)
		assert.NotNil(t, got)
		assert.Empty(t, got)
	})

	t.Run("searches by exact tracking number", func(t *testing.T) {
		got, total, err := repo.List(ctx, shopA, ShipmentFilters{Search: a[2].TrackingNumber, Page: 1, PageSize: 20})

		require.NoError(t, err)
		assert.Equal(t, 1, total)
		assert.Equal(t, []string{a[2].TrackingNumber}, trackingNumbers(got))
	})

	t.Run("searches by part of the tracking number, ignoring case", func(t *testing.T) {
		partial := a[2].TrackingNumber[3:] // the digits, without "PT-"

		got, _, err := repo.List(ctx, shopA, ShipmentFilters{Search: partial, Page: 1, PageSize: 20})
		require.NoError(t, err)
		assert.Equal(t, []string{a[2].TrackingNumber}, trackingNumbers(got))

		got, total, err := repo.List(ctx, shopA, ShipmentFilters{Search: "pt-", Page: 1, PageSize: 20})
		require.NoError(t, err)
		assert.Equal(t, 5, total)
		assert.Len(t, got, 5)
	})

	// Searching must never reach across shops, even with the other shop's exact number.
	t.Run("search does not find another shop's tracking number", func(t *testing.T) {
		got, total, err := repo.List(ctx, shopA, ShipmentFilters{Search: theirs.TrackingNumber, Page: 1, PageSize: 20})

		require.NoError(t, err)
		assert.Equal(t, 0, total)
		assert.Empty(t, got)
	})

	t.Run("LIKE wildcards in the search are literal", func(t *testing.T) {
		for _, term := range []string{"%", "_", "PT-______", `\`} {
			got, total, err := repo.List(ctx, shopA, ShipmentFilters{Search: term, Page: 1, PageSize: 20})

			require.NoError(t, err, "search %q", term)
			assert.Equal(t, 0, total, "search %q must not match everything", term)
			assert.Empty(t, got)
		}
	})

	t.Run("status and search combine", func(t *testing.T) {
		got, total, err := repo.List(ctx, shopA, ShipmentFilters{Statuses: []string{StatusDelivered}, Search: a[2].TrackingNumber, Page: 1, PageSize: 20})
		require.NoError(t, err)
		assert.Equal(t, 0, total, "a[2] is EXCEPTION, not DELIVERED")
		assert.Empty(t, got)

		got, total, err = repo.List(ctx, shopA, ShipmentFilters{Statuses: []string{StatusException}, Search: a[2].TrackingNumber, Page: 1, PageSize: 20})
		require.NoError(t, err)
		assert.Equal(t, 1, total)
		assert.Len(t, got, 1)
	})

	t.Run("pages through the list without gaps or repeats", func(t *testing.T) {
		var seen []string
		for page := 1; page <= 3; page++ {
			got, total, err := repo.List(ctx, shopA, ShipmentFilters{Page: page, PageSize: 2})
			require.NoError(t, err)
			assert.Equal(t, 5, total, "the total is the full count on every page")
			seen = append(seen, trackingNumbers(got)...)
		}

		assert.Equal(t, trackingNumbers([]*Shipment{a[4], a[3], a[2], a[1], a[0]}), seen)
	})

	t.Run("a page past the end is empty but still reports the real total", func(t *testing.T) {
		got, total, err := repo.List(ctx, shopA, ShipmentFilters{Page: 9, PageSize: 2})

		require.NoError(t, err)
		assert.Equal(t, 5, total)
		assert.Empty(t, got)
	})

	t.Run("the total counts the filtered set, not everything", func(t *testing.T) {
		_, total, err := repo.List(ctx, shopA, ShipmentFilters{Statuses: []string{StatusInTransit}, Page: 1, PageSize: 1})

		require.NoError(t, err)
		assert.Equal(t, 2, total)
	})
}

// Shipments created in the same instant must not swap places between requests, or paging skips rows.
func TestShipmentRepository_List_StableOrderForEqualTimestamps_Integration(t *testing.T) {
	db := newTestDB(t)
	repo := ShipmentRepository{DB: db}
	ctx := context.Background()
	shopA := seededUserID(t, db, "shop-a")
	for i := 0; i < 6; i++ {
		seedShipment(t, db, shopA, StatusCreated, baseTime)
	}

	first, _, err := repo.List(ctx, shopA, ShipmentFilters{Page: 1, PageSize: 20})
	require.NoError(t, err)

	var paged []string
	for page := 1; page <= 3; page++ {
		got, _, err := repo.List(ctx, shopA, ShipmentFilters{Page: page, PageSize: 2})
		require.NoError(t, err, fmt.Sprintf("page %d", page))
		paged = append(paged, trackingNumbers(got)...)
	}

	assert.Equal(t, trackingNumbers(first), paged)
	assert.Len(t, paged, 6)
}
