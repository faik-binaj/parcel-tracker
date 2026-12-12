package repositories

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// newTestDB connects to the real PostgreSQL named by TEST_DATABASE_URL and applies
// the migrations into a throwaway schema, so the test exercises the same SQL that
// ships and leaves the database as it found it. Without the variable the test is
// skipped, which keeps `go test ./...` hermetic by default.
func newTestDB(t *testing.T) *pgxpool.Pool {
	t.Helper()
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("TEST_DATABASE_URL not set; skipping test that needs a real PostgreSQL")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()

	schema := fmt.Sprintf("test_%d", time.Now().UnixNano())

	admin, err := pgxpool.New(ctx, dsn)
	require.NoError(t, err)
	_, err = admin.Exec(ctx, "CREATE SCHEMA "+schema)
	require.NoError(t, err)
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		defer cancel()
		_, err := admin.Exec(ctx, "DROP SCHEMA "+schema+" CASCADE")
		assert.NoError(t, err)
		admin.Close()
	})

	cfg, err := pgxpool.ParseConfig(dsn)
	require.NoError(t, err)
	// public stays on the path so an already-installed pgcrypto is still found.
	cfg.ConnConfig.RuntimeParams["search_path"] = schema + ",public"
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	require.NoError(t, err)
	t.Cleanup(pool.Close)

	migrations, err := filepath.Glob(filepath.Join("..", "..", "migrations", "*.up.sql"))
	require.NoError(t, err)
	require.NotEmpty(t, migrations, "no migrations found")
	for _, path := range migrations {
		sql, err := os.ReadFile(path)
		require.NoError(t, err)
		_, err = pool.Exec(ctx, string(sql))
		require.NoError(t, err, "applying %s", filepath.Base(path))
	}
	return pool
}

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
