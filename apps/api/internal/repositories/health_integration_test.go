package repositories

import (
	"context"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestHealthRepository_Ping_Integration(t *testing.T) {
	db := newTestDB(t)
	health := HealthRepository{DB: db}

	t.Run("a reachable database answers", func(t *testing.T) {
		require.NoError(t, health.Ping(context.Background()))
	})

	t.Run("a cancelled request is an error, not a false healthy", func(t *testing.T) {
		ctx, cancel := context.WithCancel(context.Background())
		cancel()

		assert.Error(t, health.Ping(ctx))
	})
}
