package store_test

import (
	"context"
	"errors"
	"testing"

	"jitpack/internal/store"
)

func TestPing_AnswersOnAnOpenDatabase(t *testing.T) {
	st, err := store.OpenForTest(t.TempDir())
	if err != nil {
		t.Fatalf("store.OpenForTest: %v", err)
	}
	t.Cleanup(func() { st.Close() })

	if err := st.Ping(context.Background()); err != nil {
		t.Errorf("Ping: %v", err)
	}
}

func TestPing_FailsOnAClosedDatabase(t *testing.T) {
	st, err := store.OpenForTest(t.TempDir())
	if err != nil {
		t.Fatalf("store.OpenForTest: %v", err)
	}
	if err := st.Close(); err != nil {
		t.Fatalf("Close: %v", err)
	}

	if err := st.Ping(context.Background()); err == nil {
		t.Error("Ping on a closed database = nil, want an error")
	}
}

// The probe's bound reaches the query only if Ping hands its context on.
func TestPing_FailsOnceItsContextIsDone(t *testing.T) {
	st, err := store.OpenForTest(t.TempDir())
	if err != nil {
		t.Fatalf("store.OpenForTest: %v", err)
	}
	t.Cleanup(func() { st.Close() })
	ctx, cancel := context.WithCancel(context.Background())
	cancel()

	if err := st.Ping(ctx); !errors.Is(err, context.Canceled) {
		t.Errorf("Ping = %v, want %v", err, context.Canceled)
	}
}
