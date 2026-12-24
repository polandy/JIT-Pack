// migrate_snapshot_record.go keeps the list of the snapshots the server wrote,
// which is what allows it to delete one (NFR-4.5, ADR-115).

package store

import (
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"os"
	"strings"
)

// The record is a text file beside the database, only ever appended to. A line
// is either a snapshot, "<sha256> <file name>", or snapshotMigrated, which
// closes an upgrade.
const (
	snapshotRecordSuffix = ".snapshots"
	snapshotMigrated     = "migrated"
)

type snapshotRecord struct {
	// written holds, by file name, the checksums the server wrote under it.
	written map[string]map[string]bool
	// pending lists the snapshots of the upgrade that has not finished, oldest
	// first.
	pending []string
}

// wrote reports whether the file of that name with that checksum is the
// server's own. A hand-made file is not, also under a name the server used.
func (r snapshotRecord) wrote(name, sum string) bool { return r.written[name][sum] }

func readSnapshotRecord(dbPath string) (snapshotRecord, error) {
	record := snapshotRecord{written: map[string]map[string]bool{}}
	content, err := os.ReadFile(dbPath + snapshotRecordSuffix)
	if errors.Is(err, fs.ErrNotExist) {
		return record, nil
	} else if err != nil {
		return record, err
	}
	for line := range strings.Lines(string(content)) {
		line = strings.TrimSuffix(line, "\n")
		if line == snapshotMigrated {
			record.pending = nil
			continue
		}
		sum, name, ok := strings.Cut(line, " ")
		if !ok {
			continue
		}
		if record.written[name] == nil {
			record.written[name] = map[string]bool{}
		}
		record.written[name][sum] = true
		record.pending = append(record.pending, name)
	}
	return record, nil
}

// appendSnapshotRecord adds a line. A failure is logged and nothing more: a
// snapshot that is not listed is never deleted.
func appendSnapshotRecord(dbPath, line string) {
	f, err := os.OpenFile(dbPath+snapshotRecordSuffix, os.O_WRONLY|os.O_CREATE|os.O_APPEND, snapshotPerm)
	if err == nil {
		_, err = fmt.Fprintln(f, line)
		err = errors.Join(err, f.Close())
	}
	if err != nil {
		slog.Warn("the snapshot record was not written", "error", err)
	}
}

func recordSnapshot(dbPath, name, sum string) { appendSnapshotRecord(dbPath, sum+" "+name) }

// recordMigrated closes the upgrade the record still has open, if any. Every
// start at the current level calls it, so a mark that was lost to a kill is
// written by the next one.
func recordMigrated(dbPath string) {
	record, err := readSnapshotRecord(dbPath)
	if err == nil && len(record.pending) > 0 {
		appendSnapshotRecord(dbPath, snapshotMigrated)
	}
}
