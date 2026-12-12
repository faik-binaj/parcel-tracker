package main

import (
	"fmt"
	"sort"
	"strings"
	"time"
)

// payload uses the carrier's field names (camelCase), which differ from the shop-facing API.
type payload struct {
	EventID        string `json:"eventId"`
	TrackingNumber string `json:"trackingNumber"`
	Status         string `json:"status"`
	Location       string `json:"location"`
	OccurredAt     string `json:"occurredAt"`
}

type signing int

const (
	signValid signing = iota
	signWrongSecret
	// signThenTamper signs the real body, then changes it: what an attacker replaying a captured call would do.
	signThenTamper
	signNone
)

// step carries the expected status so the simulator can tell a correct API from a broken one.
type step struct {
	note    string
	event   payload
	signing signing
	want    int
}

type scenario struct {
	summary string
	build   func(b builder) []step
}

// builder shares one id prefix and timeline across a run, so a resent event is byte-for-byte the same event.
type builder struct {
	tracking string
	runID    string
	// end is when the last event happened; earlier ones are spaced back from it so none lies in the future.
	end     time.Time
	spacing time.Duration
	total   int
}

// event is deterministic in n: that is what lets a scenario resend an event or send it out of order.
func (b builder) event(n int, status, location string) payload {
	return payload{
		EventID:        fmt.Sprintf("sim-%s-%d", b.runID, n),
		TrackingNumber: b.tracking,
		Status:         status,
		Location:       location,
		OccurredAt:     b.end.Add(-time.Duration(b.total-n) * b.spacing).UTC().Format(time.RFC3339Nano),
	}
}

func ok(note string, e payload) step {
	return step{note: note, event: e, signing: signValid, want: 200}
}

var scenarios = map[string]scenario{
	"happy-path": {
		summary: "picked up, in transit, out for delivery, delivered",
		build: func(b builder) []step {
			b.total = 4
			return []step{
				ok("", b.event(1, "PICKED_UP", "Tiranë warehouse")),
				ok("", b.event(2, "IN_TRANSIT", "Durrës port")),
				ok("", b.event(3, "OUT_FOR_DELIVERY", "München depot")),
				ok("", b.event(4, "DELIVERED", "München")),
			}
		},
	},
	"exception": {
		summary: "an exception on the way, then the journey continues (stops before delivery)",
		build: func(b builder) []step {
			b.total = 5
			return []step{
				ok("", b.event(1, "PICKED_UP", "Tiranë warehouse")),
				ok("", b.event(2, "IN_TRANSIT", "Durrës port")),
				ok("held at customs", b.event(3, "EXCEPTION", "Durrës port")),
				ok("released", b.event(4, "IN_TRANSIT", "Bari hub")),
				ok("", b.event(5, "OUT_FOR_DELIVERY", "München depot")),
			}
		},
	},
	"duplicates": {
		summary: "every event is sent twice, and the first once more at the end",
		build: func(b builder) []step {
			b.total = 2
			first := b.event(1, "PICKED_UP", "Tiranë warehouse")
			second := b.event(2, "IN_TRANSIT", "Durrës port")
			return []step{
				ok("", first),
				ok("same event again: must change nothing", first),
				ok("", second),
				ok("same event again: must change nothing", second),
				ok("the first event a third time: must not move the status back", first),
			}
		},
	},
	"out-of-order": {
		summary: "a newer event arrives before an older one",
		build: func(b builder) []step {
			b.total = 3
			return []step{
				ok("arrives first, but happened second", b.event(2, "IN_TRANSIT", "Durrës port")),
				ok("arrives late: history only, the status must stay IN_TRANSIT", b.event(1, "PICKED_UP", "Tiranë warehouse")),
				ok("", b.event(3, "OUT_FOR_DELIVERY", "München depot")),
			}
		},
	},
	"after-delivery": {
		summary: "delivered, then a stray later scan that must not change the status",
		build: func(b builder) []step {
			b.total = 3
			return []step{
				ok("", b.event(1, "OUT_FOR_DELIVERY", "München depot")),
				ok("", b.event(2, "DELIVERED", "München")),
				ok("after delivery: history only, the status must stay DELIVERED", b.event(3, "IN_TRANSIT", "München depot")),
			}
		},
	},
	"bad-signature": {
		summary: "unsigned, wrongly signed and tampered calls: all must be refused",
		build: func(b builder) []step {
			b.total = 1
			e := b.event(1, "DELIVERED", "München")
			return []step{
				{note: "no signature", event: e, signing: signNone, want: 401},
				{note: "signed with the wrong secret", event: e, signing: signWrongSecret, want: 401},
				{note: "body changed after signing", event: e, signing: signThenTamper, want: 401},
			}
		},
	},
	"unknown-tracking": {
		summary: "an event for a tracking number that does not exist",
		build: func(b builder) []step {
			b.total = 1
			b.tracking = "PT-DOES-NOT-EXIST"
			return []step{
				{note: "no such shipment", event: b.event(1, "IN_TRANSIT", "Durrës port"), signing: signValid, want: 404},
			}
		},
	},
}

func scenarioNames() []string {
	names := make([]string, 0, len(scenarios))
	for name := range scenarios {
		names = append(names, name)
	}
	sort.Strings(names)
	return names
}

func describeScenarios() string {
	var sb strings.Builder
	for _, name := range scenarioNames() {
		fmt.Fprintf(&sb, "  %-17s %s\n", name, scenarios[name].summary)
	}
	return sb.String()
}
