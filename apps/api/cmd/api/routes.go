package main

import "net/http"

// routes wires every route and wraps the mux in the middleware chain, returning the root handler.
func (app *application) routes() http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /healthz", app.healthcheckHandler)

	// /api/me lets the frontend validate an API key and learn which shop it belongs to.
	mux.HandleFunc("GET /api/me", app.requireAuthenticatedUser(app.showCurrentUserHandler))

	// recover → log → authenticate → routes
	return app.recoverPanic(app.logRequest(app.authenticate(mux)))
}
