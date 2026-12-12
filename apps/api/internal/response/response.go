// Package response writes the API's JSON responses. Handlers and middleware share
// it so every success and error body has the same shape.
package response

import (
	"encoding/json"
	"log/slog"
	"net/http"
)

// Envelope wraps every JSON response so the top level is always an object.
type Envelope map[string]any

// Writer writes JSON responses and logs the failures it hides from clients.
type Writer struct {
	Logger *slog.Logger
}

func (w Writer) JSON(rw http.ResponseWriter, status int, data Envelope, headers http.Header) error {
	js, err := json.Marshal(data)
	if err != nil {
		return err
	}
	js = append(js, '\n')

	for key, values := range headers {
		rw.Header()[key] = values
	}

	rw.Header().Set("Content-Type", "application/json")
	rw.WriteHeader(status)
	_, err = rw.Write(js)
	return err
}
