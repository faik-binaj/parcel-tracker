package repositories

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

type demoEvent struct {
	status   string
	location string
	// after is measured from the shipment's creation, so a history is always in order.
	after time.Duration
}

const (
	demoWarehouse = "Tiranë warehouse"
	demoPort      = "Durrës port"
)

type demoJourney struct {
	// age is how long ago the shipment was created; it must exceed the last event's offset so nothing lies in the future.
	age    time.Duration
	events []demoEvent
}

// Oldest first: the delivered parcel gets the lowest tracking number and the list (newest first) opens with the one just created.
var demoJourneys = []demoJourney{
	{age: 5 * 24 * time.Hour, events: []demoEvent{
		{StatusPickedUp, demoWarehouse, 2 * time.Hour},
		{StatusInTransit, demoPort, 9 * time.Hour},
		{StatusOutForDelivery, "München depot", 50 * time.Hour},
		{StatusDelivered, "München", 54 * time.Hour},
	}},
	{age: 3 * 24 * time.Hour, events: []demoEvent{
		{StatusPickedUp, demoWarehouse, 3 * time.Hour},
		{StatusInTransit, demoPort, 10 * time.Hour},
		{StatusOutForDelivery, "Wien depot", 70 * time.Hour},
	}},
	{age: 2 * 24 * time.Hour, events: []demoEvent{
		{StatusPickedUp, demoWarehouse, 2 * time.Hour},
		{StatusInTransit, demoPort, 8 * time.Hour},
		{StatusException, "Bari hub", 30 * time.Hour},
	}},
	{age: 24 * time.Hour, events: []demoEvent{
		{StatusPickedUp, demoWarehouse, 2 * time.Hour},
		{StatusInTransit, demoPort, 9 * time.Hour},
	}},
	{age: 6 * time.Hour, events: []demoEvent{
		{StatusPickedUp, demoWarehouse, 2 * time.Hour},
	}},
	{age: 10 * time.Minute},
}

type demoRecipient struct {
	name     string
	address  string
	weightKg float64
}

// One row per journey above; each shop gets its own people so the two lists are visibly different.
var demoRecipients = [][]demoRecipient{
	{
		{"Lena Hoffmann", "Leopoldstraße 42\n80802 München\nGermany", 2.4},
		{"Jakob Gruber", "Mariahilfer Straße 18\n1060 Wien\nAustria", 0.85},
		{"Giulia Romano", "Via Sparano 12\n70121 Bari\nItaly", 12.5},
		{"Arben Hoxha", "Rruga e Kavajës 77\n1001 Tiranë\nAlbania", 5},
		{"Sophie Martin", "Rue de Rivoli 104\n75001 Paris\nFrance", 1.2},
		{"Emma de Vries", "Prinsengracht 263\n1016 GV Amsterdam\nNetherlands", 7.75},
	},
	{
		{"Noah Becker", "Schanzenstraße 9\n20357 Hamburg\nGermany", 3.1},
		{"Elira Dervishi", "Bulevardi Zogu I 5\n1016 Tiranë\nAlbania", 18},
		{"Marco Bianchi", "Corso Buenos Aires 31\n20124 Milano\nItaly", 0.4},
		{"Anna Kowalska", "ulica Floriańska 20\n31-021 Kraków\nPoland", 9.9},
		{"Lucas Dubois", "Rue Neuve 55\n1000 Bruxelles\nBelgium", 2},
		{"Sara Lindqvist", "Drottninggatan 71\n111 36 Stockholm\nSweden", 6.3},
	},
}

// SeedDemoShipments fills an empty database with one shipment per status for each shop, and does nothing once any shipment exists.
func SeedDemoShipments(ctx context.Context, db *pgxpool.Pool, now time.Time) (int, error) {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()

	tx, err := db.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Two API instances starting together must not both see "empty" and seed twice.
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext('parcel-tracker-demo-seed'))`); err != nil {
		return 0, fmt.Errorf("lock demo seed: %w", err)
	}
	var exists bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM shipments)`).Scan(&exists); err != nil {
		return 0, fmt.Errorf("check for shipments: %w", err)
	}
	if exists {
		return 0, nil
	}

	rows, err := tx.Query(ctx, `SELECT id FROM users ORDER BY name`)
	if err != nil {
		return 0, fmt.Errorf("list users: %w", err)
	}
	var userIDs []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return 0, err
		}
		userIDs = append(userIDs, id)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return 0, err
	}

	seeded := 0
	for i, userID := range userIDs {
		recipients := demoRecipients[i%len(demoRecipients)]
		for j, journey := range demoJourneys {
			createdAt := now.Add(-journey.age)
			// The current status is the last event's, exactly what the webhook would have left behind.
			status, statusAt := StatusCreated, createdAt
			if n := len(journey.events); n > 0 {
				status, statusAt = journey.events[n-1].status, createdAt.Add(journey.events[n-1].after)
			}

			var id, tracking string
			err := tx.QueryRow(ctx,
				`INSERT INTO shipments (user_id, recipient_name, address, weight_kg, status, status_occurred_at, created_at)
				 VALUES ($1, $2, $3, $4, $5, $6, $7)
				 RETURNING id, tracking_number`,
				userID, recipients[j].name, recipients[j].address, recipients[j].weightKg, status, statusAt, createdAt,
			).Scan(&id, &tracking)
			if err != nil {
				return 0, fmt.Errorf("insert demo shipment: %w", err)
			}

			if _, err := tx.Exec(ctx,
				`INSERT INTO events (shipment_id, event_id, status, occurred_at, received_at)
				 VALUES ($1, $2, $3, $4, $4)`,
				id, CreatedEventIDPrefix+id, StatusCreated, createdAt); err != nil {
				return 0, fmt.Errorf("insert demo created event: %w", err)
			}
			for n, e := range journey.events {
				at := createdAt.Add(e.after)
				if _, err := tx.Exec(ctx,
					`INSERT INTO events (shipment_id, event_id, status, location, occurred_at, received_at)
					 VALUES ($1, $2, $3, $4, $5, $5)`,
					id, fmt.Sprintf("demo-%s-%d", tracking, n+1), e.status, e.location, at); err != nil {
					return 0, fmt.Errorf("insert demo event: %w", err)
				}
			}
			seeded++
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return 0, fmt.Errorf("commit demo seed: %w", err)
	}
	return seeded, nil
}
