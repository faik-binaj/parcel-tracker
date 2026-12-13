package middleware

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/faikbinaj/parcel-tracker/api/internal/repositories"
	"github.com/faikbinaj/parcel-tracker/api/internal/testsupport"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestAuthenticate_NoHeader_PassesAsAnonymous(t *testing.T) {
	users := testsupport.NewFakeUsers()
	mw := New(testsupport.DiscardLogger(), users)

	var got *repositories.User
	handler := mw.Authenticate(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got = ContextGetUser(r)
	}))

	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/", nil))

	assert.Equal(t, http.StatusOK, rec.Code)
	require.NotNil(t, got)
	assert.True(t, got.IsAnonymous())
	assert.Zero(t, users.Calls, "no key was sent, so the store must not be queried")
	// Responses differ per key, so caches must not share them across Authorization values.
	assert.Equal(t, "Authorization", rec.Header().Get("Vary"))
}

func TestAuthenticate_ValidKey_SetsUserInContext(t *testing.T) {
	mw := New(testsupport.DiscardLogger(), testsupport.NewFakeUsers())

	var got *repositories.User
	handler := mw.Authenticate(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got = ContextGetUser(r)
	}))

	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("Authorization", "Bearer "+testsupport.ShopBKey)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	assert.Equal(t, http.StatusOK, rec.Code)
	require.NotNil(t, got)
	assert.False(t, got.IsAnonymous())
	assert.Equal(t, "shop-b", got.Name)
}

// RFC 9110 makes the scheme case-insensitive, so a client sending "bearer" is correct and must get in.
func TestAuthenticate_SchemeIsCaseInsensitive(t *testing.T) {
	for _, scheme := range []string{"bearer", "BEARER", "bEaReR"} {
		t.Run(scheme, func(t *testing.T) {
			mw := New(testsupport.DiscardLogger(), testsupport.NewFakeUsers())
			var got *repositories.User
			handler := mw.Authenticate(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
				got = ContextGetUser(r)
			}))

			req := httptest.NewRequest(http.MethodGet, "/", nil)
			req.Header.Set("Authorization", scheme+" "+testsupport.ShopAKey)
			rec := httptest.NewRecorder()
			handler.ServeHTTP(rec, req)

			assert.Equal(t, http.StatusOK, rec.Code)
			require.NotNil(t, got)
			assert.Equal(t, "shop-a", got.Name)
		})
	}
}

func TestAuthenticate_MalformedHeader_Returns401(t *testing.T) {
	tests := []struct {
		name   string
		header string
	}{
		{"wrong scheme", "Basic " + testsupport.ShopAKey},
		{"scheme only", "Bearer"},
		{"empty key", "Bearer "},
		{"key without scheme", testsupport.ShopAKey},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			users := testsupport.NewFakeUsers()
			mw := New(testsupport.DiscardLogger(), users)
			reached := false
			handler := mw.Authenticate(okHandler(&reached))

			req := httptest.NewRequest(http.MethodGet, "/", nil)
			req.Header.Set("Authorization", tt.header)
			rec := httptest.NewRecorder()
			handler.ServeHTTP(rec, req)

			assert.Equal(t, http.StatusUnauthorized, rec.Code)
			assert.Equal(t, "Bearer", rec.Header().Get("WWW-Authenticate"))
			assert.NotEmpty(t, testsupport.ErrorMessage(t, rec))
			assert.False(t, reached, "the next handler must not run")
			assert.Zero(t, users.Calls, "a malformed header must be rejected before any lookup")
		})
	}
}

func TestAuthenticate_UnknownKey_Returns401(t *testing.T) {
	mw := New(testsupport.DiscardLogger(), testsupport.NewFakeUsers())
	reached := false
	handler := mw.Authenticate(okHandler(&reached))

	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("Authorization", "Bearer not-a-real-key")
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	assert.Equal(t, http.StatusUnauthorized, rec.Code)
	assert.NotEmpty(t, testsupport.ErrorMessage(t, rec))
	assert.False(t, reached)
}

// A database failure is not the caller's fault: it must surface as 500, never as
// 401 (which would log the frontend out), and must not leak the underlying error.
func TestAuthenticate_StoreError_Returns500WithoutDetails(t *testing.T) {
	users := testsupport.NewFakeUsers()
	users.Err = errors.New("dial tcp 10.0.0.5:5432: connection refused")
	mw := New(testsupport.DiscardLogger(), users)
	reached := false
	handler := mw.Authenticate(okHandler(&reached))

	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("Authorization", "Bearer "+testsupport.ShopAKey)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	assert.Equal(t, http.StatusInternalServerError, rec.Code)
	assert.NotContains(t, rec.Body.String(), "connection refused")
	assert.NotContains(t, rec.Body.String(), "10.0.0.5")
	assert.NotEmpty(t, testsupport.ErrorMessage(t, rec))
	assert.False(t, reached)
}

func TestRequireAuthenticatedUser(t *testing.T) {
	mw := New(testsupport.DiscardLogger(), testsupport.NewFakeUsers())

	t.Run("anonymous is rejected with 401", func(t *testing.T) {
		reached := false
		handler := mw.RequireAuthenticatedUser(okHandler(&reached))

		req := ContextSetUser(httptest.NewRequest(http.MethodGet, "/", nil), repositories.AnonymousUser)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusUnauthorized, rec.Code)
		assert.NotEmpty(t, testsupport.ErrorMessage(t, rec))
		assert.False(t, reached)
	})

	t.Run("authenticated user reaches the handler", func(t *testing.T) {
		reached := false
		handler := mw.RequireAuthenticatedUser(okHandler(&reached))

		req := ContextSetUser(httptest.NewRequest(http.MethodGet, "/", nil), &repositories.User{Name: "shop-a"})
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		assert.True(t, reached)
	})
}

// okHandler marks that the wrapped handler ran.
func okHandler(reached *bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		*reached = true
		w.WriteHeader(http.StatusOK)
	}
}
