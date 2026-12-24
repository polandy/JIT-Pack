package store

import (
	"crypto/sha256"
	"database/sql"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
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
		if ext := filepath.Ext(e.Name()); ext != ".db-wal" && ext != ".db-shm" && ext != ".snapshots" {
			names = append(names, e.Name())
		}
	}
	return names
}

// plantSnapshot puts a file there as an earlier start of the server would have:
// written, and listed with its checksum in the record beside the database.
func plantSnapshot(t *testing.T, dsn, suffix, content string) {
	t.Helper()
	writeFile(t, dsn+suffix, content)
	record, err := os.OpenFile(dsn+".snapshots", os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o600)
	if err != nil {
		t.Fatal(err)
	}
	_, err = fmt.Fprintf(record, "%x %s\nmigrated\n", sha256.Sum256([]byte(content)), filepath.Base(dsn+suffix))
	if err := errors.Join(err, record.Close()); err != nil {
		t.Fatal(err)
	}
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

func itemsIn(t *testing.T, path string) int {
	t.Helper()
	var n int
	if err := openRaw(t, path).QueryRow(`SELECT count(*) FROM items`).Scan(&n); err != nil {
		t.Fatalf("count items in %s: %v", path, err)
	}
	return n
}

// A file of the snapshot's name that does not hold the data being migrated is
// kept, and the data gets a copy of its own.
func TestOpen_AnExistingFileIsKeptAndTheDataIsCopiedBesideIt_NFR45(t *testing.T) {
	for _, tc := range []struct{ name, content string }{
		{"another content", "the earlier one"},
		{"an empty file", ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			dsn := seedPreChain(t)
			writeFile(t, snapshotName(dsn, 0), tc.content)

			openAndClose(t, dsn, Options{})

			got, err := os.ReadFile(snapshotName(dsn, 0))
			if err != nil || string(got) != tc.content {
				t.Errorf("older file = %q (err %v), want it left as it was", got, err)
			}
			if n := itemsIn(t, dsn+".before-0.2.db"); n != 1 {
				t.Errorf("second snapshot items = %d, want 1", n)
			}
		})
	}
}

func TestOpen_ASecondUpgradeAfterARollbackCopiesTheNewData_NFR45(t *testing.T) {
	dsn := seedPreChain(t)
	openAndClose(t, dsn, Options{})

	// The rollback as the manual has it: the snapshot takes the database's place.
	older, err := os.ReadFile(snapshotName(dsn, 0))
	if err != nil {
		t.Fatal(err)
	}
	for _, sidecar := range []string{dsn + "-wal", dsn + "-shm"} {
		if err := os.Remove(sidecar); err != nil && !errors.Is(err, fs.ErrNotExist) {
			t.Fatal(err)
		}
	}
	writeFile(t, dsn, string(older))
	db := openRaw(t, dsn)
	mustExecDB(t, db, `INSERT INTO items (id, name) VALUES ('i2', 'Kocher')`)

	openAndClose(t, dsn, Options{})

	if n := itemsIn(t, snapshotName(dsn, 0)); n != 1 {
		t.Errorf("first snapshot items = %d, want it left with 1", n)
	}
	if n := itemsIn(t, dsn+".before-0.2.db"); n != 2 {
		t.Errorf("second snapshot items = %d, want 2", n)
	}
}

// A server that restarts on a failing step must not fill the disk with copies
// of the same data.
func TestOpen_RestartingOnAFailingStepAddsNoCopyOfUnchangedData_NFR45(t *testing.T) {
	for _, tc := range []struct {
		name    string
		stamped bool
		want    []string
	}{
		{"a chain-era database", true, []string{"jitpack.db", "jitpack.db.before-0.db"}},
		// The first start stamps the bridge, which changes the file once.
		{"a pre-chain database", false, []string{"jitpack.db", "jitpack.db.before-0.2.db", "jitpack.db.before-0.db"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			dsn := seedPreChain(t)
			db := openRaw(t, dsn)
			if tc.stamped {
				if err := stampBaseline(db, 0, "v0.15.0"); err != nil {
					t.Fatal(err)
				}
			}
			mustExecDB(t, db, `ALTER TABLE items ADD COLUMN merged_into_id TEXT`)

			for range 4 {
				if s, err := Open(dsn); err == nil {
					_ = s.Close()
					t.Fatal("Open succeeded, want the first step to fail")
				}
			}

			if got := filesIn(t, filepath.Dir(dsn)); !slices.Equal(got, tc.want) {
				t.Errorf("files = %v, want %v", got, tc.want)
			}
		})
	}
}

// Among copies of one level the highest number is the newest.
func TestOpen_PruningKeepsTheNewestCopyOfALevel_NFR45(t *testing.T) {
	dsn := seedPreChain(t)
	for _, suffix := range []string{".before-1.db", ".before-1.2.db", ".before-1.10.db"} {
		plantSnapshot(t, dsn, suffix, "x")
	}

	openAndClose(t, dsn, Options{})

	want := []string{"jitpack.db", "jitpack.db.before-0.db", "jitpack.db.before-1.10.db"}
	if got := filesIn(t, filepath.Dir(dsn)); !slices.Equal(got, want) {
		t.Errorf("files = %v, want %v", got, want)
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
		"jitpack.db.before-x.db", "other.db.before-1.db", "jitpack-2026-12-01.db",
		"jitpack.db.before-1.db.old",
		// Names the server never writes, beside one it does.
		"jitpack.db.before-012.db", "jitpack.db.before-12.1.db",
	} {
		writeFile(t, filepath.Join(dir, name), "x")
	}
	plantSnapshot(t, dsn, ".before-2.db", "x")
	plantSnapshot(t, dsn, ".before-12.db", "x")

	openAndClose(t, dsn, Options{})

	want := []string{
		"jitpack-2026-12-01.db", "jitpack.db", "jitpack.db.before-0.db", "jitpack.db.before-012.db",
		"jitpack.db.before-1.db.old", "jitpack.db.before-12.1.db", "jitpack.db.before-12.db", "jitpack.db.before-x.db", "other.db.before-1.db",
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

// Only what the server wrote is its to delete: a hand-made copy stays, whatever
// its name, and so does one put where a snapshot of the server's had been.
func TestOpen_PrunesOnlyFilesItWroteItself_NFR45(t *testing.T) {
	dsn := seedPreChain(t)
	for _, suffix := range []string{".before-1.db", ".before-2.db", ".before-20261101.db", ".before-20261224.db"} {
		writeFile(t, dsn+suffix, "by hand")
	}
	plantSnapshot(t, dsn, ".before-3.db", "the server's")
	writeFile(t, dsn+".before-3.db", "by hand, over it")
	plantSnapshot(t, dsn, ".before-4.db", "x")
	plantSnapshot(t, dsn, ".before-5.db", "x")

	openAndClose(t, dsn, Options{})

	want := []string{
		"jitpack.db", "jitpack.db.before-0.db", "jitpack.db.before-1.db", "jitpack.db.before-2.db",
		"jitpack.db.before-20261101.db", "jitpack.db.before-20261224.db", "jitpack.db.before-3.db",
		"jitpack.db.before-5.db",
	}
	if got := filesIn(t, filepath.Dir(dsn)); !slices.Equal(got, want) {
		t.Errorf("files = %v, want %v", got, want)
	}
}

// The list only allows deleting. One that cannot be read lists nothing and
// costs the upgrade nothing else.
func TestOpen_AnUnreadableListStillUpgradesAndPrunesNothing_NFR45(t *testing.T) {
	dsn := seedPreChain(t)
	writeFile(t, dsn+".before-1.db", "older")
	writeFile(t, dsn+".before-2.db", "older")
	if err := os.Mkdir(dsn+".snapshots", 0o700); err != nil {
		t.Fatal(err)
	}

	openAndClose(t, dsn, Options{})

	if n := itemsIn(t, snapshotName(dsn, 0)); n != 1 {
		t.Errorf("snapshot items = %d, want 1", n)
	}
	for _, level := range []int{1, 2} {
		if _, err := os.Stat(snapshotName(dsn, level)); err != nil {
			t.Errorf("level %d snapshot: %v, want nothing pruned", level, err)
		}
	}
}

// A server killed between the last step and the mark leaves its upgrade looking
// unfinished. The next start writes the mark, or the one after would protect the
// snapshot of the upgrade before it.
func TestOpen_AStartWithNothingToMigrateClosesTheLastUpgrade_NFR45(t *testing.T) {
	dsn := seedPreChain(t)
	openAndClose(t, dsn, Options{})
	record, err := os.ReadFile(dsn + ".snapshots")
	if err != nil {
		t.Fatal(err)
	}
	writeFile(t, dsn+".snapshots", strings.TrimSuffix(string(record), "migrated\n"))

	openAndClose(t, dsn, Options{})

	// The next upgrade starts at level 1 and stops halfway, at step 004.
	for _, file := range []string{dsn, dsn + "-wal", dsn + "-shm"} {
		if err := os.Remove(file); err != nil && !errors.Is(err, fs.ErrNotExist) {
			t.Fatal(err)
		}
	}
	db := seedBaselineDatabase(t, dsn)
	if err := stampBaseline(db, 0, "v0.15.0"); err != nil {
		t.Fatal(err)
	}
	if err := applyMigrations(db, migrationChain[:1]); err != nil {
		t.Fatal(err)
	}
	mustExecDB(t, db, `CREATE TABLE note_acks (in_the_way TEXT)`)
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
	if s, err := Open(dsn); err == nil {
		_ = s.Close()
		t.Fatal("Open succeeded, want step 004 to fail")
	}
	execOn(t, dsn, `DROP TABLE note_acks`)
	openAndClose(t, dsn, Options{})

	want := []string{"jitpack.db", "jitpack.db.before-1.db", "jitpack.db.before-3.db"}
	if got := filesIn(t, filepath.Dir(dsn)); !slices.Equal(got, want) {
		t.Errorf("files = %v, want %v", got, want)
	}
}

// execOn runs one statement and closes again, so that a test may then replace
// the file as an operator does, with nothing holding it open.
func execOn(t *testing.T, dsn, stmt string) {
	t.Helper()
	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		t.Fatal(err)
	}
	mustExecDB(t, db, stmt)
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
}

// failSecondStep makes migration 002 fail, so that a start stops halfway with
// step 001 applied; allowSecondStep takes the obstacle away again.
func failSecondStep(t *testing.T, dsn string) {
	t.Helper()
	execOn(t, dsn, `CREATE TABLE task_tags (in_the_way TEXT)`)
	if s, err := Open(dsn); err == nil {
		_ = s.Close()
		t.Fatal("Open succeeded, want the second step to fail")
	}
}

func allowSecondStep(t *testing.T, dsn string) {
	t.Helper()
	execOn(t, dsn, `DROP TABLE task_tags`)
}

// The snapshot from before an upgrade is the one the older release opens. It
// outlives the upgrade however many files of higher levels there are.
func TestOpen_KeepsTheSnapshotFromBeforeAnUpgradeThatFailedHalfway_NFR45(t *testing.T) {
	dsn := seedPreChain(t)
	// Left by the upgrade that was rolled back before this one.
	plantSnapshot(t, dsn, ".before-1.db", "older")

	failSecondStep(t, dsn)
	allowSecondStep(t, dsn)
	openAndClose(t, dsn, Options{})

	want := []string{"jitpack.db", "jitpack.db.before-0.db", "jitpack.db.before-1.2.db"}
	if got := filesIn(t, filepath.Dir(dsn)); !slices.Equal(got, want) {
		t.Errorf("files = %v, want %v", got, want)
	}
}

// Rolled back after a halfway failure and tried again: the snapshot from before
// the upgrade is now the second attempt's, which holds the newer data.
func TestOpen_AfterARollbackTheNewAttemptsSnapshotIsTheOneKept_NFR45(t *testing.T) {
	dsn := seedPreChain(t)
	failSecondStep(t, dsn)

	older, err := os.ReadFile(snapshotName(dsn, 0))
	if err != nil {
		t.Fatal(err)
	}
	for _, sidecar := range []string{dsn + "-wal", dsn + "-shm"} {
		if err := os.Remove(sidecar); err != nil && !errors.Is(err, fs.ErrNotExist) {
			t.Fatal(err)
		}
	}
	writeFile(t, dsn, string(older))
	allowSecondStep(t, dsn) // the snapshot holds the obstacle too
	execOn(t, dsn, `INSERT INTO items (id, name) VALUES ('i2', 'Kocher')`)

	failSecondStep(t, dsn)
	allowSecondStep(t, dsn)
	openAndClose(t, dsn, Options{})

	want := []string{"jitpack.db", "jitpack.db.before-0.2.db", "jitpack.db.before-1.db"}
	if got := filesIn(t, filepath.Dir(dsn)); !slices.Equal(got, want) {
		t.Errorf("files = %v, want %v", got, want)
	}
}
