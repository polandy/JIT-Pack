package api_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"jitpack/internal/api"
)

// A2, ADR-110: a pull records its device's position; one below a purged tombstone or beyond the head answers 410.

var retentionNow = time.Date(2026, 12, 3, 4, 0, 0, 0, time.UTC)

func TestPull_RecordsTheDevicesPosition(t *testing.T) {
	srv, st, _ := newSeededServer(t, api.Options{Now: func() time.Time { return retentionNow }})
	bearer := token(t, userA, testSecret)
	pushed := push(t, srv, bearer, mutation("ti-1", "m1", "upsert", map[string]any{"trip_id": trip, "name": "Socken"},
		"0000000001000-0000-aaaaaaaa"))

	for _, url := range []string{pushURL(srv), masterURL(srv)} {
		resp, raw := doJSON(t, http.MethodGet, url+"?cursor=0&device=cafebabe", bearer, nil)
		if resp.StatusCode != http.StatusOK {
			t.Fatalf("pull %s = %d, body %s", url, resp.StatusCode, raw)
		}
	}

	var feeds int
	var tripCursor int64
	var seen string
	if err := st.DB().QueryRow(`SELECT COUNT(*), SUM(CASE WHEN feed = ? THEN cursor END), MAX(seen_at)
	        FROM pull_positions WHERE device = 'cafebabe'`, trip).Scan(&feeds, &tripCursor, &seen); err != nil {
		t.Fatal(err)
	}
	if feeds != 2 || tripCursor != pushed || seen != retentionNow.Format(time.RFC3339) {
		t.Errorf("positions = %d, trip cursor %d, seen %q; want both feeds, the trip at %d, seen now",
			feeds, tripCursor, seen, pushed)
	}
}

func TestPull_RefusesAMalformedDevice(t *testing.T) {
	srv := newTestServer(t)
	resp, raw := doJSON(t, http.MethodGet, pushURL(srv)+"?cursor=0&device=NOT-HEX", token(t, userA, testSecret), nil)
	if resp.StatusCode != http.StatusUnprocessableEntity || errorCode(t, raw) != string(api.ErrValidation) {
		t.Errorf("pull = %d %s, want 422 validation", resp.StatusCode, raw)
	}
}

func TestPull_IsServedWhenItsPositionCannotBeRecorded(t *testing.T) {
	srv, st, _ := newSeededServer(t, api.Options{Now: func() time.Time { return retentionNow }})
	if _, err := st.DB().Exec(`DROP TABLE pull_positions`); err != nil {
		t.Fatal(err)
	}
	resp, raw := doJSON(t, http.MethodGet, pushURL(srv)+"?cursor=0&device=cafebabe", token(t, userA, testSecret), nil)
	if resp.StatusCode != http.StatusOK {
		t.Errorf("pull = %d %s, want 200: a lost position only delays the purge", resp.StatusCode, raw)
	}
}

func TestPull_ACursorBelowAPurgedTombstoneIsGone(t *testing.T) {
	srv, st, _ := newSeededServer(t, api.Options{Now: func() time.Time { return retentionNow }})
	bearer := token(t, userA, testSecret)
	created := push(t, srv, bearer, mutation("ti-1", "m1", "upsert", map[string]any{"trip_id": trip, "name": "Socken"},
		"0000000001000-0000-aaaaaaaa"))
	push(t, srv, bearer, mutation("ti-1", "m2", "delete", nil, "0000000002000-0000-aaaaaaaa"))
	if resp, raw := doJSON(t, http.MethodGet, pushURL(srv)+"?cursor=0&device=cafebabe", bearer, nil); resp.StatusCode != http.StatusOK {
		t.Fatalf("pull = %d %s", resp.StatusCode, raw)
	}
	if err := st.PruneChangeLog(t.Context(), retentionNow); err != nil {
		t.Fatalf("PruneChangeLog: %v", err)
	}

	resp, raw := doJSON(t, http.MethodGet, pushURL(srv)+"?cursor="+itoa(created), bearer, nil)
	if resp.StatusCode != http.StatusGone || errorCode(t, raw) != string(api.ErrCursorExpired) {
		t.Errorf("pull from %d = %d %s, want 410 cursor_expired", created, resp.StatusCode, raw)
	}
}

func TestPull_AReplayFromZeroNeverHandsOutAnExpiredCursor(t *testing.T) {
	srv, st, _ := newSeededServer(t, api.Options{Now: func() time.Time { return retentionNow }})
	bearer := token(t, userA, testSecret)
	push(t, srv, bearer, mutation("ti-1", "m1", "upsert", map[string]any{"trip_id": trip, "name": "Socken"},
		"0000000001000-0000-aaaaaaaa"))
	push(t, srv, bearer, mutation("ti-2", "m2", "upsert", map[string]any{"trip_id": trip, "name": "Zelt"},
		"0000000002000-0000-aaaaaaaa"))
	push(t, srv, bearer, mutation("ti-2", "m3", "delete", nil, "0000000003000-0000-aaaaaaaa"))
	if resp, raw := doJSON(t, http.MethodGet, pushURL(srv)+"?cursor=0&device=cafebabe", bearer, nil); resp.StatusCode != http.StatusOK {
		t.Fatalf("pull = %d %s", resp.StatusCode, raw)
	}
	if err := st.PruneChangeLog(t.Context(), retentionNow); err != nil {
		t.Fatalf("PruneChangeLog: %v", err)
	}

	resp, raw := doJSON(t, http.MethodGet, pushURL(srv)+"?cursor=0&limit=1", bearer, nil)
	var page struct {
		NextCursor int64 `json:"next_cursor"`
	}
	if err := json.Unmarshal(raw, &page); err != nil || resp.StatusCode != http.StatusOK {
		t.Fatalf("replay = %d %s: %v", resp.StatusCode, raw, err)
	}
	if resp, raw := doJSON(t, http.MethodGet, pushURL(srv)+"?cursor="+itoa(page.NextCursor), bearer, nil); resp.StatusCode != http.StatusOK {
		t.Errorf("pull from the replay's cursor %d = %d %s, want 200", page.NextCursor, resp.StatusCode, raw)
	}
}

func TestPull_ACursorBeyondTheFeedsHeadIsGone(t *testing.T) {
	srv := newTestServer(t)
	bearer := token(t, userA, testSecret)
	head := push(t, srv, bearer, mutation("ti-1", "m1", "upsert", map[string]any{"trip_id": trip, "name": "Socken"},
		"0000000001000-0000-aaaaaaaa"))

	for _, url := range []string{pushURL(srv), masterURL(srv)} {
		resp, raw := doJSON(t, http.MethodGet, url+"?cursor="+itoa(head+50), bearer, nil)
		if resp.StatusCode != http.StatusGone || errorCode(t, raw) != string(api.ErrCursorExpired) {
			t.Errorf("pull %s past the head = %d %s, want 410 cursor_expired", url, resp.StatusCode, raw)
		}
	}
}

// push sends one trip mutation and returns the seq it landed at.
func push(t *testing.T, srv *httptest.Server, bearer string, m map[string]any) int64 {
	t.Helper()
	resp, raw := doJSON(t, http.MethodPost, pushURL(srv), bearer, map[string]any{"mutations": []any{m}})
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("push = %d %s", resp.StatusCode, raw)
	}
	var out struct {
		PullHint struct {
			NextCursor int64 `json:"next_cursor"`
		} `json:"pull_hint"`
	}
	if err := json.Unmarshal(raw, &out); err != nil || out.PullHint.NextCursor == 0 {
		t.Fatalf("push response %s: %v", raw, err)
	}
	return out.PullHint.NextCursor
}
