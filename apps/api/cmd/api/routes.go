package main

import "net/http"

func (app *application) routes() http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /healthz", app.healthcheckHandler)

	mux.HandleFunc("GET /openapi.yaml", app.openapiSpecHandler)
	mux.HandleFunc("GET /docs", app.swaggerUIHandler)

	mux.HandleFunc("GET /api/me", app.requireAuthenticatedUser(app.showCurrentUserHandler))

	// recover → log → authenticate → routes
	return app.recoverPanic(app.logRequest(app.authenticate(mux)))
}
