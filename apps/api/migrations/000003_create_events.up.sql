CREATE TABLE events (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    shipment_id uuid NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
    -- The carrier's eventId; UNIQUE makes a redelivered event a no-op even under concurrency.
    event_id    text NOT NULL UNIQUE,
    status      text NOT NULL
                CHECK (status IN ('CREATED','PICKED_UP','IN_TRANSIT','OUT_FOR_DELIVERY','DELIVERED','EXCEPTION')),
    location    text NOT NULL DEFAULT '',
    occurred_at timestamptz NOT NULL,
    received_at timestamptz NOT NULL DEFAULT now()
);

-- Serves a shipment's history, oldest first.
CREATE INDEX idx_events_shipment_occurred ON events (shipment_id, occurred_at);
