package store

import (
	"context"
	"errors"
	"slices"
	"testing"
	"time"

	"jitpack/internal/sync"
)

// A2, ADR-110: superseded entries go at once, tombstones once every recent device passed them.

var retentionNow = time.Date(2026, 12, 3, 4, 0, 0, 0, time.UTC)

const (
	deviceA = "aaaaaaaa"
	deviceB = "bbbbbbbb"
)

func tripDelete(id, mutationID string, hlc sync.HLC) sync.Mutation {
	return sync.Mutation{MutationID: mutationID, Op: sync.OpDelete, Table: TableTripItems, ID: id, HLC: hlc}
}

func mustApply(t *testing.T, s *Store, m sync.Mutation) int64 {
	t.Helper()
	res, err := s.ApplyMutation(context.Background(), testTrip, testUser, m)
	if err != nil {
		t.Fatalf("ApplyMutation %s: %v", m.MutationID, err)
	}
	return res.Seq
}

func mustPrune(t *testing.T, s *Store, at time.Time) {
	t.Helper()
	if err := s.PruneChangeLog(context.Background(), at); err != nil {
		t.Fatalf("PruneChangeLog: %v", err)
	}
}

func mustRecordTripPull(t *testing.T, s *Store, device string, cursor int64, at time.Time) {
	t.Helper()
	if err := s.RecordTripPull(context.Background(), testTrip, device, cursor, at); err != nil {
		t.Fatalf("RecordTripPull: %v", err)
	}
}

func logEntries(t *testing.T, s *Store, id string) (live, tombstones int) {
	t.Helper()
	if err := s.db.QueryRow(`SELECT COALESCE(SUM(deleted = 0), 0), COALESCE(SUM(deleted = 1), 0)
	        FROM change_log WHERE entity_id = ?`, id).Scan(&live, &tombstones); err != nil {
		t.Fatalf("count change_log: %v", err)
	}
	return live, tombstones
}

func TestPruneChangeLog_DropsSupersededEntriesAndKeepsTheLatest(t *testing.T) {
	s := openTestStore(t)
	mustApply(t, s, upsert("ti-1", "m1", map[string]any{"trip_id": testTrip, "name": "Socken"}, "0000000001000-0000-aaaaaaaa"))
	mustApply(t, s, upsert("ti-1", "m2", map[string]any{"name": "Wollsocken"}, "0000000002000-0000-aaaaaaaa"))
	last := mustApply(t, s, upsert("ti-1", "m3", map[string]any{"name": "Skisocken"}, "0000000003000-0000-aaaaaaaa"))

	mustPrune(t, s, retentionNow)

	if live, _ := logEntries(t, s, "ti-1"); live != 1 {
		t.Errorf("live entries for ti-1 = %d, want only the latest", live)
	}
	page, err := s.Pull(context.Background(), testTrip, 0, 50)
	if err != nil {
		t.Fatalf("Pull: %v", err)
	}
	if len(page.Changes) != 1 || page.Changes[0].Seq != last || page.Changes[0].Row["name"] != "Skisocken" {
		t.Errorf("pull from 0 = %+v, want the latest entry with its snapshot", page.Changes)
	}
}

func TestPruneChangeLog_KeepsTombstonesWhileNoDeviceWasSeen(t *testing.T) {
	s := openTestStore(t)
	mustApply(t, s, upsert("ti-1", "m1", map[string]any{"trip_id": testTrip, "name": "Socken"}, "0000000001000-0000-aaaaaaaa"))
	mustApply(t, s, tripDelete("ti-1", "m2", "0000000002000-0000-aaaaaaaa"))

	mustPrune(t, s, retentionNow)

	if _, tombs := logEntries(t, s, "ti-1"); tombs != 1 {
		t.Errorf("tombstones = %d, want 1: with no device position nothing proves the delete was seen", tombs)
	}
}

func TestPruneChangeLog_PurgesTombstonesOnlyBelowTheSlowestRecentDevice(t *testing.T) {
	s := openTestStore(t)
	mustApply(t, s, upsert("ti-1", "m1", map[string]any{"trip_id": testTrip, "name": "Socken"}, "0000000001000-0000-aaaaaaaa"))
	first := mustApply(t, s, tripDelete("ti-1", "m2", "0000000002000-0000-aaaaaaaa"))
	mustApply(t, s, upsert("ti-2", "m3", map[string]any{"trip_id": testTrip, "name": "Mütze"}, "0000000003000-0000-aaaaaaaa"))
	second := mustApply(t, s, tripDelete("ti-2", "m4", "0000000004000-0000-aaaaaaaa"))

	mustRecordTripPull(t, s, deviceA, second, retentionNow)
	mustRecordTripPull(t, s, deviceB, first, retentionNow.Add(-DeviceRetention+time.Hour))
	mustPrune(t, s, retentionNow)

	if _, tombs := logEntries(t, s, "ti-1"); tombs != 0 {
		t.Errorf("ti-1 tombstones = %d, want 0: both recent devices pulled past it", tombs)
	}
	if _, tombs := logEntries(t, s, "ti-2"); tombs != 1 {
		t.Errorf("ti-2 tombstones = %d, want 1: device B has not pulled past it yet", tombs)
	}
}

func TestPruneChangeLog_ADeviceAwayLongerThanTheRetentionNoLongerHoldsTombstones(t *testing.T) {
	s := openTestStore(t)
	mustApply(t, s, upsert("ti-1", "m1", map[string]any{"trip_id": testTrip, "name": "Socken"}, "0000000001000-0000-aaaaaaaa"))
	del := mustApply(t, s, tripDelete("ti-1", "m2", "0000000002000-0000-aaaaaaaa"))

	mustRecordTripPull(t, s, deviceA, del, retentionNow)
	mustRecordTripPull(t, s, deviceB, del-1, retentionNow.Add(-DeviceRetention-time.Hour))
	mustPrune(t, s, retentionNow)

	if _, tombs := logEntries(t, s, "ti-1"); tombs != 0 {
		t.Errorf("tombstones = %d, want 0: device B was last seen beyond the retention", tombs)
	}
	var n int
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM pull_positions WHERE device = ?`, deviceB).Scan(&n); err != nil {
		t.Fatal(err)
	}
	if n != 0 {
		t.Errorf("device B's position survived the sweep (%d rows), want it forgotten", n)
	}
}

func TestPruneChangeLog_ForgetsTheBookkeepingOfADeletedTrip(t *testing.T) {
	s := openTestStore(t)
	mustApply(t, s, upsert("ti-1", "m1", map[string]any{"trip_id": testTrip, "name": "Socken"}, "0000000001000-0000-aaaaaaaa"))
	del := mustApply(t, s, tripDelete("ti-1", "m2", "0000000002000-0000-aaaaaaaa"))
	mustRecordTripPull(t, s, deviceA, del, retentionNow)
	if err := s.RecordMasterPull(context.Background(), deviceA, 1, retentionNow); err != nil {
		t.Fatalf("RecordMasterPull: %v", err)
	}
	mustPrune(t, s, retentionNow)
	mustExec(t, s, `DELETE FROM trips WHERE id = ?`, testTrip)

	mustPrune(t, s, retentionNow)

	var positions, horizons int
	if err := s.db.QueryRow(`SELECT (SELECT COUNT(*) FROM pull_positions WHERE feed = ?),
	        (SELECT COUNT(*) FROM feed_horizons WHERE feed = ?)`, testTrip, testTrip).Scan(&positions, &horizons); err != nil {
		t.Fatal(err)
	}
	if positions != 0 || horizons != 0 {
		t.Errorf("deleted trip keeps %d positions and %d horizons, want none", positions, horizons)
	}
	var master int
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM pull_positions WHERE feed = ''`).Scan(&master); err != nil {
		t.Fatal(err)
	}
	if master != 1 {
		t.Errorf("master positions = %d, want the device's position kept", master)
	}
}

func TestPull_RefusesACursorBelowThePurgedTombstones(t *testing.T) {
	s := openTestStore(t)
	ctx := context.Background()
	created := mustApply(t, s, upsert("ti-1", "m1", map[string]any{"trip_id": testTrip, "name": "Socken"}, "0000000001000-0000-aaaaaaaa"))
	del := mustApply(t, s, tripDelete("ti-1", "m2", "0000000002000-0000-aaaaaaaa"))
	mustRecordTripPull(t, s, deviceA, del, retentionNow)
	mustPrune(t, s, retentionNow)

	if _, err := s.Pull(ctx, testTrip, created, 50); !errors.Is(err, ErrCursorExpired) {
		t.Errorf("pull from %d = %v, want ErrCursorExpired: that device never saw the purged delete", created, err)
	}
	if _, err := s.Pull(ctx, testTrip, del, 50); err != nil {
		t.Errorf("pull from the purged delete itself = %v, want an answer: that device saw it", err)
	}
	if _, err := s.Pull(ctx, testTrip, 0, 50); err != nil {
		t.Errorf("pull from 0 = %v, want an answer: a device with nothing needs no tombstone", err)
	}
}

// purgedBelowThreeRows leaves three live rows under a purged delete and returns its seq, the horizon.
func purgedBelowThreeRows(t *testing.T, s *Store) int64 {
	t.Helper()
	mustApply(t, s, upsert("ti-1", "m1", map[string]any{"trip_id": testTrip, "name": "Zelt"}, "0000000001000-0000-aaaaaaaa"))
	mustApply(t, s, upsert("ti-2", "m2", map[string]any{"trip_id": testTrip, "name": "Kocher"}, "0000000002000-0000-aaaaaaaa"))
	mustApply(t, s, upsert("ti-3", "m3", map[string]any{"trip_id": testTrip, "name": "Lampe"}, "0000000003000-0000-aaaaaaaa"))
	mustApply(t, s, upsert("ti-4", "m4", map[string]any{"trip_id": testTrip, "name": "Seil"}, "0000000004000-0000-aaaaaaaa"))
	del := mustApply(t, s, tripDelete("ti-4", "m5", "0000000005000-0000-aaaaaaaa"))
	mustRecordTripPull(t, s, deviceA, del, retentionNow)
	mustPrune(t, s, retentionNow)
	return del
}

func changedIDs(page PullPage) []string {
	ids := make([]string, 0, len(page.Changes))
	for _, c := range page.Changes {
		ids = append(ids, c.ID)
	}
	return ids
}

func TestPull_APagedReplayFromZeroPassesThePurgeHorizon_ADR110(t *testing.T) {
	s := openTestStore(t)
	ctx := context.Background()
	purgedBelowThreeRows(t, s)
	mustApply(t, s, upsert("ti-5", "m6", map[string]any{"trip_id": testTrip, "name": "Axt"}, "0000000006000-0000-aaaaaaaa"))
	mustApply(t, s, upsert("ti-6", "m7", map[string]any{"trip_id": testTrip, "name": "Beil"}, "0000000007000-0000-aaaaaaaa"))

	first, err := s.Pull(ctx, testTrip, 0, 1)
	if err != nil {
		t.Fatalf("page 1: %v", err)
	}
	if got, want := changedIDs(first), []string{"ti-1", "ti-2", "ti-3", "ti-5"}; !slices.Equal(got, want) || !first.HasMore {
		t.Fatalf("page 1 = %v has_more %t, want %v (all below the horizon plus one) and more", got, first.HasMore, want)
	}
	second, err := s.Pull(ctx, testTrip, first.NextCursor, 1)
	if err != nil {
		t.Fatalf("page 2 from %d: %v", first.NextCursor, err)
	}
	if got, want := changedIDs(second), []string{"ti-6"}; !slices.Equal(got, want) || second.HasMore {
		t.Errorf("page 2 = %v has_more %t, want %v and no more", got, second.HasMore, want)
	}
}

func TestPull_AReplayEndingAtThePurgedHeadHandsOutTheHorizon_ADR110(t *testing.T) {
	s := openTestStore(t)
	ctx := context.Background()
	horizon := purgedBelowThreeRows(t, s)

	page, err := s.Pull(ctx, testTrip, 0, 1)
	if err != nil {
		t.Fatalf("replay: %v", err)
	}
	if len(page.Changes) != 3 || page.HasMore || page.NextCursor != horizon {
		t.Fatalf("replay = %v has_more %t next %d, want three rows, no more, next %d",
			changedIDs(page), page.HasMore, page.NextCursor, horizon)
	}
	if _, err := s.Pull(ctx, testTrip, page.NextCursor, 1); err != nil {
		t.Errorf("pull from the replay's cursor = %v, want an answer", err)
	}
}

func TestPullMaster_RefusesACursorBelowThePurgedTombstones(t *testing.T) {
	s := openTestStore(t)
	ctx := context.Background()
	// Below the master feed's horizon to be, and a position of the trip's own feed.
	tripSeq := mustApply(t, s, upsert("ti-1", "m1", map[string]any{"trip_id": testTrip, "name": "Zelt"}, "0000000000500-0000-aaaaaaaa"))
	created := applyMaster(t, s, testUser, masterMut(sync.OpInsert, TableItems, "item-1", "mm1",
		map[string]any{"name": "Zelt"}, "0000000001000-0000-aaaaaaaa"))
	del := applyMaster(t, s, testUser, masterMut(sync.OpDelete, TableItems, "item-1", "mm2",
		nil, "0000000002000-0000-aaaaaaaa"))
	if err := s.RecordMasterPull(ctx, deviceA, del.Seq, retentionNow); err != nil {
		t.Fatalf("RecordMasterPull: %v", err)
	}
	mustPrune(t, s, retentionNow)

	if _, err := s.PullMaster(ctx, testUser, created.Seq, 50); !errors.Is(err, ErrCursorExpired) {
		t.Errorf("master pull from %d = %v, want ErrCursorExpired", created.Seq, err)
	}
	if _, err := s.Pull(ctx, testTrip, tripSeq, 50); err != nil {
		t.Errorf("trip pull = %v, want an answer: the master feed's purge says nothing about a trip's", err)
	}
}

func TestPull_RefusesACursorBeyondTheFeedsHead(t *testing.T) {
	ctx := context.Background()
	t.Run("trip feed", func(t *testing.T) {
		s := openTestStore(t)
		head := mustApply(t, s, upsert("ti-1", "m1", map[string]any{"trip_id": testTrip, "name": "Zelt"}, "0000000001000-0000-aaaaaaaa"))
		if page, err := s.Pull(ctx, testTrip, head+1, 50); !errors.Is(err, ErrCursorExpired) {
			t.Errorf("pull past the head = %+v, %v; want ErrCursorExpired", page, err)
		}
	})
	t.Run("master feed", func(t *testing.T) {
		s := openTestStore(t)
		head := applyMaster(t, s, testUser, masterMut(sync.OpInsert, TableItems, "item-1", "mm1",
			map[string]any{"name": "Zelt"}, "0000000001000-0000-aaaaaaaa")).Seq
		// A later trip write must not lift the master feed's head.
		mustApply(t, s, upsert("ti-1", "m1", map[string]any{"trip_id": testTrip, "name": "Zelt"}, "0000000002000-0000-aaaaaaaa"))
		if page, err := s.PullMaster(ctx, testUser, head+1, 50); !errors.Is(err, ErrCursorExpired) {
			t.Errorf("master pull past the head = %+v, %v; want ErrCursorExpired", page, err)
		}
	})
}

func TestPull_ServesACursorAtTheFeedsHead(t *testing.T) {
	ctx := context.Background()
	wantEmptyAt := func(t *testing.T, page PullPage, err error, cursor int64) {
		t.Helper()
		if err != nil || len(page.Changes) != 0 || page.HasMore || page.NextCursor != cursor {
			t.Errorf("pull from %d = %+v, %v; want an empty last page at the same cursor", cursor, page, err)
		}
	}
	t.Run("exactly at the head", func(t *testing.T) {
		s := openTestStore(t)
		head := mustApply(t, s, upsert("ti-1", "m1", map[string]any{"trip_id": testTrip, "name": "Zelt"}, "0000000001000-0000-aaaaaaaa"))
		page, err := s.Pull(ctx, testTrip, head, 50)
		wantEmptyAt(t, page, err, head)
	})
	t.Run("empty feed from 0", func(t *testing.T) {
		s := openTestStore(t)
		page, err := s.Pull(ctx, testTrip, 0, 50)
		wantEmptyAt(t, page, err, 0)
		page, err = s.PullMaster(ctx, testUser, 0, 50)
		wantEmptyAt(t, page, err, 0)
	})
	t.Run("fully purged feed at purged_through", func(t *testing.T) {
		s := openTestStore(t)
		mustApply(t, s, upsert("ti-1", "m1", map[string]any{"trip_id": testTrip, "name": "Zelt"}, "0000000001000-0000-aaaaaaaa"))
		del := mustApply(t, s, tripDelete("ti-1", "m2", "0000000002000-0000-aaaaaaaa"))
		mustRecordTripPull(t, s, deviceA, del, retentionNow)
		mustPrune(t, s, retentionNow)
		if live, tombs := logEntries(t, s, "ti-1"); live+tombs != 0 {
			t.Fatalf("entries left = %d live, %d tombstones; want a fully purged feed", live, tombs)
		}
		page, err := s.Pull(ctx, testTrip, del, 50)
		wantEmptyAt(t, page, err, del)
	})
}
