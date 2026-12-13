package repositories

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type User struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	CreatedAt time.Time `json:"created_at"`
}

// AnonymousUser represents a request with no valid credentials.
var AnonymousUser = &User{}

func (u *User) IsAnonymous() bool { return u == AnonymousUser }

type UserRepository struct {
	DB *pgxpool.Pool
}

// GetForAPIKey finds the user owning a plaintext key, matched by SHA-256 hash.
func (r UserRepository) GetForAPIKey(ctx context.Context, key string) (*User, error) {
	sum := sha256.Sum256([]byte(key))
	hashHex := hex.EncodeToString(sum[:])

	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()

	var u User
	err := r.DB.QueryRow(ctx,
		`SELECT id, name, created_at FROM users WHERE api_key_hash = $1`, hashHex,
	).Scan(&u.ID, &u.Name, &u.CreatedAt)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrRecordNotFound
		}
		return nil, err
	}
	return &u, nil
}
