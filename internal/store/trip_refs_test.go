package store

import (
	"context"
	"strings"
	"testing"

	"jitpack/internal/sync"
)

// A trip-partition row may only point at rows of its own trip (Sync-API
// P-3). Membership is checked for the trip in the URL, so a reference into
// another trip — an id a removed member still has on their device — would
// let that trip's text reach this trip's activity log, and let this trip's
// rows block deletes over there.

const foreignSecret = "SECRET-OF-THE-OTHER-TRIP"

// seedOtherTripRows creates otherTrip with one row of every table a
// reference below points at, each named foreignSecret.
func seedOtherTripRows(t *testing.T, s *Store) {
	t.Helper()
	for _, q := range []string{
		`INSERT INTO trips (id, name, year) VALUES ('` + otherTrip + `', 'Fremde Reise', 2026)`,
		`INSERT INTO comments (id, trip_id, author_id, title, body) VALUES ('b-comment', '` + otherTrip + `', '` + testUser + `', '` + foreignSecret + `', '` + foreignSecret + `')`,
		`INSERT INTO ideas (id, trip_id, author_id, title) VALUES ('b-idea', '` + otherTrip + `', '` + testUser + `', '` + foreignSecret + `')`,
		`INSERT INTO trip_items (id, trip_id, name) VALUES ('b-item', '` + otherTrip + `', '` + foreignSecret + `')`,
		`INSERT INTO travelers (id, trip_id, name) VALUES ('b-traveler', '` + otherTrip + `', '` + foreignSecret + `')`,
		`INSERT INTO containers (id, trip_id, name) VALUES ('b-container', '` + otherTrip + `', '` + foreignSecret + `')`,
		`INSERT INTO excursions (id, trip_id, name) VALUES ('b-excursion', '` + otherTrip + `', '` + foreignSecret + `')`,
	} {
		mustExec(t, s, q)
	}
}

func insertInto(table, id string, fields map[string]any) sync.Mutation {
	return sync.Mutation{
		MutationID: "mut-" + table + "-" + id, Op: sync.OpInsert, Table: table, ID: id,
		Fields: fields, HLC: sync.HLC("0000000009000-0000-aaaaaaaa"),
	}
}

func activityLabelsOf(t *testing.T, s *Store, tripID string) []string {
	t.Helper()
	entries, err := s.TripActivity(context.Background(), tripID, 0, 100)
	if err != nil {
		t.Fatalf("TripActivity: %v", err)
	}
	out := make([]string, 0, len(entries))
	for _, e := range entries {
		out = append(out, e.Label+"|"+e.Subject)
	}
	return out
}

func TestApplyMutation_P3_AReferenceIntoAnotherTrip_IsRejectedAndLeavesNoLabel(t *testing.T) {
	cases := []struct {
		name string
		m    sync.Mutation
	}{
		{"note_acks.comment_id", insertInto(TableNoteAcks, "ack-1", map[string]any{
			"trip_id": testTrip, "comment_id": "b-comment", "acked": 1})},
		{"idea_votes.idea_id", insertInto(TableIdeaVotes, "vote-1", map[string]any{
			"trip_id": testTrip, "idea_id": "b-idea", "vote": "up"})},
		{"idea_comments.idea_id", insertInto(TableIdeaComments, "ic-1", map[string]any{
			"trip_id": testTrip, "idea_id": "b-idea", "body": "hallo"})},
		{"comments.trip_item_id", insertInto(TableComments, "c-1", map[string]any{
			"trip_id": testTrip, "trip_item_id": "b-item", "body": "hallo"})},
		{"excursion_travelers.excursion_id", insertInto(TableExcursionTravelers, "et-1", map[string]any{
			"trip_id": testTrip, "excursion_id": "b-excursion", "traveler_id": "a-traveler"})},
		{"excursion_travelers.traveler_id", insertInto(TableExcursionTravelers, "et-2", map[string]any{
			"trip_id": testTrip, "excursion_id": "a-excursion", "traveler_id": "b-traveler"})},
		{"trip_items.assigned_traveler_id", insertInto(TableTripItems, "ti-1", map[string]any{
			"trip_id": testTrip, "name": "Zelt", "assigned_traveler_id": "b-traveler"})},
		{"trip_items.container_id", insertInto(TableTripItems, "ti-2", map[string]any{
			"trip_id": testTrip, "name": "Zelt", "container_id": "b-container"})},
		{"containers.carrier_traveler_id", insertInto(TableContainers, "co-1", map[string]any{
			"trip_id": testTrip, "name": "Koffer", "carrier_traveler_id": "b-traveler"})},
		{"containers.paired_container_id", insertInto(TableContainers, "co-2", map[string]any{
			"trip_id": testTrip, "name": "Koffer", "paired_container_id": "b-container"})},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			s := openTestStore(t)
			seedOtherTripRows(t, s)
			mustExec(t, s, `INSERT INTO travelers (id, trip_id, name) VALUES ('a-traveler', ?, 'Andy')`, testTrip)
			mustExec(t, s, `INSERT INTO excursions (id, trip_id, name) VALUES ('a-excursion', ?, 'Wanderung')`, testTrip)

			res, err := s.ApplyMutation(context.Background(), testTrip, testUser, c.m)
			if err != nil {
				t.Fatalf("ApplyMutation: %v", err)
			}
			if res.Outcome != sync.OutcomeRejected || res.Reason != ReasonConstraintViolated {
				t.Errorf("outcome = %q (%q), want rejected (%q)", res.Outcome, res.Reason, ReasonConstraintViolated)
			}
			for _, label := range activityLabelsOf(t, s, testTrip) {
				if strings.Contains(label, foreignSecret) {
					t.Errorf("activity of the pushing trip carries %q", label)
				}
			}
		})
	}
}

// The positive counterpart: the same references inside the pushing trip
// still apply.
func TestApplyMutation_P3_AReferenceIntoTheOwnTrip_StillApplies(t *testing.T) {
	s := openTestStore(t)
	ctx := context.Background()
	mustExec(t, s, `INSERT INTO travelers (id, trip_id, name) VALUES ('a-traveler', ?, 'Andy')`, testTrip)
	mustExec(t, s, `INSERT INTO containers (id, trip_id, name) VALUES ('a-container', ?, 'Koffer')`, testTrip)
	mustExec(t, s, `INSERT INTO comments (id, trip_id, author_id, body) VALUES ('a-comment', ?, ?, 'Notiz')`, testTrip, testUser)

	for _, m := range []sync.Mutation{
		insertInto(TableTripItems, "ti-1", map[string]any{
			"trip_id": testTrip, "name": "Zelt", "assigned_traveler_id": "a-traveler", "container_id": "a-container"}),
		insertInto(TableNoteAcks, "ack-1", map[string]any{"trip_id": testTrip, "comment_id": "a-comment", "acked": 1}),
	} {
		res, err := s.ApplyMutation(ctx, testTrip, testUser, m)
		if err != nil || res.Outcome != sync.OutcomeApplied {
			t.Errorf("%s: outcome %q (%q) err %v, want applied", m.Table, res.Outcome, res.Reason, err)
		}
	}
}

// A6: a row pushed into one trip must not keep another trip's traveller
// alive — the other trip's members could neither see nor remove it.
func TestApplyMutation_P3_DeletingATraveler_IsNotBlockedByAnotherTripsPush(t *testing.T) {
	s := openTestStore(t)
	ctx := context.Background()
	seedOtherTripRows(t, s)

	if _, err := s.ApplyMutation(ctx, testTrip, testUser, insertInto(TableTripItems, "ti-1", map[string]any{
		"trip_id": testTrip, "name": "Zelt", "assigned_traveler_id": "b-traveler"})); err != nil {
		t.Fatalf("push into own trip: %v", err)
	}

	del := sync.Mutation{
		MutationID: "mut-del", Op: sync.OpDelete, Table: TableTravelers, ID: "b-traveler",
		HLC: sync.HLC("0000000009500-0000-bbbbbbbb"),
	}
	res, err := s.ApplyMutation(ctx, otherTrip, testUser, del)
	if err != nil {
		t.Fatalf("delete: %v", err)
	}
	if res.Outcome != sync.OutcomeApplied {
		t.Errorf("delete of the other trip's traveller: outcome %q (%q), want applied", res.Outcome, res.Reason)
	}
}

// Defence in depth for rows stored before the reference check: an activity
// label read through a reference never reads another trip's row.
func TestRecordActivity_P3_ALabelThroughAStoredForeignReference_StaysEmpty(t *testing.T) {
	s := openTestStore(t)
	seedOtherTripRows(t, s)
	mustExec(t, s, `INSERT INTO note_acks (id, trip_id, comment_id, user_id, acked) VALUES ('ack-old', ?, 'b-comment', ?, 1)`,
		testTrip, testUser)

	toggle := sync.Mutation{
		MutationID: "mut-toggle", Op: sync.OpUpsert, Table: TableNoteAcks, ID: "ack-old",
		Fields: map[string]any{"acked": 0}, HLC: sync.HLC("0000000009000-0000-aaaaaaaa"),
	}
	res, err := s.ApplyMutation(context.Background(), testTrip, testUser, toggle)
	if err != nil || res.Outcome != sync.OutcomeApplied {
		t.Fatalf("toggle: outcome %q (%q) err %v, want applied", res.Outcome, res.Reason, err)
	}
	labels := activityLabelsOf(t, s, testTrip)
	if len(labels) == 0 {
		t.Fatal("the toggle wrote no activity entry — the assertion below would pass vacuously")
	}
	for _, label := range labels {
		if strings.Contains(label, foreignSecret) {
			t.Errorf("activity of the pushing trip carries %q", label)
		}
	}
}

// tripRefs is declared by hand, so it is held to the schema: every foreign
// key from a trip-partition table into another trip-partition table, except
// the row's own trip_id, is declared — and nothing else is.
func TestTripRefs_AreExactlyTheForeignKeysIntoTripTables(t *testing.T) {
	want := map[string]bool{}
	for _, fk := range foreignKeys(t) {
		if fk.childColumn == columnTripID || !tripPartitionTables[fk.child] || !tripPartitionTables[fk.parent] {
			continue
		}
		want[fk.child+"."+fk.childColumn+" -> "+fk.parent] = true
	}
	if len(want) == 0 {
		t.Fatal("found no reference between trip tables — the comparison would be vacuous")
	}
	have := map[string]bool{}
	for table, spec := range tableSpecs {
		for column, parent := range spec.tripRefs {
			have[table+"."+column+" -> "+parent] = true
		}
	}
	for ref := range want {
		if !have[ref] {
			t.Errorf("tripRefs misses %s", ref)
		}
	}
	for ref := range have {
		if !want[ref] {
			t.Errorf("tripRefs declares %s, which is no such foreign key", ref)
		}
	}
}

// A reference that is not a string can never name a row of this trip, so it
// is refused before any lookup.
func TestApplyMutation_P3_ANonStringReference_IsRejected(t *testing.T) {
	for _, value := range []any{true, 5} {
		s := openTestStore(t)
		res, err := s.ApplyMutation(context.Background(), testTrip, testUser, insertInto(TableTripItems, "ti-1",
			map[string]any{"trip_id": testTrip, "name": "Zelt", columnAssignedTravelerID: value}))
		if err != nil {
			t.Fatalf("ApplyMutation(%v): %v", value, err)
		}
		if res.Outcome != sync.OutcomeRejected || res.Reason != ReasonConstraintViolated {
			t.Errorf("assigned_traveler_id %v: outcome %q (%q), want rejected (%q)",
				value, res.Outcome, res.Reason, ReasonConstraintViolated)
		}
	}
}

// Defence in depth for rows stored before the reference check: the CSV
// export never prints another trip's traveller or container name.
func TestTripCSVRows_P3_AStoredForeignReference_PrintsNoForeignName(t *testing.T) {
	s := openTestStore(t)
	seedOtherTripRows(t, s)
	mustExec(t, s, `INSERT INTO trip_items (id, trip_id, name, assigned_traveler_id, container_id)
		VALUES ('ti-old', ?, 'Zelt', 'b-traveler', 'b-container')`, testTrip)

	rows, err := s.TripCSVRows(context.Background(), testTrip)
	if err != nil {
		t.Fatalf("TripCSVRows: %v", err)
	}
	if len(rows) != 1 || rows[0].Name != "Zelt" {
		t.Fatalf("rows = %+v, want the one stored item", rows)
	}
	if rows[0].Traveler != "" || rows[0].Container != "" {
		t.Errorf("export prints traveller %q, container %q of another trip", rows[0].Traveler, rows[0].Container)
	}
}
