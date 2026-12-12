CREATE EXTENSION IF NOT EXISTS pgcrypto;  -- for gen_random_uuid() and digest() used in the seed

CREATE TABLE users (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name         text NOT NULL UNIQUE,
    api_key_hash text NOT NULL UNIQUE,     -- SHA-256 of the key; never store plaintext
    created_at   timestamptz NOT NULL DEFAULT now()
);

-- Seed the two shop users. Dev-only keys, documented in the README.
INSERT INTO users (name, api_key_hash) VALUES
    ('shop-a', encode(digest('key_shop_a_dev', 'sha256'), 'hex')),
    ('shop-b', encode(digest('key_shop_b_dev', 'sha256'), 'hex'));
