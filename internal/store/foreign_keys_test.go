package store

import (
	"testing"
)

// SQLite's foreign_keys pragma is per connection and defaults to off.
// Executing it once after connecting holds only as long as that one pooled
// connection does: database/sql discards a connection it
// finds broken and dials a replacement, and the replacement would enforce
// nothing. Every REFERENCES clause in schema.sql rests on this.
func TestOpen_ForeignKeysSurviveANewPooledConnection(t *testing.T) {
	s := openTestStore(t)

	// Deterministic seam instead of hoping for a reconnect: with no idle
	// connections allowed, the pool closes each connection when it is
	// released, so the query below necessarily runs on a fresh one.
	s.db.SetMaxIdleConns(0)

	var on int
	if err := s.db.QueryRow(`PRAGMA foreign_keys`).Scan(&on); err != nil {
		t.Fatalf("read foreign_keys pragma: %v", err)
	}
	if on != 1 {
		t.Errorf("foreign_keys = %d on a fresh connection, want 1", on)
	}

	_, err := s.db.Exec(`INSERT INTO trip_items (id, trip_id, name) VALUES ('x', 'no-such-trip', 'Ghost')`)
	if err == nil {
		t.Fatal("a row referencing a missing trip was accepted on a fresh connection")
	}
}

func TestWithConnectionPragmas_AppendsToADSNThatAlreadyCarriesParameters(t *testing.T) {
	for _, tc := range []struct {
		name, dsn, want string
	}{
		{"bare path", "/tmp/jitpack.db", "/tmp/jitpack.db?" + connectionPragmas},
		{"existing query", "file:/tmp/jitpack.db?_txlock=immediate",
			"file:/tmp/jitpack.db?_txlock=immediate&" + connectionPragmas},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := withConnectionPragmas(tc.dsn); got != tc.want {
				t.Errorf("withConnectionPragmas(%q) = %q, want %q", tc.dsn, got, tc.want)
			}
		})
	}
}

// C9(d): a writer that finds the file locked waits for it instead of failing at once with SQLITE_BUSY.
func TestOpen_EveryConnectionWaitsFiveSecondsForALock(t *testing.T) {
	s := openTestStore(t)
	s.db.SetMaxIdleConns(0)

	var ms int
	if err := s.db.QueryRow(`PRAGMA busy_timeout`).Scan(&ms); err != nil {
		t.Fatalf("read busy_timeout pragma: %v", err)
	}
	if ms != 5000 {
		t.Errorf("busy_timeout = %d ms on a fresh connection, want 5000", ms)
	}
}
