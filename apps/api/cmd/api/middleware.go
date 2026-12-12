package main

import (
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/faikbinaj/parcel-tracker/api/internal/data"
)

func (app *application) recoverPanic(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if err := recover(); err != nil {
				w.Header().Set("Connection", "close")
				app.serverErrorResponse(w, r, fmt.Errorf("%v", err))
			}
		}()
		next.ServeHTTP(w, r)
	})
}

func (app *application) logRequest(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		next.ServeHTTP(w, r)
		app.logger.Info("request",
			"method", r.Method, "uri", r.URL.RequestURI(),
			"remote", r.RemoteAddr, "duration", time.Since(start).String())
	})
}

// authenticate reads the Bearer key, resolves the user, stores it (or
// AnonymousUser) in the request context.
func (app *application) authenticate(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Add("Vary", "Authorization")

		header := r.Header.Get("Authorization")
		if header == "" {
			next.ServeHTTP(w, app.contextSetUser(r, data.AnonymousUser))
			return
		}
		parts := strings.SplitN(header, " ", 2)
		if len(parts) != 2 || parts[0] != "Bearer" || parts[1] == "" {
			app.invalidAuthenticationTokenResponse(w, r)
			return
		}

		user, err := app.models.Users.GetForAPIKey(r.Context(), parts[1])
		if err != nil {
			if errors.Is(err, data.ErrRecordNotFound) {
				app.invalidCredentialsResponse(w, r)
				return
			}
			app.serverErrorResponse(w, r, err)
			return
		}
		next.ServeHTTP(w, app.contextSetUser(r, user))
	})
}

func (app *application) requireAuthenticatedUser(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if app.contextGetUser(r).IsAnonymous() {
			app.authenticationRequiredResponse(w, r)
			return
		}
		next(w, r)
	}
}
