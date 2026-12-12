package repositories

import (
	"context"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestUserRepository_GetForAPIKey_Integration(t *testing.T) {
	users := UserRepository{DB: newTestDB(t)}
	ctx := context.Background()

	t.Run("seeded keys resolve to their shops", func(t *testing.T) {
		a, err := users.GetForAPIKey(ctx, "key_shop_a_dev")
		require.NoError(t, err)
		assert.Equal(t, "shop-a", a.Name)
		assert.NotEmpty(t, a.ID)
		assert.False(t, a.CreatedAt.IsZero())

		b, err := users.GetForAPIKey(ctx, "key_shop_b_dev")
		require.NoError(t, err)
		assert.Equal(t, "shop-b", b.Name)
		assert.NotEqual(t, a.ID, b.ID)
	})

	t.Run("unknown key returns ErrRecordNotFound", func(t *testing.T) {
		_, err := users.GetForAPIKey(ctx, "not-a-real-key")
		assert.ErrorIs(t, err, ErrRecordNotFound)
	})

	// Only the SHA-256 hash is stored, so presenting the stored hash itself must not
	// authenticate: a leaked users table does not hand out working keys.
	t.Run("the stored hash is not accepted as a key", func(t *testing.T) {
		var hash string
		require.NoError(t, users.DB.QueryRow(ctx,
			`SELECT api_key_hash FROM users WHERE name = 'shop-a'`).Scan(&hash))
		assert.NotEqual(t, "key_shop_a_dev", hash)

		_, err := users.GetForAPIKey(ctx, hash)
		assert.ErrorIs(t, err, ErrRecordNotFound)
	})

	t.Run("a cancelled context is reported as an error, not as not-found", func(t *testing.T) {
		cancelled, cancel := context.WithCancel(ctx)
		cancel()

		_, err := users.GetForAPIKey(cancelled, "key_shop_a_dev")
		require.Error(t, err)
		assert.NotErrorIs(t, err, ErrRecordNotFound)
	})
}
