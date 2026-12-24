package main

import (
	"database/sql"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"jitpack/internal/store"
)

// behindTheChain is a database one start away from a migration that cannot get
// its snapshot: a directory holds the snapshot's name.
func behindTheChain(t *testing.T) Config {
	t.Helper()
	path := filepath.Join(t.TempDir(), "jitpack.db")
	ddl, err := os.ReadFile(filepath.Join("..", "..", "internal", "store", "testdata", "schema-v0.16.0.sql"))
	if err != nil {
		t.Fatal(err)
	}
	db, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	// The fingerprint v0.15.0 and v0.16.0 stamped (ADR-067).
	for _, stmt := range []string{string(ddl), `PRAGMA user_version = 620367602`} {
		if _, err := db.Exec(stmt); err != nil {
			t.Fatal(err)
		}
	}
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(path+".before-0.db", 0o700); err != nil {
		t.Fatal(err)
	}
	return Config{DBPath: path}
}

func TestOpenStore_ARefusedSnapshotNamesTheWayPast_NFR45(t *testing.T) {
	_, err := openStore(behindTheChain(t))
	if !errors.Is(err, store.ErrMigrationSnapshot) {
		t.Fatalf("err = %v, want ErrMigrationSnapshot", err)
	}
	if want := "JITPACK_SKIP_MIGRATION_SNAPSHOT=true"; !strings.Contains(err.Error(), want) {
		t.Errorf("the refusal does not say %q:\n%v", want, err)
	}
}

func TestOpenStore_TheSkipVariableReachesTheStore_NFR45(t *testing.T) {
	cfg := behindTheChain(t)
	cfg.SkipMigrationSnapshot = true

	st, err := openStore(cfg)
	if err != nil {
		t.Fatalf("openStore: %v", err)
	}
	if err := st.Close(); err != nil {
		t.Fatal(err)
	}
}
