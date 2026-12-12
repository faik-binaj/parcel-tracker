package repositories

import "time"

// Event is one carrier update; ReceivedAt differs from OccurredAt because events can arrive late.
type Event struct {
	ID         string    `json:"id"`
	EventID    string    `json:"event_id"`
	Status     string    `json:"status"`
	Location   string    `json:"location"`
	OccurredAt time.Time `json:"occurred_at"`
	ReceivedAt time.Time `json:"received_at"`
}
