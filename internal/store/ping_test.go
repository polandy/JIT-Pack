package store_test

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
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

// A query SQLite can answer without reading a page would call a damaged file
// healthy.
func TestPing_FailsOnADamagedFile(t *testing.T) {
	dir := t.TempDir()
	st, err := store.OpenForTest(dir)
	if err != nil {
		t.Fatalf("store.OpenForTest: %v", err)
	}
	t.Cleanup(func() { st.Close() })

	files, err := filepath.Glob(filepath.Join(dir, "*"))
	if err != nil || len(files) == 0 {
		t.Fatalf("database files in %s: %v, %v", dir, files, err)
	}
	for _, file := range files {
		if strings.HasSuffix(file, "-shm") {
			continue
		}
		if err := os.WriteFile(file, []byte(strings.Repeat("damaged ", 1024)), 0o600); err != nil {
			t.Fatalf("damage %s: %v", file, err)
		}
	}
	// Pages still cached would hide the damage from any query.
	if _, err := st.DB().Exec(`PRAGMA shrink_memory`); err != nil {
		t.Fatalf("empty the page cache: %v", err)
	}

	if err := st.Ping(context.Background()); err == nil {
		t.Error("Ping on a damaged file = nil, want an error")
	}
}
