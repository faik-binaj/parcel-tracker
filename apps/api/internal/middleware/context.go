package middleware

import (
	"context"
	"net/http"

	"github.com/faikbinaj/parcel-tracker/api/internal/repositories"
)

type contextKey string

const userContextKey = contextKey("user")

// ContextSetUser returns a copy of the request carrying the resolved user.
func ContextSetUser(r *http.Request, user *repositories.User) *http.Request {
	return r.WithContext(context.WithValue(r.Context(), userContextKey, user))
}

// ContextGetUser returns the user stored by Authenticate. It panics when there is
// none, because that only happens if a handler is mounted outside Authenticate.
func ContextGetUser(r *http.Request) *repositories.User {
	user, ok := r.Context().Value(userContextKey).(*repositories.User)
	if !ok {
		panic("missing user value in request context")
	}
	return user
}
