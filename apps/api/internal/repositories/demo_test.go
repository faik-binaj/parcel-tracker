package repositories

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// No database needed: the demo data itself must be consistent before it is ever inserted.
func TestDemoData_IsConsistent(t *testing.T) {
	require.Len(t, demoJourneys, len(ValidStatuses), "one journey per status")

	final := make([]string, 0, len(demoJourneys))
	for _, j := range demoJourneys {
		status, last := StatusCreated, time.Duration(0)
		for _, e := range j.events {
			assert.Contains(t, CarrierStatuses, e.status)
			assert.Greater(t, e.after, last, "events must be in order")
			status, last = e.status, e.after
		}
		assert.Greater(t, j.age, last, "the last event must not lie in the future")
		final = append(final, status)
	}
	assert.ElementsMatch(t, ValidStatuses, final, "every status appears exactly once")
	assert.Equal(t, StatusDelivered, final[0], "the oldest shipment is the delivered one")
	assert.Equal(t, StatusCreated, final[len(final)-1], "the newest shipment is the one just created")

	for _, recipients := range demoRecipients {
		assert.Len(t, recipients, len(demoJourneys), "one recipient per journey")
	}
}

func TestSeedDemoShipments_Integration(t *testing.T) {
	db := newTestDB(t)
	ctx := context.Background()
	now := time.Now()
	repo := ShipmentRepository{DB: db}

	seeded, err := SeedDemoShipments(ctx, db, now)
	require.NoError(t, err)
	assert.Equal(t, 12, seeded, "six shipments for each of the two shops")

	for _, shop := range []string{"shop-a", "shop-b"} {
		t.Run(shop, func(t *testing.T) {
			userID := seededUserID(t, db, shop)

			list, total, err := repo.List(ctx, userID, ShipmentFilters{Page: 1, PageSize: 20})
			require.NoError(t, err)
			require.Equal(t, 6, total)

			statuses := make([]string, 0, len(list))
			for _, s := range list {
				statuses = append(statuses, s.Status)
			}
			assert.ElementsMatch(t, ValidStatuses, statuses, "every status appears once")
			assert.Equal(t, StatusCreated, list[0].Status, "the list opens with the shipment just created")
			assert.Equal(t, StatusDelivered, list[len(list)-1].Status, "and ends with the delivered one")

			for _, s := range list {
				detail, err := repo.Get(ctx, userID, s.ID)
				require.NoError(t, err)
				require.NotEmpty(t, detail.Events)
				assert.Equal(t, StatusCreated, detail.Events[0].Status, "the history starts with the creation")
				last := detail.Events[len(detail.Events)-1]
				assert.Equal(t, s.Status, last.Status, "the status is the last event's")
				assert.WithinDuration(t, last.OccurredAt, s.StatusOccurredAt, time.Millisecond)
				assert.False(t, last.OccurredAt.After(now), "nothing lies in the future")
			}
		})
	}

	t.Run("a second start adds nothing", func(t *testing.T) {
		seeded, err := SeedDemoShipments(ctx, db, now)

		require.NoError(t, err)
		assert.Zero(t, seeded)
		var count int
		require.NoError(t, db.QueryRow(ctx, `SELECT count(*) FROM shipments`).Scan(&count))
		assert.Equal(t, 12, count)
	})

	// The webhook must treat seeded shipments like any other: a later carrier event moves the status on.
	t.Run("seeded shipments accept carrier events", func(t *testing.T) {
		userID := seededUserID(t, db, "shop-a")
		list, _, err := repo.List(ctx, userID, ShipmentFilters{Page: 1, PageSize: 1})
		require.NoError(t, err)

		result, err := EventRepository{DB: db}.Record(ctx, CarrierEvent{
			EventID: "after-seed-1", TrackingNumber: list[0].TrackingNumber,
			Status: StatusPickedUp, Location: "Tiranë warehouse", OccurredAt: now,
		})

		require.NoError(t, err)
		assert.Equal(t, EventApplied, result)
	})
}

// Real data must never be mixed with demo data: one existing shipment switches the seed off.
func TestSeedDemoShipments_SkipsANonEmptyDatabase_Integration(t *testing.T) {
	db := newTestDB(t)
	ctx := context.Background()
	s := &Shipment{RecipientName: "Real Customer", Address: "Somewhere 1", WeightKg: 1}
	require.NoError(t, ShipmentRepository{DB: db}.Insert(ctx, seededUserID(t, db, "shop-a"), s))

	seeded, err := SeedDemoShipments(ctx, db, time.Now())

	require.NoError(t, err)
	assert.Zero(t, seeded)
	var count int
	require.NoError(t, db.QueryRow(ctx, `SELECT count(*) FROM shipments`).Scan(&count))
	assert.Equal(t, 1, count)
}
