// migrate_snapshot.go writes the snapshot a start takes before it migrates
// (NFR-4.5), and thins out the older ones.

package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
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
// it holds. It is written under the partial suffix and renamed once complete,
// so that a killed run leaves nothing that reads as a snapshot.
const (
	snapshotInfix   = ".before-"
	snapshotSuffix  = ".db"
	snapshotPartial = ".partial"
)

// snapshotsKept is how many of a database's snapshots outlive a successful
// migration (ADR-115).
const snapshotsKept = 2

// snapshotBeforeMigration copies the database, which stands at level, beside
// itself and returns the database's path and the snapshot's. A snapshot of
// that name is kept as it is. An in-memory database has no file: both paths
// come back empty.
func snapshotBeforeMigration(db *sql.DB, level int) (dbPath, target string, err error) {
	// SQLite's own answer, which holds for every form a DSN can take.
	if err := db.QueryRow(`SELECT file FROM pragma_database_list WHERE name = 'main'`).Scan(&dbPath); err != nil {
		return "", "", fmt.Errorf("%w: locate the database: %w", ErrMigrationSnapshot, err)
	}
	if dbPath == "" {
		return "", "", nil
	}
	target = dbPath + snapshotInfix + strconv.Itoa(level) + snapshotSuffix
	if err := writeSnapshot(dbPath, target); err != nil {
		return "", "", fmt.Errorf("%w of %s at schema level %d: %w", ErrMigrationSnapshot, dbPath, level, err)
	}
	return dbPath, target, nil
}

func writeSnapshot(dbPath, target string) error {
	switch info, err := os.Lstat(target); {
	case err == nil && info.Mode().IsRegular():
		slog.Warn("a snapshot of this name exists and is kept; the database is not copied again", "snapshot", target)
		return nil
	case err == nil:
		return fmt.Errorf("%s is not a file", target)
	case !errors.Is(err, fs.ErrNotExist):
		return err
	}
	partial := target + snapshotPartial
	if err := os.Remove(partial); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	if err := Snapshot(context.Background(), dbPath, partial); err != nil {
		return err
	}
	if err := os.Rename(partial, target); err != nil {
		return err
	}
	slog.Info("snapshot written before the migration", "snapshot", target)
	return nil
}

// pruneSnapshots removes dbPath's older snapshots, keeping snapshotsKept of
// them: current, whatever its level, and then the highest levels. It is called
// once the migration has succeeded, so a failure here is logged and does not
// stop the start.
func pruneSnapshots(dbPath, current string) {
	entries, err := os.ReadDir(filepath.Dir(dbPath))
	if err != nil {
		slog.Warn("older snapshots not removed", "error", err)
		return
	}
	prefix := filepath.Base(dbPath) + snapshotInfix
	var levels []uint64
	for _, e := range entries {
		digits, ok := strings.CutPrefix(e.Name(), prefix)
		if !ok || !e.Type().IsRegular() || e.Name() == filepath.Base(current) {
			continue
		}
		digits, ok = strings.CutSuffix(digits, snapshotSuffix)
		if level, err := strconv.ParseUint(digits, 10, 32); ok && err == nil {
			levels = append(levels, level)
		}
	}
	slices.Sort(levels)
	for _, level := range levels[:max(0, len(levels)-(snapshotsKept-1))] {
		old := dbPath + snapshotInfix + strconv.FormatUint(level, 10) + snapshotSuffix
		if err := os.Remove(old); err != nil {
			slog.Warn("older snapshot not removed", "snapshot", old, "error", err)
			continue
		}
		slog.Info("older snapshot removed", "snapshot", old)
	}
}
