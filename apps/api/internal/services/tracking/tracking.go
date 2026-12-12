// Package tracking holds the status rule on its own, free of HTTP and database, so every case is a plain table test.
package tracking

import "time"

// Repeated here, not imported, because the repositories package calls this one.
const (
	created   = "CREATED"
	delivered = "DELIVERED"
)

type State struct {
	Status     string
	OccurredAt time.Time
}

// Applies must give the same final status whatever order events arrive in, because carriers deliver them late and shuffled.
func Applies(current State, eventStatus string, occurredAt time.Time) bool {
	// Delivered is final.
	if current.Status == delivered {
		return false
	}
	// A delivery applies even when a later-timed event arrived first; otherwise the result would depend on arrival order.
	if eventStatus == delivered {
		return true
	}
	// CREATED is timed by our clock and the event by the carrier's: clock skew must not hide the first scan.
	if current.Status == created {
		return true
	}
	// After, not Equal: on a tie the first to arrive stays, so a resend cannot flip the status.
	return occurredAt.After(current.OccurredAt)
}
