package store

import (
	"context"
	"testing"

	"jitpack/internal/sync"
)

const (
	amountSeedHLC  = sync.HLC("0000000001000-0000-aaaaaaaa")
	amountEarlyHLC = sync.HLC("0000000002000-0000-aaaaaaaa")
	amountLateHLC  = sync.HLC("0000000003000-0000-bbbbbbbb")
)

// FR-25.24/FR-5.4: an amount is no decision about packing. The packed count
// stands whichever of the two writes arrives first, and the state is read off
// both numbers.
func TestApplyMutation_AnAmountAndAPackFromTwoDevices_KeepsBoth_FR25_24(t *testing.T) {
	pack := map[string]any{"packed_count": 1, "state": "packed"}
	cases := []struct {
		name       string
		seed       map[string]any
		pushes     []sync.Mutation
		wantState  string
		wantAmount int
		wantPacked int
		wantPacker bool
	}{
		{
			name: "packed, then the newer amount", seed: map[string]any{"quantity": 1},
			pushes: []sync.Mutation{
				upsert("row-1", "a", pack, amountEarlyHLC),
				upsert("row-1", "b", map[string]any{"quantity": 3}, amountLateHLC),
			},
			wantState: "partial", wantAmount: 3, wantPacked: 1,
		},
		{
			name: "the newer amount, then the pack made before it", seed: map[string]any{"quantity": 1},
			pushes: []sync.Mutation{
				upsert("row-1", "b", map[string]any{"quantity": 3}, amountLateHLC),
				upsert("row-1", "a", pack, amountEarlyHLC),
			},
			wantState: "partial", wantAmount: 3, wantPacked: 1,
		},
		{
			name: "a smaller amount, then the pack of more made before it", seed: map[string]any{"quantity": 3},
			pushes: []sync.Mutation{
				upsert("row-1", "b", map[string]any{"quantity": 2}, amountLateHLC),
				upsert("row-1", "a", map[string]any{"packed_count": 3, "state": "packed"}, amountEarlyHLC),
			},
			wantState: "packed", wantAmount: 2, wantPacked: 2, wantPacker: true,
		},
		{
			name: "an amount down to what is packed", seed: map[string]any{"quantity": 3, "packed_count": 2, "state": "partial"},
			pushes: []sync.Mutation{
				upsert("row-1", "b", map[string]any{"quantity": 2}, amountLateHLC),
			},
			wantState: "packed", wantAmount: 2, wantPacked: 2, wantPacker: true,
		},
		{
			name: "a count stepped down, then an older cut to that count", seed: map[string]any{"quantity": 5, "packed_count": 3, "state": "partial"},
			pushes: []sync.Mutation{
				upsert("row-1", "a", map[string]any{"packed_count": 2, "state": "partial"}, amountLateHLC),
				upsert("row-1", "b", map[string]any{"quantity": 2, "packed_count": 2, "state": "packed"}, amountEarlyHLC),
			},
			wantState: "packed", wantAmount: 2, wantPacked: 2, wantPacker: true,
		},
		{
			name: "the cut to a count, then the count stepped down to it", seed: map[string]any{"quantity": 5, "packed_count": 3, "state": "partial"},
			pushes: []sync.Mutation{
				upsert("row-1", "b", map[string]any{"quantity": 2, "packed_count": 2, "state": "packed"}, amountEarlyHLC),
				upsert("row-1", "a", map[string]any{"packed_count": 2, "state": "partial"}, amountLateHLC),
			},
			wantState: "packed", wantAmount: 2, wantPacked: 2, wantPacker: true,
		},
		{
			name: "an amount down to the count, then a claim given back", seed: map[string]any{"quantity": 3, "packed_count": 1, "state": "partial"},
			pushes: []sync.Mutation{
				upsert("row-1", "b", map[string]any{"quantity": 1}, amountEarlyHLC),
				upsert("row-1", "a", map[string]any{"state": "partial"}, amountLateHLC),
			},
			wantState: "packed", wantAmount: 1, wantPacked: 1, wantPacker: true,
		},
		{
			name: "a claim given back, then a cut made on the claimed row", seed: map[string]any{"quantity": 5, "packed_count": 3, "state": "partial"},
			pushes: []sync.Mutation{
				upsert("row-1", "a", map[string]any{"state": "partial"}, amountEarlyHLC),
				upsert("row-1", "b", map[string]any{"quantity": 1, "packed_count": 1}, amountLateHLC),
			},
			wantState: "packed", wantAmount: 1, wantPacked: 1, wantPacker: true,
		},
		{
			name: "the newer amount, then a skip made before it", seed: map[string]any{"quantity": 1},
			pushes: []sync.Mutation{
				upsert("row-1", "b", map[string]any{"quantity": 3}, amountLateHLC),
				upsert("row-1", "a", map[string]any{"quantity": 0, "packed_count": 0, "state": "skipped"}, amountEarlyHLC),
			},
			wantState: "skipped", wantAmount: 3, wantPacked: 0,
		},
		{
			name: "skipped, then the newer amount", seed: map[string]any{"quantity": 1},
			pushes: []sync.Mutation{
				upsert("row-1", "a", map[string]any{"quantity": 0, "packed_count": 0, "state": "skipped"}, amountEarlyHLC),
				upsert("row-1", "b", map[string]any{"quantity": 3}, amountLateHLC),
			},
			wantState: "skipped", wantAmount: 3, wantPacked: 0,
		},
	}
	for _, table := range []string{TableTripItems, TableExcursionItems} {
		for _, tc := range cases {
			t.Run(table+"/"+tc.name, func(t *testing.T) {
				s := openTestStore(t)
				mustExec(t, s, `INSERT INTO excursions (id, trip_id, name, starts_on, ends_on)
				                VALUES ('ex-1', ?, 'Wanderung', '2026-07-14', '2026-07-14')`, testTrip)
				seed := upsert("row-1", "seed", map[string]any{"trip_id": testTrip, "name": "Socken"}, amountSeedHLC)
				if table == TableExcursionItems {
					seed.Fields["excursion_id"] = "ex-1"
				}
				for f, v := range tc.seed {
					seed.Fields[f] = v
				}
				for _, m := range append([]sync.Mutation{seed}, tc.pushes...) {
					m.Table = table
					fields := map[string]any{}
					for f, v := range m.Fields {
						fields[f] = v
					}
					m.Fields = fields
					res, err := s.ApplyMutation(context.Background(), testTrip, testUser, m)
					if err != nil || res.Outcome == sync.OutcomeRejected {
						t.Fatalf("push %s: outcome %q reason %q err %v", m.MutationID, res.Outcome, res.Reason, err)
					}
				}

				var state string
				var amount, packed int
				if err := s.db.QueryRow(`SELECT state, quantity, packed_count FROM `+table+` WHERE id = 'row-1'`).
					Scan(&state, &amount, &packed); err != nil {
					t.Fatal(err)
				}
				if state != tc.wantState || amount != tc.wantAmount || packed != tc.wantPacked {
					t.Errorf("row = %s, %d of %d, want %s, %d of %d",
						state, packed, amount, tc.wantState, tc.wantPacked, tc.wantAmount)
				}
				if table != TableTripItems {
					return
				}
				var hasPacker bool
				if err := s.db.QueryRow(`SELECT packed_by_user_id IS NOT NULL AND packed_at IS NOT NULL
				                           FROM trip_items WHERE id = 'row-1'`).Scan(&hasPacker); err != nil {
					t.Fatal(err)
				}
				if hasPacker != tc.wantPacker {
					t.Errorf("packing record present = %v, want %v beside state %s", hasPacker, tc.wantPacker, state)
				}
			})
		}
	}
}

// G-3: a change of amount does not release a claim somebody is holding.
func TestApplyMutation_AnAmountLeavesThePackingClaim_FR5_7(t *testing.T) {
	s := openTestStore(t)
	s.mustApply(t, testTrip, upsert("row-1", "seed", map[string]any{"trip_id": testTrip, "name": "Socken"}, amountSeedHLC))
	s.mustApply(t, testTrip, upsert("row-1", "claim", map[string]any{"state": "packing_now"}, amountEarlyHLC))
	s.mustApply(t, testTrip, upsert("row-1", "amount", map[string]any{"quantity": 3}, amountLateHLC))

	var state, holder string
	if err := s.db.QueryRow(`SELECT state, coalesce(packing_now_by, '') FROM trip_items WHERE id = 'row-1'`).
		Scan(&state, &holder); err != nil {
		t.Fatal(err)
	}
	if state != "packing_now" || holder != testUser {
		t.Errorf("row = %s held by %q, want the claim untouched", state, holder)
	}
}
