package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/faikbinaj/parcel-tracker/api/internal/testsupport"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestRecoverPanic_Returns500AndClosesConnection(t *testing.T) {
	mw := New(testsupport.DiscardLogger(), testsupport.NewFakeUsers())
	handler := mw.RecoverPanic(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		panic("secret internal state")
	}))

	rec := httptest.NewRecorder()
	require.NotPanics(t, func() {
		handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/", nil))
	})

	assert.Equal(t, http.StatusInternalServerError, rec.Code)
	assert.Equal(t, "close", rec.Header().Get("Connection"))
	assert.NotContains(t, rec.Body.String(), "secret internal state")
	assert.NotEmpty(t, testsupport.ErrorMessage(t, rec))
}
