package store

import (
	"context"
	"testing"

	"jitpack/internal/sync"
)

// aliveAfter maps every row a pull page offers alive, by table and id.
func aliveAfter(page PullPage) map[string]bool {
	alive := map[string]bool{}
	for _, c := range page.Changes {
		if !c.Deleted {
			alive[c.Table+"/"+c.ID] = true
		}
	}
	return alive
}

func TestPull_AfterADeleteThatLost_OffersTheRowAndItsChildren_NFR42a(t *testing.T) {
	cases := []struct {
		name          string
		table, id     string
		seed          []sync.Mutation
		want          []string
		renamedColumn string
	}{
		{
			name: "an excursion with a line", table: TableExcursions, id: "ex-1", renamedColumn: "name",
			seed: []sync.Mutation{
				{Table: TableExcursions, ID: "ex-1", Fields: map[string]any{
					"trip_id": testTrip, "name": "Wanderung", "starts_on": "2026-07-14", "ends_on": "2026-07-14"}},
				{Table: TableExcursionItems, ID: "exi-1", Fields: map[string]any{
					"trip_id": testTrip, "excursion_id": "ex-1", "name": "Trinkflasche"}},
			},
			want: []string{"excursions/ex-1", "excursion_items/exi-1"},
		},
		{
			name: "a packing row with a note", table: TableTripItems, id: "ti-1", renamedColumn: "name",
			seed: []sync.Mutation{
				{Table: TableTripItems, ID: "ti-1", Fields: map[string]any{"trip_id": testTrip, "name": "Zelt"}},
				{Table: TableComments, ID: "c-1", Fields: map[string]any{
					"trip_id": testTrip, "trip_item_id": "ti-1", "body": "Heringe fehlen"}},
			},
			want: []string{"trip_items/ti-1", "comments/c-1"},
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			s := openTestStore(t)
			for i, m := range tc.seed {
				m.MutationID, m.Op = "seed-"+m.ID, sync.OpInsert
				m.HLC = sync.HLC([]string{"0000000001000-0000-aaaaaaaa", "0000000001001-0000-aaaaaaaa"}[i])
				s.mustApply(t, testTrip, m)
			}
			caughtUp := pullAfter(t, s, testTrip, 0).NextCursor

			rename := upsert(tc.id, "rename", map[string]any{tc.renamedColumn: "Neu"}, "0000000003000-0000-aaaaaaaa")
			rename.Table = tc.table
			s.mustApply(t, testTrip, rename)
			res, err := s.ApplyMutation(context.Background(), testTrip, testUser, sync.Mutation{
				MutationID: "late-delete", Op: sync.OpDelete, Table: tc.table, ID: tc.id,
				HLC: "0000000002000-0000-bbbbbbbb",
			})
			if err != nil {
				t.Fatal(err)
			}

			if res.Outcome != sync.OutcomeMerged {
				t.Errorf("outcome = %q, want merged", res.Outcome)
			}
			alive := aliveAfter(pullAfter(t, s, testTrip, caughtUp))
			for _, want := range tc.want {
				if !alive[want] {
					t.Errorf("the pull after the lost delete lacks %s, got %v", want, alive)
				}
			}
		})
	}
}

// The deleting device dropped the trip's own rows too, and they sit in the
// trip's feed, not in the master feed the delete travelled.
func TestPull_AfterATripDeleteThatLost_OffersTheTripsRowsAgain_NFR42a(t *testing.T) {
	s := openTestStore(t)
	applyMaster(t, s, testUser, masterMut(sync.OpInsert, TableTrips, "trip-2", "t-1",
		map[string]any{"name": "Engadin", "year": 2026}, "0000000001000-0000-aaaaaaaa"))
	for _, m := range []sync.Mutation{
		upsert("ti-stays", "t-2", map[string]any{"trip_id": "trip-2", "name": "Zelt"}, "0000000001001-0000-aaaaaaaa"),
		upsert("ti-gone", "t-3", map[string]any{"trip_id": "trip-2", "name": "Helm"}, "0000000001002-0000-aaaaaaaa"),
		{MutationID: "t-4", Op: sync.OpDelete, Table: TableTripItems, ID: "ti-gone", HLC: "0000000001003-0000-aaaaaaaa"},
	} {
		s.mustApply(t, "trip-2", m)
	}
	masterCursor := pullMasterAfter(t, s, testUser, 0).NextCursor
	tripCursor := pullAfter(t, s, "trip-2", 0).NextCursor

	applyMaster(t, s, testUser, masterMut(sync.OpUpsert, TableTrips, "trip-2", "t-5",
		map[string]any{"name": "Engadin 2026"}, "0000000003000-0000-aaaaaaaa"))
	res := applyMaster(t, s, testUser, masterMut(sync.OpDelete, TableTrips, "trip-2", "t-6",
		nil, "0000000002000-0000-bbbbbbbb"))
	if res.Outcome != sync.OutcomeMerged {
		t.Fatalf("outcome = %q, want merged", res.Outcome)
	}

	master := pullMasterAfter(t, s, testUser, masterCursor)
	var members int
	for _, c := range master.Changes {
		if c.Table == TableTripMembers && !c.Deleted {
			members++
		}
	}
	if !aliveAfter(master)["trips/trip-2"] || members != 1 {
		t.Errorf("master pull = %+v, want the trip and its one member alive", master.Changes)
	}
	trip := aliveAfter(pullAfter(t, s, "trip-2", tripCursor))
	if !trip["trip_items/ti-stays"] {
		t.Errorf("trip pull lacks the row the device dropped with the trip, got %v", trip)
	}
	if trip["trip_items/ti-gone"] {
		t.Error("a row deleted before came back alive")
	}
}
