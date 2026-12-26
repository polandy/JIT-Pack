package notify

import (
	"context"
	"testing"

	"jitpack/internal/store"
)

// FR-6.2 / ADR-058: a takeover tells the person the row was taken from — and
// only while they are a member of the trip; a lock left behind by someone
// removed from it reaches nobody outside.
func TestLockTaken_FR6_2_NotifiesTheHolderOnlyWhileAMember(t *testing.T) {
	st, err := store.OpenForTest(t.TempDir())
	if err != nil {
		t.Fatalf("store.OpenForTest: %v", err)
	}
	t.Cleanup(func() { st.Close() })
	for _, q := range []string{
		`INSERT INTO users (id, oidc_subject, display_name) VALUES ('u-taker', 'taker', 'Andy'), ('u-holder', 'holder', 'Sarah'), ('u-removed', 'removed', 'Max')`,
		`INSERT INTO trips (id, name, year) VALUES ('trip-1', 'Samedan', 2026)`,
		`INSERT INTO trip_members (trip_id, user_id, role) VALUES ('trip-1', 'u-taker', 'owner'), ('trip-1', 'u-holder', 'editor')`,
	} {
		if _, err := st.DB().Exec(q); err != nil {
			t.Fatalf("seed %q: %v", q, err)
		}
	}
	n := New(st, nopPinger{}, Options{})
	ctx := context.Background()
	count := func(userID string) int {
		t.Helper()
		if err := n.Wait(ctx); err != nil {
			t.Fatal(err)
		}
		list, err := st.ListNotifications(ctx, userID, false, 50)
		if err != nil {
			t.Fatal(err)
		}
		return len(list)
	}

	n.LockTaken(ctx, store.LockEvent{TripID: "trip-1", TripItemID: "ti-1", ItemName: "Zelt", FromUserID: "u-holder", ToUserID: "u-taker"})
	if got := count("u-holder"); got != 1 {
		t.Fatalf("member holder: %d notifications, want 1", got)
	}
	n.LockTaken(ctx, store.LockEvent{TripID: "trip-1", TripItemID: "ti-1", ItemName: "Zelt", FromUserID: "u-removed", ToUserID: "u-taker"})
	if got := count("u-removed"); got != 0 {
		t.Errorf("holder outside the trip: %d notifications, want 0", got)
	}
}
