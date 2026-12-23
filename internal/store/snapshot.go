// snapshot.go copies the live database file for a backup (NFR-4.5).

package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io/fs"
	"net/url"
	"os"
	"path/filepath"
)

// ErrSnapshotExists reports a snapshot target that is already there.
var ErrSnapshotExists = errors.New("store: snapshot target already exists")

// ErrNoDatabase reports a snapshot source that is not there.
var ErrNoDatabase = errors.New("store: no database")

// snapshotDirPerm is the mode of a target directory Snapshot has to create:
// what lands in it holds every account and session.
const snapshotDirPerm = 0o700

// Snapshot writes a consistent, self-contained copy of the database at dbPath
// to target, while another process may be writing to it. A missing target
// directory is created; an existing target is never overwritten.
//
// It deliberately does not go through Open, which would migrate the live file
// whenever the binary taking the backup is newer than the one serving it.
func Snapshot(ctx context.Context, dbPath, target string) error {
	return snapshot(ctx, dbPath, target, func() {})
}

// snapshot is Snapshot with a seam just before the target is written, where a
// test lets a second run finish first.
func snapshot(ctx context.Context, dbPath, target string, beforeWrite func()) (err error) {
	if _, err := os.Stat(dbPath); errors.Is(err, fs.ErrNotExist) {
		return fmt.Errorf("%w at %s", ErrNoDatabase, dbPath)
	} else if err != nil {
		return fmt.Errorf("database %s: %w", dbPath, err)
	}
	// Checked here because VACUUM INTO accepts an existing empty file.
	if _, err := os.Lstat(target); err == nil {
		return fmt.Errorf("%w: %s", ErrSnapshotExists, target)
	} else if !errors.Is(err, fs.ErrNotExist) {
		return fmt.Errorf("target %s: %w", target, err)
	}
	if err := os.MkdirAll(filepath.Dir(target), snapshotDirPerm); err != nil {
		return fmt.Errorf("target directory: %w", err)
	}

	dsn, err := readOnlyDSN(dbPath)
	if err != nil {
		return err
	}
	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return fmt.Errorf("open %s: %w", dbPath, err)
	}
	defer func() { err = errors.Join(err, db.Close()) }()

	beforeWrite()
	if _, err := db.ExecContext(ctx, `VACUUM INTO ?`, target); err != nil {
		// The target did not exist a moment ago, so what is there now is this
		// attempt's partial copy.
		if rmErr := os.Remove(target); rmErr != nil && !errors.Is(rmErr, fs.ErrNotExist) {
			err = errors.Join(err, rmErr)
		}
		return fmt.Errorf("snapshot %s to %s: %w", dbPath, target, err)
	}
	return nil
}

// readOnlyDSN is dbPath as a URI, the only form in which SQLite takes
// mode=ro; escaping keeps a '?' or '#' in the path part of the path.
func readOnlyDSN(dbPath string) (string, error) {
	abs, err := filepath.Abs(dbPath)
	if err != nil {
		return "", fmt.Errorf("resolve %s: %w", dbPath, err)
	}
	u := url.URL{Scheme: "file", Path: filepath.ToSlash(abs), RawQuery: "mode=ro&_pragma=busy_timeout(5000)"}
	return u.String(), nil
}
