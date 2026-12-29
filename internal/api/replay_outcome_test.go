package api_test

import (
	"encoding/json"
	"net/http"
	"reflect"
	"testing"
	"time"
)

// replayAnswer pushes m once more and returns the bare answer, key by key.
func replayAnswer(t *testing.T, url, bearer string, m map[string]any) map[string]any {
	t.Helper()
	resp, raw := doJSON(t, http.MethodPost, url, bearer, map[string]any{"mutations": []any{m}})
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("push = %d %s", resp.StatusCode, raw)
	}
	var out struct {
		Results []map[string]any `json:"results"`
	}
	if err := json.Unmarshal(raw, &out); err != nil {
		t.Fatalf("decode push response: %v", err)
	}
	if len(out.Results) != 1 {
		t.Fatalf("results = %v, want one", out.Results)
	}
	return out.Results[0]
}

// Sync-API §5, P-5: a replay stays `duplicate`, the word older clients know,
// and says beside it what the first push came to.
func TestPush_AReplayCarriesTheRecordedOutcomeAndReason_P5(t *testing.T) {
	seed := mutation("item-r", "mr-seed", "insert",
		map[string]any{"trip_id": trip, "name": "Zelt", "quantity": 5}, hlcAt(repairNow.Add(-time.Hour)))
	cases := []struct {
		name  string
		first string
		mut   map[string]any
		want  map[string]any
	}{
		{
			name: "applied", first: "applied",
			mut:  mutation("item-r", "mr-1", "upsert", map[string]any{"quantity": 6}, hlcAt(repairNow)),
			want: map[string]any{"recorded": "applied"},
		},
		{
			name: "merged", first: "merged",
			mut: mutation("item-r", "mr-1", "upsert",
				map[string]any{"quantity": 6}, hlcAt(repairNow.Add(-2*time.Hour))),
			want: map[string]any{"recorded": "merged", "conflicts": []any{
				map[string]any{"field": "quantity", "losing_value": 6.0, "winning_value": 5.0},
			}},
		},
		{
			name: "refused by a constraint", first: "rejected",
			mut:  mutation("item-gone", "mr-1", "upsert", map[string]any{"trip_id": trip, "quantity": 6}, hlcAt(repairNow)),
			want: map[string]any{"recorded": "rejected", "error": "constraint_violated"},
		},
		{
			name: "refused as out of scope", first: "rejected",
			mut:  mutation("item-r", "mr-1", "upsert", map[string]any{"trip_id": "trip-other"}, hlcAt(repairNow)),
			want: map[string]any{"recorded": "rejected", "error": "out_of_scope"},
		},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			srv, _ := repairServer(t)
			bearer := token(t, userA, testSecret)
			if got := pushOutcomes(t, pushURL(srv), bearer, seed, c.mut); got[1] != c.first {
				t.Fatalf("first push = %v, want %s", got, c.first)
			}
			c.want["mutation_id"], c.want["outcome"] = "mr-1", "duplicate"

			if got := replayAnswer(t, pushURL(srv), bearer, c.mut); !reflect.DeepEqual(got, c.want) {
				t.Errorf("replay = %v, want %v", got, c.want)
			}
		})
	}
}

// A memo from before the reason was stored still tells that it was a refusal.
func TestPush_AReplayOfAnOlderMemoCarriesItsOutcomeWithoutAReason_P5(t *testing.T) {
	srv, st := repairServer(t)
	if _, err := st.DB().Exec(
		`INSERT INTO mutations (user_id, mutation_id, outcome, conflicts) VALUES ('', 'mr-old', 'rejected', 'null')`,
	); err != nil {
		t.Fatal(err)
	}
	old := mutation("item-o", "mr-old", "upsert", map[string]any{"quantity": 6}, hlcAt(repairNow))

	got := replayAnswer(t, pushURL(srv), token(t, userA, testSecret), old)

	want := map[string]any{"mutation_id": "mr-old", "outcome": "duplicate", "recorded": "rejected"}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("replay = %v, want %v", got, want)
	}
}
