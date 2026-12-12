package signature

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
)

const secret = "s3cret"

var body = []byte(`{"eventId":"evt_1","trackingNumber":"PT-100234","status":"IN_TRANSIT"}`)

// A fixed vector, so a change to the algorithm or encoding cannot pass unnoticed.
func TestSign_KnownVector(t *testing.T) {
	// HMAC-SHA256("key", "The quick brown fox jumps over the lazy dog"), from the HMAC Wikipedia article.
	got := Sign("key", []byte("The quick brown fox jumps over the lazy dog"))

	assert.Equal(t, "f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8", got)
}

func TestVerify(t *testing.T) {
	valid := Sign(secret, body)

	tests := []struct {
		name      string
		secret    string
		body      []byte
		signature string
		want      bool
	}{
		{"valid signature", secret, body, valid, true},
		{"uppercase hex is the same signature", secret, body, strings.ToUpper(valid), true},
		{"surrounding whitespace is ignored", secret, body, " " + valid + "\n", true},
		{"missing signature", secret, body, "", false},
		{"not hex", secret, body, "not-a-signature", false},
		{"truncated signature", secret, body, valid[:len(valid)-2], false},
		{"signed with another secret", secret, body, Sign("other", body), false},
		{"signature of a different body", secret, body, Sign(secret, []byte(`{"eventId":"evt_2"}`)), false},
		// Same JSON, different bytes: the signature covers the raw body, not its meaning.
		{"body re-encoded with a space", secret, append([]byte(" "), body...), valid, false},
		{"empty secret never verifies", "", body, Sign("", body), false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			assert.Equal(t, tt.want, Verify(tt.secret, tt.body, tt.signature))
		})
	}
}
