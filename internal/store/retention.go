// retention.go keeps the change feed bounded (A2, ADR-110).

package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"
)

// ErrCursorExpired reports a pull below the feed's purged tombstones or beyond its head; the device
// must pull from 0.
var ErrCursorExpired = errors.New("cursor expired")

// DeviceRetention is how long a device that stopped pulling still holds its feeds' tombstones back.
const DeviceRetention = 90 * 24 * time.Hour

// masterFeedKey names the master feed in the tables keyed by feed.
const masterFeedKey = ""

// key is the feed's name in pull_positions and feed_horizons.
func (f feed) key() string {
	if id, ok := f.tripID.(string); ok {
		return id
	}
	return masterFeedKey
}

// feedOfKey is the inverse of feed.key.
func feedOfKey(key string) feed {
	if key == masterFeedKey {
		return masterFeed
	}
	return tripFeed(key)
}

// RecordTripPull remembers that device pulled a trip's feed up to cursor at at.
func (s *Store) RecordTripPull(ctx context.Context, tripID, device string, cursor int64, at time.Time) error {
	return s.recordPull(ctx, tripFeed(tripID), device, cursor, at)
}

// RecordMasterPull remembers that device pulled the master feed up to cursor at at.
func (s *Store) RecordMasterPull(ctx context.Context, device string, cursor int64, at time.Time) error {
	return s.recordPull(ctx, masterFeed, device, cursor, at)
}

func (s *Store) recordPull(ctx context.Context, f feed, device string, cursor int64, at time.Time) error {
	if _, err := s.db.ExecContext(ctx,
		`INSERT INTO pull_positions (feed, device, cursor, seen_at) VALUES (?, ?, ?, ?)
		 ON CONFLICT (feed, device) DO UPDATE SET cursor = excluded.cursor, seen_at = excluded.seen_at`,
		f.key(), device, cursor, at.UTC().Format(time.RFC3339)); err != nil {
		return fmt.Errorf("record pull position: %w", err)
	}
	return nil
}

// horizon reads the seq of f's newest purged tombstone, how many entries are left up to it and the
// feed's head, the highest seq it ever still accounts for. The first two are 0 when nothing was purged.
func (s *Store) horizon(ctx context.Context, f feed) (purged int64, below int, head int64, err error) {
	where, args := f.where()
	// One statement, so a concurrent sweep cannot move the head's last entry between the reads.
	params := append(append(append([]any{}, args...), args...), f.key())
	err = s.db.QueryRowContext(ctx,
		`SELECT h.purged,
		        (SELECT COUNT(*) FROM change_log WHERE `+where+` AND seq <= h.purged),
		        MAX(h.purged, (SELECT COALESCE(MAX(seq), 0) FROM change_log WHERE `+where+`))
		 FROM (SELECT COALESCE((SELECT purged_through FROM feed_horizons WHERE feed = ?), 0) AS purged) AS h`,
		params...).Scan(&purged, &below, &head)
	if err != nil {
		return 0, 0, 0, fmt.Errorf("feed horizon: %w", err)
	}
	return purged, below, head, nil
}

// PruneChangeLog drops superseded entries and purges each feed's tombstones below its slowest recent device.
func (s *Store) PruneChangeLog(ctx context.Context, now time.Time) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin prune: %w", err)
	}
	defer tx.Rollback() //nolint:errcheck // a no-op after Commit

	cutoff := now.Add(-DeviceRetention).UTC().Format(time.RFC3339)
	if _, err := tx.ExecContext(ctx, `DELETE FROM pull_positions WHERE seen_at < ?`, cutoff); err != nil {
		return fmt.Errorf("forget stale devices: %w", err)
	}
	// A deleted trip took its change_log entries with it (ON DELETE CASCADE); its bookkeeping follows.
	for _, table := range []string{"pull_positions", "feed_horizons"} {
		if _, err := tx.ExecContext(ctx, `DELETE FROM `+table+
			` WHERE feed <> ? AND feed NOT IN (SELECT id FROM trips)`, masterFeedKey); err != nil {
			return fmt.Errorf("forget deleted trips in %s: %w", table, err)
		}
	}
	// A tombstone stays even when superseded: it is the delete's clock (tombstoneHLC).
	if _, err := tx.ExecContext(ctx,
		`DELETE FROM change_log WHERE deleted = 0 AND seq NOT IN
		 (SELECT MAX(seq) FROM change_log GROUP BY trip_id, entity_table, entity_id)`); err != nil {
		return fmt.Errorf("prune superseded entries: %w", err)
	}

	horizons, err := feedHorizons(ctx, tx)
	if err != nil {
		return err
	}
	for key, horizon := range horizons {
		if err := purgeTombstones(ctx, tx, feedOfKey(key), horizon); err != nil {
			return err
		}
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit prune: %w", err)
	}
	return nil
}

// feedHorizons is the lowest recorded cursor per feed, below which every remembered device has read.
func feedHorizons(ctx context.Context, tx *sql.Tx) (map[string]int64, error) {
	rows, err := tx.QueryContext(ctx, `SELECT feed, MIN(cursor) FROM pull_positions GROUP BY feed`)
	if err != nil {
		return nil, fmt.Errorf("read pull positions: %w", err)
	}
	defer rows.Close()
	out := map[string]int64{}
	for rows.Next() {
		var key string
		var horizon int64
		if err := rows.Scan(&key, &horizon); err != nil {
			return nil, fmt.Errorf("scan pull position: %w", err)
		}
		out[key] = horizon
	}
	return out, rows.Err()
}

// purgeTombstones deletes f's tombstones at or below horizon and raises its purged_through.
func purgeTombstones(ctx context.Context, tx *sql.Tx, f feed, horizon int64) error {
	where, args := f.where()
	args = append(args, horizon)
	var purged sql.NullInt64
	if err := tx.QueryRowContext(ctx,
		`SELECT MAX(seq) FROM change_log WHERE `+where+` AND deleted = 1 AND seq <= ?`,
		args...).Scan(&purged); err != nil {
		return fmt.Errorf("find purgeable tombstones: %w", err)
	}
	if !purged.Valid {
		return nil
	}
	if _, err := tx.ExecContext(ctx,
		`DELETE FROM change_log WHERE `+where+` AND deleted = 1 AND seq <= ?`, args...); err != nil {
		return fmt.Errorf("purge tombstones: %w", err)
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO feed_horizons (feed, purged_through) VALUES (?, ?)
		 ON CONFLICT (feed) DO UPDATE SET purged_through = MAX(purged_through, excluded.purged_through)`,
		f.key(), purged.Int64); err != nil {
		return fmt.Errorf("record feed horizon: %w", err)
	}
	return nil
}
