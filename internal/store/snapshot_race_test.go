package store

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"testing"
)

// Failure path: of two runs for one target (a timer and a cron line set to the
// same minute) the one that loses leaves the winner's file alone.
func TestSnapshot_ASecondRunForTheSameTargetKeepsTheFirstCopy(t *testing.T) {
	dir := t.TempDir()
	st, err := OpenForTest(dir)
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() }) // a scratch database
	source := filepath.Join(dir, testDBName)
	target := filepath.Join(t.TempDir(), "snapshot.db")
	ctx := context.Background()

	var winner error
	loser := snapshot(ctx, source, target, func() { winner = Snapshot(ctx, source, target) })

	if winner != nil {
		t.Fatalf("the run that finished first: %v", winner)
	}
	if !errors.Is(loser, ErrSnapshotExists) {
		t.Errorf("the other run: %v, want ErrSnapshotExists", loser)
	}
	// Not opened with Open, which would create a deleted copy afresh.
	if info, err := os.Stat(target); err != nil || info.Size() == 0 {
		t.Errorf("the reported copy is not there: %v", err)
	}
}
