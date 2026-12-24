package store

import (
	"errors"
	"os"
	"path/filepath"
	"slices"
	"testing"
)

// NFR-4.5: a start that migrates writes a snapshot first, so that a rollback
// does not depend on the operator having made one.

// snapshotName is the file a database at level gets, spelled out rather than
// built by the code under test: the manual names it to operators.
func snapshotName(dsn string, level int) string {
	return dsn + ".before-" + itoa(int64(level)) + ".db"
}

// seedPreChain writes a v0.16.0 database holding one row and closes it.
func seedPreChain(t *testing.T) string {
	t.Helper()
	dsn := filepath.Join(t.TempDir(), "jitpack.db")
	db := seedBaselineDatabase(t, dsn)
	mustExecDB(t, db, `INSERT INTO items (id, name) VALUES ('i1', 'Zelt')`)
	if err := db.Close(); err != nil {
		t.Fatalf("close seed: %v", err)
	}
	return dsn
}

func openAndClose(t *testing.T, dsn string, opts Options) {
	t.Helper()
	s, err := OpenWith(dsn, opts)
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	if err := s.Close(); err != nil {
		t.Fatalf("close: %v", err)
	}
}

func filesIn(t *testing.T, dir string) []string {
	t.Helper()
	entries, err := os.ReadDir(dir)
	if err != nil {
		t.Fatalf("read dir: %v", err)
	}
	var names []string
	for _, e := range entries {
		if ext := filepath.Ext(e.Name()); ext != ".db-wal" && ext != ".db-shm" {
			names = append(names, e.Name())
		}
	}
	return names
}

func writeFile(t *testing.T, path, content string) {
	t.Helper()
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatalf("write %s: %v", path, err)
	}
}

// The snapshot is the database as the older release left it: its fingerprint,
// no schema_meta, its rows. Anything else and that release would refuse it.
func TestOpen_SnapshotsAPreChainDatabaseBeforeItIsTouched_NFR45(t *testing.T) {
	dsn := seedPreChain(t)
	openAndClose(t, dsn, Options{})

	db := openRaw(t, snapshotName(dsn, 0))
	var version int64
	if err := db.QueryRow(`PRAGMA user_version`).Scan(&version); err != nil || version != baselineFingerprint {
		t.Errorf("snapshot user_version = %d (err %v), want the v0.16.0 fingerprint %d", version, err, baselineFingerprint)
	}
	if _, known, err := readSchemaLevel(db); err != nil || known {
		t.Errorf("snapshot has schema_meta (known %v, err %v): it was taken after the database was stamped", known, err)
	}
	var name string
	if err := db.QueryRow(`SELECT name FROM items WHERE id = 'i1'`).Scan(&name); err != nil || name != "Zelt" {
		t.Errorf("snapshot row = %q (err %v), want Zelt", name, err)
	}
}

func TestOpen_SnapshotNamesTheLevelTheDatabaseStoodAt_NFR45(t *testing.T) {
	dsn := filepath.Join(t.TempDir(), "jitpack.db")
	db := seedBaselineDatabase(t, dsn)
	before := currentSchemaLevel() - 1
	if err := stampBaseline(db, 0, "v0.15.0"); err != nil {
		t.Fatalf("stamp: %v", err)
	}
	if err := applyMigrations(db, migrationChain[:before]); err != nil {
		t.Fatalf("seed chain: %v", err)
	}
	if err := db.Close(); err != nil {
		t.Fatalf("close seed: %v", err)
	}

	openAndClose(t, dsn, Options{})

	if got := levelOf(t, openRaw(t, snapshotName(dsn, before))); got != before {
		t.Errorf("snapshot level = %d, want %d", got, before)
	}
}

func TestOpen_WritesNoSnapshotWhereNothingIsMigrated_NFR45(t *testing.T) {
	dir := t.TempDir()
	dsn := filepath.Join(dir, "jitpack.db")
	openAndClose(t, dsn, Options{}) // fresh
	openAndClose(t, dsn, Options{}) // current

	if got := filesIn(t, dir); !slices.Equal(got, []string{"jitpack.db"}) {
		t.Errorf("files = %v, want the database alone", got)
	}
}

func TestOpen_KeepsAnExistingSnapshotAndMigrates_NFR45(t *testing.T) {
	dsn := seedPreChain(t)
	writeFile(t, snapshotName(dsn, 0), "the earlier one")

	openAndClose(t, dsn, Options{})

	got, err := os.ReadFile(snapshotName(dsn, 0))
	if err != nil || string(got) != "the earlier one" {
		t.Errorf("snapshot = %q (err %v), want it left as it was", got, err)
	}
	if level := levelOf(t, openRaw(t, dsn)); level != currentSchemaLevel() {
		t.Errorf("level = %d, want %d", level, currentSchemaLevel())
	}
}

// A run that was killed while writing left a partial file. It must not pass for
// a snapshot, and it must not stand in the way of the next one.
func TestOpen_ReplacesThePartialFileOfAKilledRun_NFR45(t *testing.T) {
	dsn := seedPreChain(t)
	writeFile(t, snapshotName(dsn, 0)+".partial", "half a database")

	openAndClose(t, dsn, Options{})

	if got := filesIn(t, filepath.Dir(dsn)); !slices.Equal(got, []string{"jitpack.db", "jitpack.db.before-0.db"}) {
		t.Errorf("files = %v", got)
	}
	var n int
	if err := openRaw(t, snapshotName(dsn, 0)).QueryRow(`SELECT count(*) FROM items`).Scan(&n); err != nil || n != 1 {
		t.Errorf("snapshot items = %d (err %v), want 1", n, err)
	}
}

func TestOpen_RefusesToMigrateWithoutItsSnapshot_NFR45(t *testing.T) {
	for _, tc := range []struct {
		name  string
		block func(t *testing.T, dsn string)
	}{
		{"the partial file cannot be replaced", func(t *testing.T, dsn string) {
			dir := snapshotName(dsn, 0) + ".partial"
			if err := os.Mkdir(dir, 0o700); err != nil {
				t.Fatal(err)
			}
			writeFile(t, filepath.Join(dir, "occupied"), "")
		}},
		{"a directory holds the snapshot's name", func(t *testing.T, dsn string) {
			if err := os.Mkdir(snapshotName(dsn, 0), 0o700); err != nil {
				t.Fatal(err)
			}
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			dsn := seedPreChain(t)
			tc.block(t, dsn)

			_, err := Open(dsn)
			if !errors.Is(err, ErrMigrationSnapshot) {
				t.Fatalf("Open err = %v, want ErrMigrationSnapshot", err)
			}
			db := openRaw(t, dsn)
			if _, known, err := readSchemaLevel(db); err != nil || known {
				t.Errorf("the refused database was stamped (known %v, err %v)", known, err)
			}
			if columns(t, db, "items")["merged_into_id"] {
				t.Error("the refused database was migrated")
			}
		})
	}
}

func TestOpen_MigratesWithoutASnapshotWhereItIsSkipped_NFR45(t *testing.T) {
	dsn := seedPreChain(t)
	writeFile(t, snapshotName(dsn, 1), "older")
	writeFile(t, snapshotName(dsn, 2), "older")
	writeFile(t, snapshotName(dsn, 3), "older")

	openAndClose(t, dsn, Options{SkipMigrationSnapshot: true})

	want := []string{"jitpack.db", "jitpack.db.before-1.db", "jitpack.db.before-2.db", "jitpack.db.before-3.db"}
	if got := filesIn(t, filepath.Dir(dsn)); !slices.Equal(got, want) {
		t.Errorf("files = %v, want %v: skipped means nothing written and nothing removed", got, want)
	}
}

// Two stay: the one this start wrote, and the highest of the others. A file
// that is not one of this database's snapshots is never touched.
func TestOpen_KeepsTheNewestTwoSnapshotsAfterAMigration_NFR45(t *testing.T) {
	dsn := seedPreChain(t)
	dir := filepath.Dir(dsn)
	for _, name := range []string{
		"jitpack.db.before-2.db", "jitpack.db.before-12.db",
		"jitpack.db.before-x.db", "other.db.before-1.db", "jitpack-2026-12-01.db",
		"jitpack.db.before-1.db.old",
	} {
		writeFile(t, filepath.Join(dir, name), "x")
	}

	openAndClose(t, dsn, Options{})

	want := []string{
		"jitpack-2026-12-01.db", "jitpack.db", "jitpack.db.before-0.db", "jitpack.db.before-1.db.old",
		"jitpack.db.before-12.db", "jitpack.db.before-x.db", "other.db.before-1.db",
	}
	if got := filesIn(t, dir); !slices.Equal(got, want) {
		t.Errorf("files = %v, want %v", got, want)
	}
}

func TestOpen_AFailedMigrationRemovesNoSnapshot_NFR45(t *testing.T) {
	dsn := seedPreChain(t)
	db := openRaw(t, dsn)
	// The column migration 001 adds is already there, so that step fails.
	mustExecDB(t, db, `ALTER TABLE items ADD COLUMN merged_into_id TEXT`)
	writeFile(t, snapshotName(dsn, 1), "older")
	writeFile(t, snapshotName(dsn, 2), "older")

	if s, err := Open(dsn); err == nil {
		_ = s.Close()
		t.Fatal("Open succeeded, want the first step to fail")
	}

	want := []string{"jitpack.db", "jitpack.db.before-0.db", "jitpack.db.before-1.db", "jitpack.db.before-2.db"}
	if got := filesIn(t, filepath.Dir(dsn)); !slices.Equal(got, want) {
		t.Errorf("files = %v, want %v", got, want)
	}
}
