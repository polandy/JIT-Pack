package store

import (
	"testing"

	"jitpack/internal/sync"
)

// C9c: the idempotency memo is keyed per user, so a mutation_id another
// account already spent never answers this user's push as a `duplicate`.
func TestApplyMasterMutation_AnotherUsersMutationIDIsNotADuplicate(t *testing.T) {
	s := openTestStore(t)
	seedUserB(t, s)

	first := masterMut(sync.OpInsert, TableTags, "cat-a", "mut-shared",
		map[string]any{"name": "Anna"}, "0000000001000-0000-aaaaaaaa")
	if res := applyMaster(t, s, testUser, first); res.Outcome != sync.OutcomeApplied {
		t.Fatalf("first push outcome = %q, want applied", res.Outcome)
	}

	second := masterMut(sync.OpInsert, TableTags, "cat-b", "mut-shared",
		map[string]any{"name": "Berta"}, "0000000001001-0000-bbbbbbbb")
	if res := applyMaster(t, s, testUserB, second); res.Outcome != sync.OutcomeApplied {
		t.Errorf("other user's push outcome = %q, want applied", res.Outcome)
	}
	if replay := applyMaster(t, s, testUserB, second); replay.Outcome != sync.OutcomeDuplicate {
		t.Errorf("own replay outcome = %q, want duplicate", replay.Outcome)
	}
}

// A memo written before the per-user key (user_id ”) still answers a
// replay after the upgrade, whoever pushes it.
func TestApplyMasterMutation_ALegacyMemoStillAnswersAReplay(t *testing.T) {
	s := openTestStore(t)
	mustExec(t, s, `INSERT INTO mutations (user_id, mutation_id, outcome, seq) VALUES ('', 'mut-old', 'applied', 7)`)

	m := masterMut(sync.OpInsert, TableTags, "cat-old", "mut-old",
		map[string]any{"name": "Alt"}, "0000000001000-0000-aaaaaaaa")
	res := applyMaster(t, s, testUser, m)
	if res.Outcome != sync.OutcomeDuplicate || res.Seq != 7 {
		t.Errorf("replay = %q seq %d, want duplicate seq 7", res.Outcome, res.Seq)
	}
}
