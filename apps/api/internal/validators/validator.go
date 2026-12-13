package validators

import (
	"slices"
	"strings"
	"unicode/utf8"
)

// Validator keys errors by JSON field so the frontend can show each one next to its input.
type Validator struct {
	Errors map[string]string
}

func New() *Validator {
	return &Validator{Errors: make(map[string]string)}
}

func (v *Validator) Valid() bool {
	return len(v.Errors) == 0
}

// AddError keeps the first message per field, so checks can be listed most-specific first.
func (v *Validator) AddError(key, message string) {
	if _, exists := v.Errors[key]; !exists {
		v.Errors[key] = message
	}
}

func (v *Validator) Check(ok bool, key, message string) {
	if !ok {
		v.AddError(key, message)
	}
}

const msgNotText = "must not contain null characters or invalid UTF-8"

// StorableText is false for what a PostgreSQL text column refuses: a null character or invalid UTF-8.
func StorableText(s string) bool {
	return utf8.ValidString(s) && !strings.ContainsRune(s, 0)
}

func PermittedValue[T comparable](value T, permitted ...T) bool {
	return slices.Contains(permitted, value)
}
