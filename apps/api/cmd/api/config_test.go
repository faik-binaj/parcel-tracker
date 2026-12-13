package main

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestLoadConfig_ReadsEnvironment(t *testing.T) {
	t.Setenv("PORT", "9090")
	t.Setenv("ENV", "production")
	t.Setenv("DATABASE_URL", "postgres://user:pass@db:5432/parcels")
	t.Setenv("WEBHOOK_SECRET", "s3cret")
	t.Setenv("SEED_DEMO_DATA", "true")

	cfg := loadConfig()

	assert.Equal(t, 9090, cfg.port)
	assert.Equal(t, "production", cfg.env)
	assert.Equal(t, "postgres://user:pass@db:5432/parcels", cfg.db.dsn)
	assert.Equal(t, "s3cret", cfg.webhook.secret)
	assert.True(t, cfg.seedDemo)
}

func TestEnvBool(t *testing.T) {
	const key = "PARCEL_TRACKER_TEST_BOOL"

	// Off by default: invented shipments must be asked for, never assumed.
	t.Run("unset falls back", func(t *testing.T) {
		assert.False(t, envBool(key, false))
	})
	t.Run("true and 1 switch it on", func(t *testing.T) {
		t.Setenv(key, "true")
		assert.True(t, envBool(key, false))
		t.Setenv(key, "1")
		assert.True(t, envBool(key, false))
	})
	t.Run("an unreadable value falls back", func(t *testing.T) {
		t.Setenv(key, "yes please")
		assert.False(t, envBool(key, false))
	})
}

func TestEnvInt(t *testing.T) {
	const key = "PARCEL_TRACKER_TEST_INT"

	t.Run("unset falls back", func(t *testing.T) {
		assert.Equal(t, 8080, envInt(key, 8080))
	})
	t.Run("valid value is used", func(t *testing.T) {
		t.Setenv(key, "3000")
		assert.Equal(t, 3000, envInt(key, 8080))
	})
	t.Run("non-numeric value falls back", func(t *testing.T) {
		t.Setenv(key, "eighty")
		assert.Equal(t, 8080, envInt(key, 8080))
	})
}

func TestEnvStr(t *testing.T) {
	const key = "PARCEL_TRACKER_TEST_STR"

	t.Run("unset falls back", func(t *testing.T) {
		assert.Equal(t, "development", envStr(key, "development"))
	})
	// LookupEnv distinguishes "set to empty" from "unset": an explicit empty value wins.
	t.Run("explicit empty value is kept", func(t *testing.T) {
		t.Setenv(key, "")
		assert.Equal(t, "", envStr(key, "development"))
	})
}

func TestConfigValidate(t *testing.T) {
	t.Run("a database URL is required", func(t *testing.T) {
		var cfg config
		cfg.webhook.secret = "s3cret"

		err := cfg.validate()

		assert.ErrorContains(t, err, "DATABASE_URL")
	})

	t.Run("a webhook secret is required", func(t *testing.T) {
		var cfg config
		cfg.db.dsn = "postgres://user:pass@db:5432/parcels"

		err := cfg.validate()

		assert.ErrorContains(t, err, "WEBHOOK_SECRET")
	})

	t.Run("passes with both", func(t *testing.T) {
		var cfg config
		cfg.db.dsn = "postgres://user:pass@db:5432/parcels"
		cfg.webhook.secret = "s3cret"

		assert.NoError(t, cfg.validate())
	})
}
