package middleware

import (
	"errors"
	"net/http"
	"strings"

	"github.com/faikbinaj/parcel-tracker/api/internal/repositories"
)

// Authenticate reads the Bearer key, resolves the user, stores it (or
// AnonymousUser) in the request context.
func (m *Middleware) Authenticate(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Add("Vary", "Authorization")

		header := r.Header.Get("Authorization")
		if header == "" {
			next.ServeHTTP(w, ContextSetUser(r, repositories.AnonymousUser))
			return
		}
		parts := strings.SplitN(header, " ", 2)
		// EqualFold because RFC 9110 makes the scheme case-insensitive: "bearer" from a client is not an error.
		if len(parts) != 2 || !strings.EqualFold(parts[0], "Bearer") || parts[1] == "" {
			m.response.InvalidAuthenticationToken(w, r)
			return
		}

		user, err := m.users.GetForAPIKey(r.Context(), parts[1])
		if err != nil {
			if errors.Is(err, repositories.ErrRecordNotFound) {
				m.response.InvalidCredentials(w, r)
				return
			}
			m.response.ServerError(w, r, err)
			return
		}
		next.ServeHTTP(w, ContextSetUser(r, user))
	})
}

func (m *Middleware) RequireAuthenticatedUser(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if ContextGetUser(r).IsAnonymous() {
			m.response.AuthenticationRequired(w, r)
			return
		}
		next(w, r)
	}
}
