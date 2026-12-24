// migrate_snapshot.go writes the snapshot a start takes before it migrates
// (NFR-4.5), and thins out the older ones.

package store

import (
	"cmp"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
)

// ErrMigrationSnapshot reports that the snapshot a migration is preceded by
// could not be written, so nothing was migrated.
var ErrMigrationSnapshot = errors.New("store: no snapshot before the migration")

// A snapshot is <database>.before-<level>.db, <level> being the schema level
// it holds; further copies of one level are <database>.before-<level>.<n>.db. It is written under the partial suffix and renamed once complete,
// so that a killed run leaves nothing that reads as a snapshot.
const (
	snapshotInfix   = ".before-"
	snapshotSuffix  = ".db"
	snapshotPartial = ".partial"
)

// snapshotsKept is how many of a database's snapshots outlive a successful
// migration (ADR-115).
const snapshotsKept = 2

// databaseFile is the path of the database's file, empty for one in memory. It
// is SQLite's own answer, which holds for every form a DSN can take.
func databaseFile(db *sql.DB) (path string, err error) {
	if err := db.QueryRow(`SELECT file FROM pragma_database_list WHERE name = 'main'`).Scan(&path); err != nil {
		return "", fmt.Errorf("%w: locate the database: %w", ErrMigrationSnapshot, err)
	}
	return path, nil
}

// snapshotBeforeMigration copies the database at dbPath, which stands at level,
// beside itself and returns the snapshot's path.
func snapshotBeforeMigration(dbPath string, level int) (string, error) {
	target, err := writeSnapshot(dbPath, level)
	if err != nil {
		return "", fmt.Errorf("%w of %s at schema level %d: %w", ErrMigrationSnapshot, dbPath, level, err)
	}
	return target, nil
}

// snapshotFile is one directory entry named as a snapshot of a database.
type snapshotFile struct {
	name  string // the entry's name, which is what gets removed
	level int
	seq   int // 1 for the unnumbered name; higher is newer
	mode  fs.FileMode
}

// snapshotName is the path of a level's snapshot number seq. The first one
// carries no number.
func snapshotPath(dbPath string, level, seq int) string {
	name := dbPath + snapshotInfix + strconv.Itoa(level)
	if seq > 1 {
		name += "." + strconv.Itoa(seq)
	}
	return name + snapshotSuffix
}

// listSnapshots returns the entries beside dbPath that carry a name
// snapshotPath builds. Anything else, "before-012" included, is not ours.
func listSnapshots(dbPath string) ([]snapshotFile, error) {
	entries, err := os.ReadDir(filepath.Dir(dbPath))
	if err != nil {
		return nil, err
	}
	prefix := filepath.Base(dbPath) + snapshotInfix
	var found []snapshotFile
	for _, e := range entries {
		middle, hasPrefix := strings.CutPrefix(e.Name(), prefix)
		middle, hasSuffix := strings.CutSuffix(middle, snapshotSuffix)
		if !hasPrefix || !hasSuffix {
			continue
		}
		digits, number, numbered := strings.Cut(middle, ".")
		level, err := strconv.Atoi(digits)
		if err != nil {
			continue
		}
		seq := 1
		if numbered {
			if seq, err = strconv.Atoi(number); err != nil {
				continue
			}
		}
		if filepath.Base(snapshotPath(dbPath, level, seq)) != e.Name() {
			continue
		}
		found = append(found, snapshotFile{name: e.Name(), level: level, seq: seq, mode: e.Type()})
	}
	return found, nil
}

// writeSnapshot returns the path of a snapshot that holds dbPath's data as it
// is now. The data is always copied first: only the content says whether an
// existing file of the level holds it, and a restart on unchanged data then
// adds no file. A file that differs is kept, and the copy takes the next number.
func writeSnapshot(dbPath string, level int) (path string, err error) {
	partial := snapshotPath(dbPath, level, 1) + snapshotPartial
	if err := os.Remove(partial); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return "", err
	}
	if err := Snapshot(context.Background(), dbPath, partial); err != nil {
		return "", err
	}
	// Renamed or not needed, the partial file does not outlive the call.
	defer func() {
		if rmErr := os.Remove(partial); rmErr != nil && !errors.Is(rmErr, fs.ErrNotExist) {
			err = errors.Join(err, rmErr)
		}
	}()
	sum, err := fileSum(partial)
	if err != nil {
		return "", err
	}
	existing, err := listSnapshots(dbPath)
	if err != nil {
		return "", err
	}
	// The record only allows deleting, so losing it must not cost the start:
	// what cannot be read lists nothing.
	record, err := readSnapshotRecord(dbPath)
	if err != nil {
		slog.Warn("the snapshot record cannot be read; nothing is listed", "error", err)
	}
	next := 1
	for _, f := range existing {
		if f.level != level {
			continue
		}
		kept := filepath.Join(filepath.Dir(dbPath), f.name)
		if !f.mode.IsRegular() {
			return "", fmt.Errorf("%s is not a file", kept)
		}
		keptSum, err := fileSum(kept)
		if err != nil {
			return "", err
		}
		if keptSum == sum {
			// Listed again only if it is ours already: an identical file of
			// somebody else's stays theirs.
			if record.wrote(f.name, sum) {
				recordSnapshot(dbPath, f.name, sum)
			}
			slog.Info("a snapshot of this data exists already", "snapshot", kept)
			return kept, nil
		}
		next = max(next, f.seq+1)
	}
	target := snapshotPath(dbPath, level, next)
	if err := os.Rename(partial, target); err != nil {
		return "", err
	}
	recordSnapshot(dbPath, filepath.Base(target), sum)
	slog.Info("snapshot written before the migration", "snapshot", target)
	return target, nil
}

func fileSum(path string) (sum string, err error) {
	f, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer func() { err = errors.Join(err, f.Close()) }()
	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return "", err
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

// pruneSnapshots removes dbPath's older snapshots. It deletes only what the
// record says the server wrote and still holds what it wrote. It keeps current,
// the snapshot from before this upgrade, and up to snapshotsKept the highest
// levels and, within one, the highest numbers. It is called once the migration
// has succeeded, so a failure here is logged and does not stop the start.
func pruneSnapshots(dbPath, current string) {
	found, err := listSnapshots(dbPath)
	if err != nil {
		slog.Warn("older snapshots not removed", "error", err)
		return
	}
	record, err := readSnapshotRecord(dbPath)
	if err != nil {
		slog.Warn("older snapshots not removed", "error", err)
		return
	}
	keep := map[string]bool{filepath.Base(current): true}
	if before := beforeUpgrade(record.pending, found); before != "" {
		keep[before] = true
	}
	slices.SortFunc(found, func(a, b snapshotFile) int {
		return cmp.Or(cmp.Compare(b.level, a.level), cmp.Compare(b.seq, a.seq))
	})
	for _, f := range found {
		if keep[f.name] || !f.mode.IsRegular() {
			continue
		}
		old := filepath.Join(filepath.Dir(dbPath), f.name)
		sum, err := fileSum(old)
		if err != nil {
			slog.Warn("older snapshot not removed", "snapshot", old, "error", err)
			continue
		}
		switch {
		case !record.wrote(f.name, sum):
		case len(keep) < snapshotsKept:
			keep[f.name] = true
		default:
			if err := os.Remove(old); err != nil {
				slog.Warn("older snapshot not removed", "snapshot", old, "error", err)
				continue
			}
			slog.Info("older snapshot removed", "snapshot", old)
		}
	}
}

// beforeUpgrade names the snapshot taken before the unfinished upgrade began.
// A later one of a higher level is a half-upgraded database, which the older
// release refuses; one at the same level or below means the database was rolled
// back and the upgrade began again.
func beforeUpgrade(pending []string, found []snapshotFile) string {
	levels := map[string]int{}
	for _, f := range found {
		levels[f.name] = f.level
	}
	before := ""
	for _, name := range pending {
		level, exists := levels[name]
		if exists && (before == "" || level <= levels[before]) {
			before = name
		}
	}
	return before
}
