package repositories

import (
	"context"
	"fmt"
	"math/rand"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// The seeded shipment is created at t0, so "hours after creation" keeps the timelines readable.
var t0 = time.Date(2026, 12, 9, 8, 0, 0, 0, time.UTC)

func hours(n int) time.Time { return t0.Add(time.Duration(n) * time.Hour) }

func carrierEvent(s *Shipment, eventID, status string, occurredAt time.Time) CarrierEvent {
	return CarrierEvent{EventID: eventID, TrackingNumber: s.TrackingNumber, Status: status, Location: "Tirana Hub", OccurredAt: occurredAt}
}

// stored reads through the shop-facing query, so tests assert on what a shop would actually see.
func stored(t *testing.T, db *pgxpool.Pool, userID string, s *Shipment) *ShipmentDetail {
	t.Helper()
	detail, err := ShipmentRepository{DB: db}.Get(context.Background(), userID, s.ID)
	require.NoError(t, err)
	return detail
}

func TestEventRepository_Record_Integration(t *testing.T) {
	db := newTestDB(t)
	repo := EventRepository{DB: db}
	shopA := seededUserID(t, db, "shop-a")
	ctx := context.Background()

	t.Run("an event is stored and becomes the status", func(t *testing.T) {
		s := seedShipment(t, db, shopA, StatusCreated, t0)

		result, err := repo.Record(ctx, carrierEvent(s, "evt-first-1", StatusPickedUp, hours(1)))

		require.NoError(t, err)
		assert.Equal(t, EventApplied, result)
		got := stored(t, db, shopA, s)
		assert.Equal(t, StatusPickedUp, got.Status)
		assert.True(t, got.StatusOccurredAt.Equal(hours(1)))
		require.Len(t, got.Events, 1)
		assert.Equal(t, "evt-first-1", got.Events[0].EventID)
		assert.Equal(t, "Tirana Hub", got.Events[0].Location)
	})

	t.Run("unknown tracking number stores nothing", func(t *testing.T) {
		var before int
		require.NoError(t, db.QueryRow(ctx, "SELECT count(*) FROM events").Scan(&before))

		_, err := repo.Record(ctx, CarrierEvent{EventID: "evt-nobody-1", TrackingNumber: "PT-000000", Status: StatusInTransit, OccurredAt: hours(1)})

		assert.ErrorIs(t, err, ErrRecordNotFound)
		var after int
		require.NoError(t, db.QueryRow(ctx, "SELECT count(*) FROM events").Scan(&after))
		assert.Equal(t, before, after)
	})

	t.Run("a duplicate changes nothing", func(t *testing.T) {
		s := seedShipment(t, db, shopA, StatusCreated, t0)
		_, err := repo.Record(ctx, carrierEvent(s, "evt-dup-1", StatusPickedUp, hours(1)))
		require.NoError(t, err)
		_, err = repo.Record(ctx, carrierEvent(s, "evt-dup-2", StatusInTransit, hours(2)))
		require.NoError(t, err)
		before := stored(t, db, shopA, s)

		// The first event again, after a newer one: it must not move the status back either.
		result, err := repo.Record(ctx, carrierEvent(s, "evt-dup-1", StatusPickedUp, hours(1)))

		require.NoError(t, err)
		assert.Equal(t, EventDuplicate, result)
		assert.Equal(t, before, stored(t, db, shopA, s))
	})

	t.Run("a reused event id with different content is still a duplicate", func(t *testing.T) {
		s := seedShipment(t, db, shopA, StatusCreated, t0)
		_, err := repo.Record(ctx, carrierEvent(s, "evt-reuse-1", StatusPickedUp, hours(1)))
		require.NoError(t, err)

		// The id is the identity: the first copy stands, whatever a later one claims.
		result, err := repo.Record(ctx, carrierEvent(s, "evt-reuse-1", StatusDelivered, hours(9)))

		require.NoError(t, err)
		assert.Equal(t, EventDuplicate, result)
		got := stored(t, db, shopA, s)
		assert.Equal(t, StatusPickedUp, got.Status)
		assert.Len(t, got.Events, 1)
	})

	t.Run("an older event that arrives late is history only", func(t *testing.T) {
		s := seedShipment(t, db, shopA, StatusCreated, t0)
		_, err := repo.Record(ctx, carrierEvent(s, "evt-late-2", StatusInTransit, hours(5)))
		require.NoError(t, err)

		result, err := repo.Record(ctx, carrierEvent(s, "evt-late-1", StatusPickedUp, hours(1)))

		require.NoError(t, err)
		assert.Equal(t, EventRecorded, result)
		got := stored(t, db, shopA, s)
		assert.Equal(t, StatusInTransit, got.Status)
		assert.True(t, got.StatusOccurredAt.Equal(hours(5)))
		// The history is by when things happened, so the late event sits first.
		require.Len(t, got.Events, 2)
		assert.Equal(t, []string{"evt-late-1", "evt-late-2"}, []string{got.Events[0].EventID, got.Events[1].EventID})
	})

	t.Run("delivered is final", func(t *testing.T) {
		s := seedShipment(t, db, shopA, StatusCreated, t0)
		_, err := repo.Record(ctx, carrierEvent(s, "evt-final-1", StatusDelivered, hours(6)))
		require.NoError(t, err)

		for i, status := range []string{StatusInTransit, StatusException, StatusDelivered} {
			result, err := repo.Record(ctx, carrierEvent(s, fmt.Sprintf("evt-final-after-%d", i), status, hours(7+i)))

			require.NoError(t, err)
			assert.Equal(t, EventRecorded, result, status)
		}
		got := stored(t, db, shopA, s)
		assert.Equal(t, StatusDelivered, got.Status)
		assert.True(t, got.StatusOccurredAt.Equal(hours(6)))
		assert.Len(t, got.Events, 4, "later events are kept in the history")
	})

	t.Run("a delivery that arrives late still applies", func(t *testing.T) {
		s := seedShipment(t, db, shopA, StatusCreated, t0)
		_, err := repo.Record(ctx, carrierEvent(s, "evt-latedel-2", StatusInTransit, hours(8)))
		require.NoError(t, err)

		result, err := repo.Record(ctx, carrierEvent(s, "evt-latedel-1", StatusDelivered, hours(7)))

		require.NoError(t, err)
		assert.Equal(t, EventApplied, result)
		assert.Equal(t, StatusDelivered, stored(t, db, shopA, s).Status)
	})

	t.Run("an exception can be followed by a later event", func(t *testing.T) {
		s := seedShipment(t, db, shopA, StatusCreated, t0)
		_, err := repo.Record(ctx, carrierEvent(s, "evt-exc-1", StatusException, hours(2)))
		require.NoError(t, err)
		require.Equal(t, StatusException, stored(t, db, shopA, s).Status)

		result, err := repo.Record(ctx, carrierEvent(s, "evt-exc-2", StatusInTransit, hours(3)))

		require.NoError(t, err)
		assert.Equal(t, EventApplied, result)
		assert.Equal(t, StatusInTransit, stored(t, db, shopA, s).Status)
	})

	t.Run("an event only touches its own shipment", func(t *testing.T) {
		target := seedShipment(t, db, shopA, StatusCreated, t0)
		other := seedShipment(t, db, seededUserID(t, db, "shop-b"), StatusCreated, t0)

		_, err := repo.Record(ctx, carrierEvent(target, "evt-own-1", StatusDelivered, hours(1)))

		require.NoError(t, err)
		var status string
		require.NoError(t, db.QueryRow(ctx, "SELECT status FROM shipments WHERE id = $1", other.ID).Scan(&status))
		assert.Equal(t, StatusCreated, status)
	})
}

// The carrier may retry while the first copy is still being handled, so the copies really do overlap.
func TestEventRepository_Record_ConcurrentDuplicates_Integration(t *testing.T) {
	db := newTestDB(t)
	repo := EventRepository{DB: db}
	shopA := seededUserID(t, db, "shop-a")
	s := seedShipment(t, db, shopA, StatusCreated, t0)

	const copies = 20
	results := make([]RecordResult, copies)
	errs := make([]error, copies)
	start := make(chan struct{})
	var wg sync.WaitGroup
	for i := 0; i < copies; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			// All goroutines wait here and are released together, to make them collide.
			<-start
			results[i], errs[i] = repo.Record(context.Background(), carrierEvent(s, "evt-same", StatusInTransit, hours(3)))
		}(i)
	}
	close(start)
	wg.Wait()

	counts := map[RecordResult]int{}
	for i := range results {
		require.NoError(t, errs[i])
		counts[results[i]]++
	}
	assert.Equal(t, 1, counts[EventApplied], "exactly one copy is stored")
	assert.Equal(t, copies-1, counts[EventDuplicate], "every other copy is a harmless duplicate")
	got := stored(t, db, shopA, s)
	assert.Len(t, got.Events, 1)
	assert.Equal(t, StatusInTransit, got.Status)
}

// Different events for one shipment arriving at once, in a random order: no update may be lost.
func TestEventRepository_Record_ConcurrentOutOfOrder_Integration(t *testing.T) {
	db := newTestDB(t)
	repo := EventRepository{DB: db}
	shopA := seededUserID(t, db, "shop-a")

	journey := []string{StatusPickedUp, StatusInTransit, StatusException, StatusInTransit, StatusOutForDelivery, StatusDelivered}
	rng := rand.New(rand.NewSource(7))

	for round := 0; round < 10; round++ {
		s := seedShipment(t, db, shopA, StatusCreated, t0)
		order := rng.Perm(len(journey))

		var wg sync.WaitGroup
		errs := make([]error, len(journey))
		for _, i := range order {
			wg.Add(1)
			go func(i int) {
				defer wg.Done()
				_, errs[i] = repo.Record(context.Background(),
					carrierEvent(s, fmt.Sprintf("evt-r%d-%d", round, i), journey[i], hours(i+1)))
			}(i)
		}
		wg.Wait()

		for _, err := range errs {
			require.NoError(t, err)
		}
		got := stored(t, db, shopA, s)
		assert.Equal(t, StatusDelivered, got.Status, "round %d, arrival order %v", round, order)
		assert.True(t, got.StatusOccurredAt.Equal(hours(len(journey))))
		require.Len(t, got.Events, len(journey))
		for i, e := range got.Events {
			assert.Equal(t, journey[i], e.Status, "history is in the order things happened")
		}
	}
}

// A journey that has not ended: whatever order it arrives in, the status is the latest event's.
func TestEventRepository_Record_ShuffledArrival_EndsInTheLatestStatus_Integration(t *testing.T) {
	db := newTestDB(t)
	repo := EventRepository{DB: db}
	shopA := seededUserID(t, db, "shop-a")
	ctx := context.Background()

	journey := []string{StatusPickedUp, StatusInTransit, StatusException, StatusInTransit, StatusOutForDelivery}
	rng := rand.New(rand.NewSource(3))

	for round := 0; round < 10; round++ {
		s := seedShipment(t, db, shopA, StatusCreated, t0)
		order := rng.Perm(len(journey))

		for _, i := range order {
			_, err := repo.Record(ctx, carrierEvent(s, fmt.Sprintf("evt-s%d-%d", round, i), journey[i], hours(i+1)))
			require.NoError(t, err)
		}

		got := stored(t, db, shopA, s)
		assert.Equal(t, StatusOutForDelivery, got.Status, "round %d, arrival order %v", round, order)
		assert.True(t, got.StatusOccurredAt.Equal(hours(len(journey))))
	}
}

func TestShipmentRepository_Insert_WritesTheCreatedEvent_Integration(t *testing.T) {
	db := newTestDB(t)
	shopA := seededUserID(t, db, "shop-a")
	s := &Shipment{RecipientName: "Lena Hoffmann", Address: "Leopoldstraße 42", WeightKg: 2.4}

	require.NoError(t, ShipmentRepository{DB: db}.Insert(context.Background(), shopA, s))

	got := stored(t, db, shopA, s)
	require.Len(t, got.Events, 1)
	created := got.Events[0]
	assert.Equal(t, StatusCreated, created.Status)
	assert.Equal(t, CreatedEventIDPrefix+s.ID, created.EventID)
	assert.Empty(t, created.Location)
	assert.True(t, created.OccurredAt.Equal(s.CreatedAt), "the event is timed at the creation, not a moment later")

	_, err := EventRepository{DB: db}.Record(context.Background(), carrierEvent(s, "evt-after-created", StatusPickedUp, s.CreatedAt.Add(time.Hour)))
	require.NoError(t, err)
	got = stored(t, db, shopA, s)
	require.Len(t, got.Events, 2)
	assert.Equal(t, []string{StatusCreated, StatusPickedUp}, []string{got.Events[0].Status, got.Events[1].Status})
}

// Our clock stamps the creation, the carrier's stamps the event; a small difference must not hide the first scan.
func TestEventRepository_Record_FirstEventTimedBeforeCreation_StillApplies_Integration(t *testing.T) {
	db := newTestDB(t)
	shopA := seededUserID(t, db, "shop-a")
	s := seedShipment(t, db, shopA, StatusCreated, t0)

	result, err := EventRepository{DB: db}.Record(context.Background(), carrierEvent(s, "evt-skew-1", StatusPickedUp, t0.Add(-2*time.Second)))

	require.NoError(t, err)
	assert.Equal(t, EventApplied, result)
	assert.Equal(t, StatusPickedUp, stored(t, db, shopA, s).Status)
}

func TestShipmentRepository_Get_CreatedEventLeadsTheHistory_Integration(t *testing.T) {
	db := newTestDB(t)
	shopA := seededUserID(t, db, "shop-a")
	s := &Shipment{RecipientName: "Lena Hoffmann", Address: "Leopoldstraße 42", WeightKg: 2.4}
	require.NoError(t, ShipmentRepository{DB: db}.Insert(context.Background(), shopA, s))

	// Timed before the creation, as a carrier with a slow clock would send it.
	_, err := EventRepository{DB: db}.Record(context.Background(), carrierEvent(s, "evt-before-created", StatusPickedUp, s.CreatedAt.Add(-time.Minute)))
	require.NoError(t, err)

	got := stored(t, db, shopA, s)
	require.Len(t, got.Events, 2)
	assert.Equal(t, []string{StatusCreated, StatusPickedUp}, []string{got.Events[0].Status, got.Events[1].Status})
}
