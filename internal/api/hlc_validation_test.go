package api_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"jitpack/internal/api"
	"jitpack/internal/store"
	syncpkg "jitpack/internal/sync"
)

// A mutation's HLC is a claim about ordering that the server took on trust.
// Lexicographic order *is* the merge rule (Sync-API §6, NFR-4.2a), so a
// value outside the format does not merely fail to parse: `"~"` sorts above
// every clock the protocol can generate, so the field it lands on can never
// be written again — by anyone, on any device, for good. It is a client
// value reaching a correctness decision, which invariant 3 says is never
// trusted, and it has to be refused before it is stored.

// decodeResults reads the per-mutation outcomes and reasons of a push.
func decodeResults(t *testing.T, raw []byte) []struct {
	MutationID string `json:"mutation_id"`
	Outcome    string `json:"outcome"`
	Error      string `json:"error"`
} {
	t.Helper()
	var out struct {
		Results []struct {
			MutationID string `json:"mutation_id"`
			Outcome    string `json:"outcome"`
			Error      string `json:"error"`
		} `json:"results"`
	}
	if err := json.Unmarshal(raw, &out); err != nil {
		t.Fatalf("decode push response: %v (%s)", err, raw)
	}
	return out.Results
}

func TestPush_UnorderableHLC_RejectedAndLeavesTheRowWritable(t *testing.T) {
	srv, st := newTestServerWithStore(t)
	if _, err := st.DB().Exec(
		`INSERT INTO trip_items (id, trip_id, name, quantity) VALUES ('item-1', ?, 'Socken', 2)`, trip); err != nil {
		t.Fatalf("seed: %v", err)
	}

	body := map[string]any{"mutations": []any{
		mutation("item-1", "mut-1", "upsert", map[string]any{"quantity": 99}, "~"),
		// The honest device that would have been locked out forever.
		mutation("item-1", "mut-2", "upsert", map[string]any{"quantity": 5},
			"0000000003000-0000-cccccccc"),
	}}
	resp, raw := doJSON(t, http.MethodPost, pushURL(srv), token(t, userA, testSecret), body)

	if resp.StatusCode != http.StatusOK {
		t.Fatalf("push status = %d, want 200 — a refused mutation must not fail the batch. body %s", resp.StatusCode, raw)
	}
	results := decodeResults(t, raw)
	if len(results) != 2 {
		t.Fatalf("results = %+v, want two", results)
	}
	if results[0].Outcome != "rejected" {
		t.Errorf("first outcome = %q, want rejected", results[0].Outcome)
	}
	if results[0].Error != "malformed_hlc" {
		t.Errorf("first reason = %q, want malformed_hlc", results[0].Error)
	}
	if results[1].Outcome != "applied" {
		t.Errorf("second outcome = %q, want applied", results[1].Outcome)
	}

	// The positive signal: the later, ordinary write reached the row, which
	// it could not have done if the unorderable clock had been stored.
	var qty int
	var hlc string
	if err := st.DB().QueryRow(
		`SELECT quantity, updated_hlc FROM trip_items WHERE id = 'item-1'`).Scan(&qty, &hlc); err != nil {
		t.Fatal(err)
	}
	if qty != 5 {
		t.Errorf("quantity = %d, want 5 — the row is unwritable", qty)
	}
	if hlc != "0000000003000-0000-cccccccc" {
		t.Errorf("updated_hlc = %q, want the honest device's clock", hlc)
	}
}

func TestMasterPush_UnorderableHLC_RejectedAndCreatesNoRow(t *testing.T) {
	srv, st := newTestServerWithStore(t)

	body := map[string]any{"mutations": []any{
		masterMutation("items", "item-m1", "mm-1", "insert",
			map[string]any{"name": "Stirnlampe"}, "9999999999999-0000-aaaaaaaaa"),
	}}
	resp, raw := doJSON(t, http.MethodPost, masterURL(srv), token(t, userA, testSecret), body)

	if resp.StatusCode != http.StatusOK {
		t.Fatalf("push status = %d, body %s", resp.StatusCode, raw)
	}
	results := decodeResults(t, raw)
	if len(results) != 1 || results[0].Outcome != "rejected" || results[0].Error != "malformed_hlc" {
		t.Fatalf("results = %+v, want one rejected/malformed_hlc", results)
	}

	var rows int
	if err := st.DB().QueryRow(`SELECT count(*) FROM items WHERE id = 'item-m1'`).Scan(&rows); err != nil {
		t.Fatal(err)
	}
	if rows != 0 {
		t.Errorf("items rows = %d, want none — the refusal wrote the row anyway", rows)
	}
}

// The guard has to let the protocol through, or it is a refusal of every
// push rather than of a forged clock.
func TestPush_GeneratedHLC_StillApplies(t *testing.T) {
	srv, _ := newTestServerWithStore(t)

	body := map[string]any{"mutations": []any{
		mutation("item-2", "mut-3", "insert",
			map[string]any{"trip_id": trip, "name": "Zelt", "quantity": 1},
			"1783862400123-000f-a1b2c3d4"),
	}}
	resp, raw := doJSON(t, http.MethodPost, pushURL(srv), token(t, userA, testSecret), body)

	if resp.StatusCode != http.StatusOK {
		t.Fatalf("push status = %d, body %s", resp.StatusCode, raw)
	}
	results := decodeResults(t, raw)
	if len(results) != 1 || results[0].Outcome != "applied" {
		t.Fatalf("results = %+v, want one applied", results)
	}
}

// C3: a device whose date is set a year ahead stamps clocks no honest device catches up with for that year.
func TestPush_HLCBeyondServerTimePlusDay_RejectedAsClockAhead(t *testing.T) {
	now := time.Date(2026, 7, 10, 12, 0, 0, 0, time.UTC)
	srv, st, _ := newSeededServer(t, api.Options{Now: func() time.Time { return now }})
	stamp := func(at time.Time) string { return fmt.Sprintf("%013d-0000-a1b2c3d4", at.UnixMilli()) }

	body := map[string]any{"mutations": []any{
		mutation("item-3", "mut-4", "insert",
			map[string]any{"trip_id": trip, "name": "Zelt", "quantity": 1},
			stamp(now.Add(syncpkg.MaxClockAhead+time.Millisecond))),
		mutation("item-4", "mut-5", "insert",
			map[string]any{"trip_id": trip, "name": "Kocher", "quantity": 1},
			stamp(now.Add(syncpkg.MaxClockAhead))),
	}}
	resp, raw := doJSON(t, http.MethodPost, pushURL(srv), token(t, userA, testSecret), body)

	if resp.StatusCode != http.StatusOK {
		t.Fatalf("push status = %d, body %s", resp.StatusCode, raw)
	}
	results := decodeResults(t, raw)
	if len(results) != 2 {
		t.Fatalf("results = %+v, want two", results)
	}
	if results[0].Outcome != "rejected" || results[0].Error != "clock_ahead" {
		t.Errorf("first = %+v, want rejected/clock_ahead", results[0])
	}
	if results[1].Outcome != "applied" {
		t.Errorf("second = %+v, want applied — a clock at the horizon is still honest", results[1])
	}
	var rows int
	if err := st.DB().QueryRow(`SELECT count(*) FROM trip_items WHERE id = 'item-3'`).Scan(&rows); err != nil {
		t.Fatal(err)
	}
	if rows != 0 {
		t.Errorf("trip_items rows = %d, want none — the refusal wrote the row anyway", rows)
	}
}

func TestMasterPush_HLCBeyondServerTimePlusDay_RejectedAsClockAhead(t *testing.T) {
	now := time.Date(2026, 7, 10, 12, 0, 0, 0, time.UTC)
	srv, _, _ := newSeededServer(t, api.Options{Now: func() time.Time { return now }})
	ahead := fmt.Sprintf("%013d-0000-a1b2c3d4", now.Add(syncpkg.MaxClockAhead+time.Hour).UnixMilli())

	body := map[string]any{"mutations": []any{
		masterMutation("items", "item-m2", "mm-2", "insert", map[string]any{"name": "Stirnlampe"}, ahead),
	}}
	resp, raw := doJSON(t, http.MethodPost, masterURL(srv), token(t, userA, testSecret), body)

	if resp.StatusCode != http.StatusOK {
		t.Fatalf("push status = %d, body %s", resp.StatusCode, raw)
	}
	results := decodeResults(t, raw)
	if len(results) != 1 || results[0].Outcome != "rejected" || results[0].Error != "clock_ahead" {
		t.Fatalf("results = %+v, want one rejected/clock_ahead", results)
	}
}

// A refusal decided before the store sees the mutation leaves the same lie on
// the device as one the store decides, so it owes the same repair (ADR-031).

// repairNow is the server's pinned clock in the repair tests.
var repairNow = time.Date(2026, 7, 10, 12, 0, 0, 0, time.UTC)

// hlcAt is a well-formed device clock at one instant.
func hlcAt(at time.Time) string { return fmt.Sprintf("%013d-0000-a1b2c3d4", at.UnixMilli()) }

func repairServer(t *testing.T) (*httptest.Server, *store.Store) {
	t.Helper()
	srv, st, _ := newSeededServer(t, api.Options{Now: func() time.Time { return repairNow }})
	return srv, st
}

// pushRefused sends one mutation the server has to refuse and returns the
// reason together with the pull hint.
func pushRefused(t *testing.T, url, bearer string, m map[string]any) (reason string, hint int64) {
	t.Helper()
	resp, raw := doJSON(t, http.MethodPost, url, bearer, map[string]any{"mutations": []any{m}})
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("push = %d %s", resp.StatusCode, raw)
	}
	results := decodeResults(t, raw)
	if len(results) != 1 || results[0].Outcome != "rejected" {
		t.Fatalf("results = %+v, want one rejected", results)
	}
	var out api.PushResponse
	if err := json.Unmarshal(raw, &out); err != nil {
		t.Fatalf("decode push response: %v", err)
	}
	return results[0].Error, out.PullHint.NextCursor
}

// feedLength counts the entries of both change feeds.
func feedLength(t *testing.T, st *store.Store) int {
	t.Helper()
	var n int
	if err := st.DB().QueryRow(`SELECT count(*) FROM change_log`).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

// assertTripRefusalRepairs pushes "Zelt", then a refused rename of the same
// row, and expects the next pull to carry exactly the server's "Zelt".
func assertTripRefusalRepairs(t *testing.T, refusedFields map[string]any, refusedHLC, wantReason string) {
	t.Helper()
	srv, st := repairServer(t)
	bearer := token(t, userA, testSecret)
	head := push(t, srv, bearer, mutation("item-r", "mr-1", "insert",
		map[string]any{"trip_id": trip, "name": "Zelt", "quantity": 1}, hlcAt(repairNow)))

	reason, hint := pushRefused(t, pushURL(srv), bearer, mutation("item-r", "mr-2", "upsert", refusedFields, refusedHLC))

	if reason != wantReason {
		t.Errorf("reason = %q, want %q", reason, wantReason)
	}
	page, err := st.Pull(context.Background(), trip, head, 50)
	if err != nil {
		t.Fatalf("Pull: %v", err)
	}
	if len(page.Changes) != 1 {
		t.Fatalf("pull offered %+v, want exactly the refused row", page.Changes)
	}
	if c := page.Changes[0]; c.ID != "item-r" || c.Deleted || c.Row["name"] != "Zelt" {
		t.Errorf("repair = %+v, want the server's own row", c)
	}
	if hint != page.Changes[0].Seq {
		t.Errorf("pull hint = %d, want the repair's seq %d", hint, page.Changes[0].Seq)
	}
}

func TestPush_ARefusedClockStillRepairsTheRow_ADR031(t *testing.T) {
	assertTripRefusalRepairs(t, map[string]any{"name": "Kocher"}, hlcAt(repairNow.Add(48*time.Hour)), "clock_ahead")
}

func TestPush_AMalformedClockStillRepairsTheRow_ADR031(t *testing.T) {
	assertTripRefusalRepairs(t, map[string]any{"name": "Kocher"}, "~", "malformed_hlc")
}

func TestPush_AnUnknownColumnStillRepairsTheRow_ADR031(t *testing.T) {
	assertTripRefusalRepairs(t, map[string]any{"name": "Kocher", "nope": 1}, hlcAt(repairNow.Add(time.Second)),
		"column not syncable: trip_items.nope")
}

// Only master tables carry a mark, so this one is the master partition's.
func TestMasterPush_AMarkOverTheCapStillRepairsTheRow_ADR031(t *testing.T) {
	srv, st := repairServer(t)
	bearer := token(t, userA, testSecret)
	if resp, raw := doJSON(t, http.MethodPost, masterURL(srv), bearer, map[string]any{"mutations": []any{
		masterMutation("items", "item-m", "mm-1", "insert", map[string]any{"name": "Zelt"}, hlcAt(repairNow)),
	}}); resp.StatusCode != http.StatusOK {
		t.Fatalf("seed = %d %s", resp.StatusCode, raw)
	}
	before, err := st.PullMaster(context.Background(), userA, 0, 50)
	if err != nil {
		t.Fatalf("PullMaster: %v", err)
	}

	_, hint := pushRefused(t, masterURL(srv), bearer, masterMutation("items", "item-m", "mm-2", "upsert",
		map[string]any{"name": "Kocher", store.MarkColumn: strings.Repeat("x", store.MarkMaxBytes+1)},
		hlcAt(repairNow.Add(time.Second))))

	page, err := st.PullMaster(context.Background(), userA, before.NextCursor, 50)
	if err != nil {
		t.Fatalf("PullMaster: %v", err)
	}
	if len(page.Changes) != 1 || page.Changes[0].ID != "item-m" || page.Changes[0].Row["name"] != "Zelt" {
		t.Fatalf("pull offered %+v, want exactly the server's own row", page.Changes)
	}
	if hint != page.Changes[0].Seq {
		t.Errorf("pull hint = %d, want the repair's seq %d", hint, page.Changes[0].Seq)
	}
}

// A tombstone under the refused clock would refuse every honest write of the
// id until that date arrives — the harm clock_ahead exists to prevent (C3).
func TestPush_ARefusedInsertLeavesATombstoneAtTheServerClock(t *testing.T) {
	srv, st := repairServer(t)
	bearer := token(t, userA, testSecret)
	fields := map[string]any{"trip_id": trip, "name": "Zelt", "quantity": 1}

	pushRefused(t, pushURL(srv), bearer,
		mutation("item-new", "mt-1", "insert", fields, hlcAt(repairNow.Add(48*time.Hour))))

	var entries int
	var deleted bool
	var hlc string
	if err := st.DB().QueryRow(`SELECT count(*), coalesce(max(deleted), 0), coalesce(max(hlc), '')
		  FROM change_log WHERE entity_id = 'item-new'`).Scan(&entries, &deleted, &hlc); err != nil {
		t.Fatal(err)
	}
	if entries != 1 || !deleted {
		t.Fatalf("feed entries = %d (deleted %v), want one tombstone", entries, deleted)
	}
	millis, _, _, err := syncpkg.Parse(syncpkg.HLC(hlc))
	if err != nil {
		t.Fatalf("tombstone clock: %v", err)
	}
	if millis > repairNow.UnixMilli() {
		t.Errorf("tombstone clock = %s, want none above the server's now", hlc)
	}

	resp, raw := doJSON(t, http.MethodPost, pushURL(srv), bearer, map[string]any{"mutations": []any{
		mutation("item-new", "mt-2", "insert", fields, hlcAt(repairNow.Add(time.Second)))}})
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("push = %d %s", resp.StatusCode, raw)
	}
	if results := decodeResults(t, raw); len(results) != 1 || results[0].Outcome != "applied" {
		t.Errorf("honest insert = %+v, want applied", results)
	}
}

// pushOutcomes sends one batch and returns the outcome of each mutation.
func pushOutcomes(t *testing.T, url, bearer string, muts ...any) []string {
	t.Helper()
	resp, raw := doJSON(t, http.MethodPost, url, bearer, map[string]any{"mutations": muts})
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("push = %d %s", resp.StatusCode, raw)
	}
	var outcomes []string
	for _, r := range decodeResults(t, raw) {
		outcomes = append(outcomes, r.Outcome)
	}
	return outcomes
}

// A repair states no new delete, so it must not raise the delete's clock: the
// undo is newer than the only real delete, whenever it is pushed.
func TestPush_ARepairAfterADeleteStillLetsAnOfflineUndoThrough_ADR031(t *testing.T) {
	srv, _ := repairServer(t)
	deviceA, deviceB := token(t, userA, testSecret), token(t, userB, testSecret)
	fields := map[string]any{"trip_id": trip, "name": "Zelt", "quantity": 1}
	if got := pushOutcomes(t, pushURL(srv), deviceA,
		mutation("item-u", "mo-1", "insert", fields, hlcAt(repairNow.Add(-3*time.Hour))),
		mutation("item-u", "mo-2", "delete", nil, hlcAt(repairNow.Add(-2*time.Hour))),
	); len(got) != 2 || got[0] != "applied" || got[1] != "applied" {
		t.Fatalf("seed = %v, want both applied", got)
	}
	if _, hint := pushRefused(t, pushURL(srv), deviceB,
		mutation("item-u", "mo-3", "upsert", fields, hlcAt(repairNow.Add(48*time.Hour)))); hint == 0 {
		t.Fatal("the refused edit was not repaired, so this test proves nothing")
	}

	got := pushOutcomes(t, pushURL(srv), deviceA,
		mutation("item-u", "mo-4", "insert", fields, hlcAt(repairNow.Add(-time.Hour))))

	if len(got) != 1 || got[0] != "applied" {
		t.Errorf("offline undo = %v, want applied", got)
	}
}

// The refused clock was honest here, so the correction made after it wins.
func TestMasterPush_ACorrectionInTheSameBatchAsItsRefusedInsertApplies_ADR031(t *testing.T) {
	srv, _ := repairServer(t)

	got := pushOutcomes(t, masterURL(srv), token(t, userA, testSecret),
		masterMutation("items", "item-c", "mc-1", "insert",
			map[string]any{"name": "Zelt", store.MarkColumn: strings.Repeat("x", store.MarkMaxBytes+1)},
			hlcAt(repairNow.Add(-2*time.Hour))),
		masterMutation("items", "item-c", "mc-2", "upsert",
			map[string]any{"name": "Zelt", store.MarkColumn: "⛺"}, hlcAt(repairNow.Add(-time.Hour))))

	if len(got) != 2 || got[0] != "rejected" || got[1] != "applied" {
		t.Errorf("outcomes = %v, want the insert rejected and its correction applied", got)
	}
}

// Two devices derive the same id for the same conversion made offline, so one
// device's refused insert must not refuse the other's honest one.
func TestPush_ARefusedInsertDoesNotRefuseAnotherDevicesOlderInsertOfTheId_ADR031(t *testing.T) {
	srv, _ := repairServer(t)
	fields := map[string]any{"trip_id": trip, "name": "Zelt", "quantity": 1}
	if _, hint := pushRefused(t, pushURL(srv), token(t, userB, testSecret),
		mutation("item-derived", "mi-1", "insert", fields, hlcAt(repairNow.Add(48*time.Hour)))); hint == 0 {
		t.Fatal("the refused insert was not repaired, so this test proves nothing")
	}

	got := pushOutcomes(t, pushURL(srv), token(t, userA, testSecret),
		mutation("item-derived", "mi-2", "insert", fields, hlcAt(repairNow.Add(-time.Hour))))

	if len(got) != 1 || got[0] != "applied" {
		t.Errorf("honest insert = %v, want applied", got)
	}
}

// "Send again" keeps the mutation's id and clock (§5.1). Leaving the column
// out stands for the server having learnt it in between.
func TestPush_ARefusedInsertSentAgainAppliesOnceItsCauseIsGone_ADR031(t *testing.T) {
	srv, _ := repairServer(t)
	bearer := token(t, userA, testSecret)
	hlc := hlcAt(repairNow.Add(-time.Hour))
	if _, hint := pushRefused(t, pushURL(srv), bearer, mutation("item-again", "ma-1", "insert",
		map[string]any{"trip_id": trip, "name": "Zelt", "quantity": 1, "nope": 1}, hlc)); hint == 0 {
		t.Fatal("the refused insert was not repaired, so this test proves nothing")
	}

	got := pushOutcomes(t, pushURL(srv), bearer, mutation("item-again", "ma-1", "insert",
		map[string]any{"trip_id": trip, "name": "Zelt", "quantity": 1}, hlc))

	if len(got) != 1 || got[0] != "applied" {
		t.Errorf("change sent again = %v, want applied", got)
	}
}

// The client mirrors a delete's cascade, so the children come back too — and
// under the server's clock, not the one that was just refused.
func TestMasterPush_ARefusedDeleteBringsTheChildrenBackAtTheServerClock_ADR031(t *testing.T) {
	srv, st := repairServer(t)
	for _, q := range []string{
		`INSERT INTO templates (id, owner_id, name, kind) VALUES ('grp-wash', 'user-a', 'Waschbeutel', 'group')`,
		`INSERT INTO items (id, name) VALUES ('item-soap', 'Seife')`,
		`INSERT INTO template_items (id, template_id, item_id, quantity) VALUES ('pos-soap', 'grp-wash', 'item-soap', 1)`,
	} {
		if _, err := st.DB().Exec(q); err != nil {
			t.Fatalf("seed: %v", err)
		}
	}

	pushRefused(t, masterURL(srv), token(t, userA, testSecret),
		masterMutation("templates", "grp-wash", "md-1", "delete", nil, hlcAt(repairNow.Add(48*time.Hour))))

	var deleted bool
	var hlc string
	if err := st.DB().QueryRow(
		`SELECT deleted, hlc FROM change_log WHERE entity_id = 'pos-soap'`).Scan(&deleted, &hlc); err != nil {
		t.Fatalf("the position was not re-logged: %v", err)
	}
	if deleted {
		t.Error("the position came back as a tombstone, want it alive")
	}
	if hlc > hlcAt(repairNow.Add(time.Millisecond)) {
		t.Errorf("child clock = %s, want none above the server's now", hlc)
	}
}

func TestPush_ARefusalForAForeignRowRepairsNothing(t *testing.T) {
	ahead := hlcAt(repairNow.Add(48 * time.Hour))
	for _, tc := range []struct {
		name string
		url  func(*httptest.Server) string
		mut  map[string]any
	}{
		{"trip partition: the row is another trip's", pushURL,
			mutation("item-foreign", "mf-1", "upsert", map[string]any{"name": "Geklaut"}, ahead)},
		{"master partition: a trip the caller is not in", masterURL,
			masterMutation("trips", "trip-foreign", "mf-2", "upsert", map[string]any{"name": "Geklaut"}, ahead)},
		{"master partition: another user's series", masterURL,
			masterMutation("trip_series", "ser-foreign", "mf-3", "upsert", map[string]any{"name": "Geklaut"}, ahead)},
	} {
		t.Run(tc.name, func(t *testing.T) {
			srv, st := repairServer(t)
			for _, q := range []string{
				`INSERT INTO trips (id, name, year) VALUES ('trip-foreign', 'Andere', 2026)`,
				`INSERT INTO trip_items (id, trip_id, name, quantity) VALUES ('item-foreign', 'trip-foreign', 'Fremd', 1)`,
				`INSERT INTO trip_series (id, owner_id, name) VALUES ('ser-foreign', 'user-b', 'Fremd')`,
			} {
				if _, err := st.DB().Exec(q); err != nil {
					t.Fatalf("seed: %v", err)
				}
			}
			before := feedLength(t, st)

			reason, hint := pushRefused(t, tc.url(srv), token(t, userA, testSecret), tc.mut)

			if reason != "clock_ahead" {
				t.Errorf("reason = %q, want clock_ahead", reason)
			}
			if got := feedLength(t, st); got != before {
				t.Errorf("the refusal wrote %d feed entries, want none", got-before)
			}
			if hint != 0 {
				t.Errorf("pull hint = %d, want none", hint)
			}
		})
	}
}

func TestPush_ARefusalForAnUnknownTableRepairsNothing(t *testing.T) {
	for name, hlc := range map[string]string{
		"refused for its table": hlcAt(repairNow),
		"refused for its clock": hlcAt(repairNow.Add(48 * time.Hour)),
	} {
		t.Run(name, func(t *testing.T) {
			srv, st := repairServer(t)
			before := feedLength(t, st)

			_, hint := pushRefused(t, pushURL(srv), token(t, userA, testSecret),
				masterMutation("sqlite_master", "x", "mu-1", "upsert", map[string]any{"trip_id": trip}, hlc))

			if got := feedLength(t, st); got != before {
				t.Errorf("the refusal wrote %d feed entries, want none", got-before)
			}
			if hint != 0 {
				t.Errorf("pull hint = %d, want none", hint)
			}
		})
	}
}

// A repair that cannot be written fails the push like any other store error:
// a 5xx keeps the batch queued, where a bare refusal would leave the lie.
func TestPush_ARepairThatFailsFailsThePush(t *testing.T) {
	for _, tc := range []struct {
		name string
		url  func(*httptest.Server) string
		mut  map[string]any
	}{
		{"malformed clock", pushURL, mutation("item-r", "me-1", "insert", map[string]any{"trip_id": trip}, "~")},
		{"clock ahead", pushURL, mutation("item-r", "me-2", "insert", map[string]any{"trip_id": trip},
			hlcAt(repairNow.Add(48*time.Hour)))},
		{"mark over the cap", masterURL, masterMutation("items", "item-m", "me-3", "insert",
			map[string]any{store.MarkColumn: strings.Repeat("x", store.MarkMaxBytes+1)}, hlcAt(repairNow))},
		{"unknown column", pushURL, mutation("item-r", "me-4", "insert", map[string]any{"trip_id": trip, "nope": 1},
			hlcAt(repairNow))},
	} {
		t.Run(tc.name, func(t *testing.T) {
			srv, st := repairServer(t)
			if _, err := st.DB().Exec(`DROP TABLE change_log`); err != nil {
				t.Fatal(err)
			}

			resp, raw := doJSON(t, http.MethodPost, tc.url(srv), token(t, userA, testSecret),
				map[string]any{"mutations": []any{tc.mut}})

			if resp.StatusCode != http.StatusInternalServerError {
				t.Errorf("push = %d %s, want 500", resp.StatusCode, raw)
			}
		})
	}
}
