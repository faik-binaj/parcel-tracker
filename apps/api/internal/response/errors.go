package response

import (
	"fmt"
	"net/http"
)

func (w Writer) logError(r *http.Request, err error) {
	w.Logger.Error(err.Error(),
		"method", r.Method,
		"uri", r.URL.RequestURI(),
	)
}

// Error writes a JSON error envelope, falling back to a bare 500 if the write fails.
func (w Writer) Error(rw http.ResponseWriter, r *http.Request, status int, message any) {
	if err := w.JSON(rw, status, Envelope{"error": message}, nil); err != nil {
		w.logError(r, err)
		rw.WriteHeader(http.StatusInternalServerError)
	}
}

// ServerError logs the underlying error but hides its details from the client.
func (w Writer) ServerError(rw http.ResponseWriter, r *http.Request, err error) {
	w.logError(r, err)
	w.Error(rw, r, http.StatusInternalServerError, "the server encountered a problem and could not process your request")
}

// NotFound is also the answer for another shop's resource, so its existence is never revealed.
func (w Writer) NotFound(rw http.ResponseWriter, r *http.Request) {
	w.Error(rw, r, http.StatusNotFound, "the requested resource could not be found")
}

func (w Writer) MethodNotAllowed(rw http.ResponseWriter, r *http.Request) {
	w.Error(rw, r, http.StatusMethodNotAllowed, fmt.Sprintf("the %s method is not supported for this resource", r.Method))
}

// BadRequest is for a body that could not be read at all; field problems use FailedValidation.
func (w Writer) BadRequest(rw http.ResponseWriter, r *http.Request, err error) {
	w.Error(rw, r, http.StatusBadRequest, err.Error())
}

// FailedValidation sends a field→message map so clients can flag each input.
func (w Writer) FailedValidation(rw http.ResponseWriter, r *http.Request, errors map[string]string) {
	w.Error(rw, r, http.StatusUnprocessableEntity, errors)
}

func (w Writer) InvalidCredentials(rw http.ResponseWriter, r *http.Request) {
	w.Error(rw, r, http.StatusUnauthorized, "invalid or missing authentication credentials")
}

// InvalidAuthenticationToken sets WWW-Authenticate so the client knows the expected scheme.
func (w Writer) InvalidAuthenticationToken(rw http.ResponseWriter, r *http.Request) {
	rw.Header().Set("WWW-Authenticate", "Bearer")
	w.Error(rw, r, http.StatusUnauthorized, "invalid or missing authentication token")
}

// InvalidSignature says nothing about why it failed, so it cannot help someone forge one.
func (w Writer) InvalidSignature(rw http.ResponseWriter, r *http.Request) {
	w.Error(rw, r, http.StatusUnauthorized, "invalid or missing signature")
}

func (w Writer) AuthenticationRequired(rw http.ResponseWriter, r *http.Request) {
	w.Error(rw, r, http.StatusUnauthorized, "you must be authenticated to access this resource")
}
