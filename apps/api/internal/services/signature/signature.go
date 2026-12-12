// Package signature signs and verifies carrier webhook bodies; the API and the simulator share it so they cannot drift apart.
package signature

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"strings"
)

// Header carries the hex-encoded HMAC-SHA256 of the raw request body.
const Header = "X-Carrier-Signature"

func Sign(secret string, body []byte) string {
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write(body)
	return hex.EncodeToString(mac.Sum(nil))
}

// Verify must be given the body exactly as received: re-encoded JSON has different bytes and a different signature.
func Verify(secret string, body []byte, signature string) bool {
	// An empty secret would make every signature forgeable by anyone who knows the algorithm.
	if secret == "" {
		return false
	}
	got, err := hex.DecodeString(strings.TrimSpace(signature))
	if err != nil || len(got) == 0 {
		return false
	}
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write(body)
	// hmac.Equal takes the same time wherever the first difference is, so timing reveals nothing.
	return hmac.Equal(got, mac.Sum(nil))
}
