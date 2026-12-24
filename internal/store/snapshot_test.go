package store_test

import (
	"bytes"
	"context"
	"database/sql"
	"errors"
	"os"
	"path/filepath"
	"testing"

	"jitpack/internal/store"
)

// openSource is a migrated database on disk, with the path Snapshot is given.
func openSource(t *testing.T) (*store.Store, string) {
	t.Helper()
	st := openEmptyStore(t)
	var seq int
	var name, path string
	if err := st.DB().QueryRow(`PRAGMA database_list`).Scan(&seq, &name, &path); err != nil {
		t.Fatalf("database path: %v", err)
	}
	return st, path
}

const insertUser = `INSERT INTO users (id, oidc_subject, display_name) VALUES (?, ?, 'Test')`

// openRaw reads a database as it is on disk, running no migration.
func openRaw(t *testing.T, path string) *sql.DB {
	t.Helper()
	db, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatalf("open %s: %v", path, err)
	}
	t.Cleanup(func() { _ = db.Close() }) // a scratch database
	return db
}

func queryInt(t *testing.T, db *sql.DB, query string) int {
	t.Helper()
	var n int
	if err := db.QueryRow(query).Scan(&n); err != nil {
		t.Fatalf("%s: %v", query, err)
	}
	return n
}

const (
	levelQuery = `SELECT level FROM schema_meta WHERE id = 1`
	userCount  = `SELECT count(*) FROM users`
)

// NFR-4.5: what was committed a moment ago, still only in the WAL, is in the copy.
func TestSnapshot_HoldsARowWrittenJustBefore(t *testing.T) {
	st, path := openSource(t)
	if _, err := st.DB().Exec(insertUser, "u-1", "auth|1"); err != nil {
		t.Fatalf("seed: %v", err)
	}
	target := filepath.Join(t.TempDir(), "snapshot.db")

	if err := store.Snapshot(context.Background(), path, target); err != nil {
		t.Fatalf("Snapshot: %v", err)
	}

	if _, err := os.Stat(target + "-wal"); !errors.Is(err, os.ErrNotExist) {
		t.Errorf("the snapshot came with a WAL file: %v", err)
	}
	copied, err := store.Open(target)
	if err != nil {
		t.Fatalf("open snapshot: %v", err)
	}
	t.Cleanup(func() { _ = copied.Close() }) // a scratch database
	if got := queryInt(t, copied.DB(), userCount); got != 1 {
		t.Errorf("users in snapshot = %d, want 1", got)
	}
	if got, want := queryInt(t, copied.DB(), levelQuery), queryInt(t, st.DB(), levelQuery); got != want {
		t.Errorf("schema level = %d, want %d", got, want)
	}
}

// The server keeps running: a write it has not committed yet neither blocks
// the snapshot nor ends up in it.
func TestSnapshot_WhileTheStoreIsOpenAndWriting(t *testing.T) {
	st, path := openSource(t)
	if _, err := st.DB().Exec(insertUser, "u-1", "auth|1"); err != nil {
		t.Fatalf("seed: %v", err)
	}
	tx, err := st.DB().Begin()
	if err != nil {
		t.Fatalf("begin: %v", err)
	}
	if _, err := tx.Exec(insertUser, "u-2", "auth|2"); err != nil {
		t.Fatalf("write: %v", err)
	}
	target := filepath.Join(t.TempDir(), "snapshot.db")

	if err := store.Snapshot(context.Background(), path, target); err != nil {
		t.Fatalf("Snapshot during a write: %v", err)
	}

	if err := tx.Commit(); err != nil {
		t.Fatalf("the running server's write failed: %v", err)
	}
	if got := queryInt(t, openRaw(t, target), userCount); got != 1 {
		t.Errorf("users in snapshot = %d, want only the committed one", got)
	}
}

// A nightly job's target directory need not exist yet.
func TestSnapshot_CreatesTheTargetDirectory(t *testing.T) {
	_, path := openSource(t)
	target := filepath.Join(t.TempDir(), "snapshots", "snapshot.db")

	if err := store.Snapshot(context.Background(), path, target); err != nil {
		t.Fatalf("Snapshot: %v", err)
	}
	if _, err := os.Stat(target); err != nil {
		t.Errorf("no snapshot: %v", err)
	}
}

// Failure path: an earlier backup is never overwritten, not even an empty file,
// which VACUUM INTO itself would accept.
func TestSnapshot_RefusesAnExistingTarget(t *testing.T) {
	_, path := openSource(t)
	for name, content := range map[string][]byte{"a file": []byte("yesterday's backup"), "an empty file": {}} {
		t.Run(name, func(t *testing.T) {
			target := filepath.Join(t.TempDir(), "snapshot.db")
			if err := os.WriteFile(target, content, 0o600); err != nil {
				t.Fatalf("seed target: %v", err)
			}

			err := store.Snapshot(context.Background(), path, target)

			if !errors.Is(err, store.ErrSnapshotExists) {
				t.Fatalf("err = %v, want ErrSnapshotExists", err)
			}
			after, err := os.ReadFile(target)
			if err != nil || !bytes.Equal(after, content) {
				t.Errorf("target changed to %q (%v)", after, err)
			}
		})
	}
}

// Failure path: a mistyped path must not yield an empty "backup".
func TestSnapshot_RefusesAMissingDatabase(t *testing.T) {
	dir := t.TempDir()
	source, target := filepath.Join(dir, "none.db"), filepath.Join(dir, "snapshot.db")

	err := store.Snapshot(context.Background(), source, target)

	if !errors.Is(err, store.ErrNoDatabase) {
		t.Fatalf("err = %v, want ErrNoDatabase", err)
	}
	for _, p := range []string{source, target} {
		if _, err := os.Stat(p); !errors.Is(err, os.ErrNotExist) {
			t.Errorf("%s was created", p)
		}
	}
}

// Failure path: a half-written file under the target's name would pass for a
// backup and block the next run.
func TestSnapshot_LeavesNothingBehindWhenTheCopyFails(t *testing.T) {
	st, path := openSource(t)
	if err := st.Close(); err != nil {
		t.Fatalf("close: %v", err)
	}
	whole, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read: %v", err)
	}
	// Page 1 carries the header and stays; everything after it is damaged.
	const firstPage = 4096
	for i := firstPage; i < len(whole); i++ {
		whole[i] = 0xff
	}
	if err := os.WriteFile(path, whole, 0o600); err != nil {
		t.Fatalf("damage: %v", err)
	}
	target := filepath.Join(t.TempDir(), "snapshot.db")

	if err := store.Snapshot(context.Background(), path, target); err == nil {
		t.Fatal("a damaged database was snapshotted")
	}
	if _, err := os.Stat(target); !errors.Is(err, os.ErrNotExist) {
		t.Errorf("a partial target was left behind: %v", err)
	}
}

// Failure path: a newer binary taking a backup never upgrades the live file.
func TestSnapshot_DoesNotMigrateTheSource(t *testing.T) {
	st, path := openSource(t)
	older := queryInt(t, st.DB(), levelQuery) - 1
	if _, err := st.DB().Exec(`UPDATE schema_meta SET level = ? WHERE id = 1`, older); err != nil {
		t.Fatalf("age the database: %v", err)
	}
	if err := st.Close(); err != nil {
		t.Fatalf("close: %v", err)
	}
	target := filepath.Join(t.TempDir(), "snapshot.db")

	if err := store.Snapshot(context.Background(), path, target); err != nil {
		t.Fatalf("Snapshot: %v", err)
	}

	for name, p := range map[string]string{"source": path, "snapshot": target} {
		if got := queryInt(t, openRaw(t, p), levelQuery); got != older {
			t.Errorf("%s stands at level %d, want %d", name, got, older)
		}
	}
}

// A path is a path: the characters a URI gives a meaning to stay literal.
func TestSnapshot_ReadsAPathWithURICharacters(t *testing.T) {
	st, path := openSource(t)
	if err := st.Close(); err != nil {
		t.Fatalf("close: %v", err)
	}
	odd := filepath.Join(t.TempDir(), "a b#c?d%e.db")
	if err := os.Rename(path, odd); err != nil {
		t.Fatalf("rename: %v", err)
	}

	if err := store.Snapshot(context.Background(), odd, filepath.Join(t.TempDir(), "snapshot.db")); err != nil {
		t.Fatalf("Snapshot: %v", err)
	}
}

// The copy holds every account and session, so it is the owner's alone.
func TestSnapshot_IsReadableByItsOwnerOnly(t *testing.T) {
	_, path := openSource(t)
	target := filepath.Join(t.TempDir(), "snapshot.db")

	if err := store.Snapshot(context.Background(), path, target); err != nil {
		t.Fatalf("Snapshot: %v", err)
	}
	info, err := os.Stat(target)
	if err != nil {
		t.Fatalf("stat: %v", err)
	}
	if got := info.Mode().Perm(); got != 0o600 {
		t.Errorf("mode = %o, want 600", got)
	}
}

// A target is a file name, also where SQLite would read something else into
// it: reporting success means there is a file.
func TestSnapshot_WritesAFileForANameSQLiteGivesAMeaning(t *testing.T) {
	_, path := openSource(t)
	for _, name := range []string{":memory:", "file:snapshot.db"} {
		t.Run(name, func(t *testing.T) {
			dir := t.TempDir()
			t.Chdir(dir)

			if err := store.Snapshot(context.Background(), path, name); err != nil {
				t.Fatalf("Snapshot: %v", err)
			}
			info, err := os.Stat(filepath.Join(dir, name))
			if err != nil || info.Size() == 0 {
				t.Fatalf("no copy under that name: %v", err)
			}
			if err := store.Snapshot(context.Background(), path, name); !errors.Is(err, store.ErrSnapshotExists) {
				t.Errorf("second run: %v, want ErrSnapshotExists", err)
			}
		})
	}
}

// The live file is only read: after a crash its WAL is still unfolded, and a
// writing connection would fold it into the database on the way out.
func TestSnapshot_LeavesTheDatabaseAndItsWALAsTheyWere(t *testing.T) {
	st, path := openSource(t)
	if _, err := st.DB().Exec(insertUser, "u-1", "auth|1"); err != nil {
		t.Fatalf("seed: %v", err)
	}
	// Copied while the store is open: what a killed server leaves behind.
	crashed := filepath.Join(t.TempDir(), "crashed.db")
	before := map[string][]byte{}
	for _, suffix := range []string{"", "-wal"} {
		content, err := os.ReadFile(path + suffix)
		if err != nil || len(content) == 0 {
			t.Fatalf("read %q: %d bytes (%v)", suffix, len(content), err)
		}
		if err := os.WriteFile(crashed+suffix, content, 0o600); err != nil {
			t.Fatalf("copy: %v", err)
		}
		before[suffix] = content
	}

	if err := store.Snapshot(context.Background(), crashed, filepath.Join(t.TempDir(), "snapshot.db")); err != nil {
		t.Fatalf("Snapshot: %v", err)
	}

	for suffix, content := range before {
		after, err := os.ReadFile(crashed + suffix)
		if err != nil || !bytes.Equal(after, content) {
			t.Errorf("%q changed (%v)", crashed+suffix, err)
		}
	}
}
