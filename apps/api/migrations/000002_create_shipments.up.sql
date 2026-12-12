-- A sequence makes tracking numbers unique without a retry loop in the application.
CREATE SEQUENCE shipment_tracking_seq START 100000;

CREATE TABLE shipments (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id            uuid NOT NULL REFERENCES users(id),
    tracking_number    text NOT NULL UNIQUE
                       DEFAULT ('PT-' || lpad(nextval('shipment_tracking_seq')::text, 6, '0')),
    recipient_name     text NOT NULL,
    address            text NOT NULL,
    weight_kg          numeric(7,3) NOT NULL CHECK (weight_kg > 0),
    status             text NOT NULL DEFAULT 'CREATED'
                       CHECK (status IN ('CREATED','PICKED_UP','IN_TRANSIT','OUT_FOR_DELIVERY','DELIVERED','EXCEPTION')),
    -- When the status happened, not when we learned of it: stops a late, older event moving it back.
    status_occurred_at timestamptz NOT NULL DEFAULT now(),
    created_at         timestamptz NOT NULL DEFAULT now()
);

-- Serves "my shipments, newest first".
CREATE INDEX idx_shipments_user_created ON shipments (user_id, created_at DESC);
