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

// FR-23.1: the restart itself takes the role from an address no longer listed; a mode without the list leaves it be.
func TestOpenServerStore_TakesTheRoleFromAnUnlistedAdmin_FR23_1(t *testing.T) {
	cases := map[string]struct {
		cfg       Config
		wantAdmin bool
	}{
		"off the list": {Config{AdminEmails: []string{"kept@example.com"}}, false},
		"on the list":  {Config{AdminEmails: []string{"gone@example.com"}}, true},
		"single-user":  {Config{SingleUser: true}, true},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			tc.cfg.DBPath = filepath.Join(t.TempDir(), "jitpack.db")
			st, err := openStore(tc.cfg)
			if err != nil {
				t.Fatal(err)
			}
			admin := true
			id, err := st.EnsureOIDCUser(t.Context(), "auth|gone", "Gone", "gone@example.com", &admin)
			if err != nil {
				t.Fatal(err)
			}
			if err := st.Close(); err != nil {
				t.Fatal(err)
			}

			st, err = openServerStore(t.Context(), tc.cfg)
			if err != nil {
				t.Fatalf("openServerStore: %v", err)
			}
			t.Cleanup(func() { st.Close() })

			if got, err := st.IsInstanceAdmin(t.Context(), id); err != nil || got != tc.wantAdmin {
				t.Errorf("IsInstanceAdmin after the restart = %v, %v; want %v", got, err, tc.wantAdmin)
			}
		})
	}
}
