package api

// C9f and A2: the daily sweeps run on start and on every tick — expired sessions and the change feed's retention.

import (
	"context"
	"testing"
	"time"

	"jitpack/internal/store"
)

func TestSweepSessions_RemovesExpiredSessionsOnStartAndOnEveryTick(t *testing.T) {
	st, err := store.OpenForTest(t.TempDir())
	if err != nil {
		t.Fatalf("store.OpenForTest: %v", err)
	}
	t.Cleanup(func() { st.Close() })
	now := time.Date(2026, 12, 3, 4, 0, 0, 0, time.UTC)
	s := New(st, []byte("secret"), Options{})
	s.now = func() time.Time { return now }
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	if _, err := st.DB().Exec(`INSERT INTO users (id, oidc_subject, display_name) VALUES ('user-anna', 'auth|anna', 'Anna')`); err != nil {
		t.Fatalf("seed user: %v", err)
	}
	expire := func(hash string) {
		t.Helper()
		if _, err := st.DB().Exec(`INSERT INTO sessions (id, user_id, refresh_hash, expires_at) VALUES (?, ?, ?, ?)`,
			hash, "user-anna", hash, now.Add(-time.Hour).Format(time.RFC3339)); err != nil {
			t.Fatalf("seed session: %v", err)
		}
	}
	count := func() int {
		t.Helper()
		var n int
		if err := st.DB().QueryRow(`SELECT COUNT(*) FROM sessions`).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}

	expire("before-start")
	tick := make(chan time.Time)
	done := make(chan struct{})
	go func() { s.sweepDaily(ctx, tick); close(done) }()

	tick <- now // received only once the start-up sweep has run
	if n := count(); n != 0 {
		t.Errorf("sessions after the start-up sweep = %d, want 0", n)
	}
	expire("after-start")
	tick <- now
	tick <- now // received only once the previous tick's sweep has run
	if n := count(); n != 0 {
		t.Errorf("sessions after a tick = %d, want 0", n)
	}
	cancel()
	<-done
}

func TestSweepDaily_AppliesTheChangeLogRetention(t *testing.T) {
	st, err := store.OpenForTest(t.TempDir())
	if err != nil {
		t.Fatalf("store.OpenForTest: %v", err)
	}
	t.Cleanup(func() { st.Close() })
	now := time.Date(2026, 12, 3, 4, 0, 0, 0, time.UTC)
	s := New(st, []byte("secret"), Options{})
	s.now = func() time.Time { return now }
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	for _, hlc := range []string{"0000000001000-0000-aaaaaaaa", "0000000002000-0000-aaaaaaaa"} {
		if _, err := st.DB().Exec(`INSERT INTO change_log (trip_id, entity_table, entity_id, deleted, hlc)
		        VALUES (NULL, 'items', 'item-1', 0, ?)`, hlc); err != nil {
			t.Fatalf("seed change_log: %v", err)
		}
	}

	tick := make(chan time.Time)
	done := make(chan struct{})
	go func() { s.sweepDaily(ctx, tick); close(done) }()
	tick <- now // received only once the start-up sweep has run

	var n int
	if err := st.DB().QueryRow(`SELECT COUNT(*) FROM change_log WHERE entity_id = 'item-1'`).Scan(&n); err != nil {
		t.Fatal(err)
	}
	if n != 1 {
		t.Errorf("entries for item-1 after the sweep = %d, want the superseded one gone", n)
	}
	cancel()
	<-done
}
