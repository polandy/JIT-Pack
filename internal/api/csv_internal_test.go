package api

import (
	"errors"
	"testing"

	"jitpack/internal/store"
)

type brokenWriter struct{}

func (brokenWriter) Write([]byte) (int, error) { return 0, errors.New("connection reset") }

// C9(a): a CSV that could not be written is reported, never taken for a complete export.
func TestWriteTripCSV_ReportsAFailedWrite(t *testing.T) {
	err := writeTripCSV(brokenWriter{}, []store.TripCSVRow{{Name: "Socken"}})
	if err == nil {
		t.Fatal("writeTripCSV into a broken connection returned nil")
	}
}
