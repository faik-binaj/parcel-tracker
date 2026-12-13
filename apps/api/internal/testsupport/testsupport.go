// Package testsupport holds the fakes and helpers shared by the HTTP-layer tests.
package testsupport

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/faikbinaj/parcel-tracker/api/internal/repositories"
	"github.com/stretchr/testify/require"
)

const (
	ShopAKey = "key_shop_a_test"
	ShopBKey = "key_shop_b_test"

	ShopAID = "11111111-1111-1111-1111-111111111111"
	ShopBID = "22222222-2222-2222-2222-222222222222"
)

// FakeUsers is an in-memory repositories.UserStore keyed by plaintext API key.
// Setting Err makes every lookup fail, which stands in for a database outage.
type FakeUsers struct {
	ByKey map[string]*repositories.User
	Err   error
	Calls int
}

func (f *FakeUsers) GetForAPIKey(_ context.Context, key string) (*repositories.User, error) {
	f.Calls++
	if f.Err != nil {
		return nil, f.Err
	}
	user, ok := f.ByKey[key]
	if !ok {
		return nil, repositories.ErrRecordNotFound
	}
	return user, nil
}

// NewFakeUsers returns a store seeded with shop-a and shop-b.
func NewFakeUsers() *FakeUsers {
	return &FakeUsers{ByKey: map[string]*repositories.User{
		ShopAKey: {ID: ShopAID, Name: "shop-a"},
		ShopBKey: {ID: ShopBID, Name: "shop-b"},
	}}
}

// DiscardLogger keeps test output free of request and error logs.
func DiscardLogger() *slog.Logger {
	return slog.New(slog.NewTextHandler(io.Discard, nil))
}

func DecodeJSON(t *testing.T, rec *httptest.ResponseRecorder) map[string]any {
	t.Helper()
	require.Equal(t, "application/json", rec.Header().Get("Content-Type"))
	var body map[string]any
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body
}

// ErrorMessage returns the "error" field every error response must carry.
func ErrorMessage(t *testing.T, rec *httptest.ResponseRecorder) string {
	t.Helper()
	msg, ok := DecodeJSON(t, rec)["error"].(string)
	require.True(t, ok, "error response must have a string \"error\" field, got %s", rec.Body.String())
	return msg
}

// InsertedShipment keeps the owner of each insert so tests can check user separation.
type InsertedShipment struct {
	UserID   string
	Shipment repositories.Shipment
}

// FakeShipments fills in the generated fields like the database does; Err simulates an outage.
type FakeShipments struct {
	Inserted []InsertedShipment
	Err      error

	// Details are the shipments Get can return, keyed by owner then shipment id.
	Details map[string]map[string]*repositories.ShipmentDetail

	// ListResult and ListTotal are returned by List; ListCalls records what it was asked for.
	ListResult []*repositories.Shipment
	ListTotal  int
	ListCalls  []ListCall
}

// ListCall keeps the owner and filters of one List call so tests can check what reached the store.
type ListCall struct {
	UserID  string
	Filters repositories.ShipmentFilters
}

// Get looks up by owner first, mirroring the SQL: another shop's id is simply not found.
func (f *FakeShipments) Get(_ context.Context, userID, id string) (*repositories.ShipmentDetail, error) {
	if f.Err != nil {
		return nil, f.Err
	}
	d, ok := f.Details[userID][id]
	if !ok {
		return nil, repositories.ErrRecordNotFound
	}
	return d, nil
}

func (f *FakeShipments) List(_ context.Context, userID string, filters repositories.ShipmentFilters) ([]*repositories.Shipment, int, error) {
	f.ListCalls = append(f.ListCalls, ListCall{UserID: userID, Filters: filters})
	if f.Err != nil {
		return nil, 0, f.Err
	}
	if f.ListResult == nil {
		return []*repositories.Shipment{}, f.ListTotal, nil
	}
	return f.ListResult, f.ListTotal, nil
}

func (f *FakeShipments) Insert(_ context.Context, userID string, s *repositories.Shipment) error {
	if f.Err != nil {
		return f.Err
	}
	n := len(f.Inserted)
	s.ID = fmt.Sprintf("00000000-0000-0000-0000-%012d", n+1)
	s.TrackingNumber = fmt.Sprintf("PT-%06d", 100000+n)
	s.Status = repositories.StatusCreated
	s.CreatedAt = time.Date(2026, 12, 12, 10, 0, 0, 0, time.UTC)
	s.StatusOccurredAt = s.CreatedAt
	f.Inserted = append(f.Inserted, InsertedShipment{UserID: userID, Shipment: *s})
	return nil
}

// WebhookSecret is shared so tests sign with the same secret the test handlers verify with.
const WebhookSecret = "test-webhook-secret"

// FakeHealth lets a test take the database down by setting Err.
type FakeHealth struct {
	Err error
}

func (f *FakeHealth) Ping(context.Context) error { return f.Err }

// FakeEvents records what the webhook stored; Result, NotFound and Err choose the outcome.
type FakeEvents struct {
	Recorded []repositories.CarrierEvent
	Result   repositories.RecordResult
	NotFound bool
	Err      error
}

func (f *FakeEvents) Record(_ context.Context, e repositories.CarrierEvent) (repositories.RecordResult, error) {
	if f.Err != nil {
		return "", f.Err
	}
	if f.NotFound {
		return "", repositories.ErrRecordNotFound
	}
	f.Recorded = append(f.Recorded, e)
	if f.Result == "" {
		return repositories.EventApplied, nil
	}
	return f.Result, nil
}
