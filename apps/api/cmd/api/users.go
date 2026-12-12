package main

import "net/http"

// showCurrentUserHandler returns the authenticated user ("whoami"), letting the frontend
// both validate an API key (200 vs 401) and learn which shop it belongs to.
func (app *application) showCurrentUserHandler(w http.ResponseWriter, r *http.Request) {
	user := app.contextGetUser(r)
	if err := app.writeJSON(w, http.StatusOK, envelope{"user": user}, nil); err != nil {
		app.serverErrorResponse(w, r, err)
	}
}
