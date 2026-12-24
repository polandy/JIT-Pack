package api

// A failure that changes nothing for the caller is still a failure. The
// two places covered here answer the request correctly whatever happens —
// a JWKS refresh that fails keeps serving the cached keys, and a session
// cleanup that fails still ends the session for the client — so the only
// evidence either one ever produces is a log line. Each test asserts that
// line, because without it the failure is unobservable.

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"jitpack/internal/store"
	syncpkg "jitpack/internal/sync"
)

// captureLogs redirects the default logger into a buffer for one test and
// restores it afterwards. No test in this package runs in parallel, so the
// swap is confined to the test that made it.
func captureLogs(t *testing.T) *bytes.Buffer {
	t.Helper()
	var buf bytes.Buffer
	previous := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(&buf, &slog.HandlerOptions{Level: slog.LevelDebug})))
	t.Cleanup(func() { slog.SetDefault(previous) })
	return &buf
}

// A JWKS endpoint that is down stays down for minutes. The tick reports
// the outage once and the recovery once — a line every five minutes is a
// drip that buries the moment the keys came back.
func TestJWKSRefreshTick_ReportsTheOutageOnceAndTheRecoveryOnce(t *testing.T) {
	logs := captureLogs(t)

	var failing atomic.Bool
	failing.Store(true)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		if failing.Load() {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"keys":[]}`))
	}))
	t.Cleanup(srv.Close)

	p := &JWKSProvider{url: srv.URL, client: srv.Client()}

	p.refreshTick()
	if got := strings.Count(logs.String(), msgJWKSRefreshFailed); got != 1 {
		t.Fatalf("first failing tick logged %d warnings, want 1 — an unreachable IdP is invisible until logins fail", got)
	}

	p.refreshTick()
	if got := strings.Count(logs.String(), msgJWKSRefreshFailed); got != 1 {
		t.Errorf("the same outage logged %d times, want 1", got)
	}

	failing.Store(false)
	p.refreshTick()
	if got := strings.Count(logs.String(), msgJWKSRefreshRecovered); got != 1 {
		t.Errorf("recovery logged %d times, want 1", got)
	}

	p.refreshTick()
	if got := strings.Count(logs.String(), msgJWKSRefreshRecovered); got != 1 {
		t.Errorf("a healthy tick after the recovery logged again (%d), want silence", got)
	}
}

// A key the provider cannot parse is dropped from the set, and every token
// signed with it then fails as "unknown kid" — a message naming neither the
// cause nor the key. The drop says so itself.
func TestJWKSRefresh_NamesAKeyItCannotParse(t *testing.T) {
	logs := captureLogs(t)

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"keys":[{"kty":"RSA","kid":"broken-key","alg":"RS256","n":"!!!not-base64!!!","e":"AQAB"}]}`))
	}))
	t.Cleanup(srv.Close)

	p := &JWKSProvider{url: srv.URL, client: srv.Client()}
	if err := p.refresh(); err != nil {
		t.Fatalf("refresh() = %v, want nil: one bad key must not discard the whole set", err)
	}

	if !strings.Contains(logs.String(), msgJWKSKeyUnparsable) {
		t.Errorf("dropping a key logged nothing; logs = %q", logs.String())
	}
	if !strings.Contains(logs.String(), "broken-key") {
		t.Errorf("the log does not name the dropped kid; logs = %q", logs.String())
	}
}

// A caller that supplies its own logger (ARCH-08c) via SetLogger must see
// the provider's own log lines on it, not on whatever slog.Default()
// happens to be — otherwise the two are split.
func TestJWKSProvider_SetLogger_SendsItsLinesThereInsteadOfTheDefault(t *testing.T) {
	logs := captureLogs(t)

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusServiceUnavailable)
	}))
	t.Cleanup(srv.Close)

	var buf bytes.Buffer
	injected := slog.New(slog.NewTextHandler(&buf, nil))

	p := &JWKSProvider{url: srv.URL, client: srv.Client()}
	p.SetLogger(injected)

	p.refreshTick()

	if !strings.Contains(buf.String(), msgJWKSRefreshFailed) {
		t.Fatalf("the injected logger got nothing; buf = %q", buf.String())
	}
	if strings.Contains(logs.String(), msgJWKSRefreshFailed) {
		t.Errorf("the line also reached slog.Default(), want it only on the injected logger; logs = %q", logs.String())
	}
}

// The refusal has already been decided when the cleanup runs: the client is
// logged out either way, so a failed delete leaves a row that should be dead
// and no other trace.
func TestEndSession_ReportsACleanupItCouldNotDo(t *testing.T) {
	logs := captureLogs(t)

	st, err := store.OpenForTest(t.TempDir())
	if err != nil {
		t.Fatalf("store.OpenForTest: %v", err)
	}
	t.Cleanup(func() { st.Close() })
	s := &Server{store: st}

	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	s.endSession(ctx, "some-refresh-hash", sessionEndIDPRejected)

	if !strings.Contains(logs.String(), msgSessionCleanupFailed) {
		t.Fatalf("a failed session delete logged nothing; logs = %q", logs.String())
	}
	if !strings.Contains(logs.String(), sessionEndIDPRejected) {
		t.Errorf("the log does not say which refusal the cleanup belonged to; logs = %q", logs.String())
	}
}

// The positive half: a cleanup that works says nothing, so the line above is
// evidence of a failure rather than of a code path having run.
func TestEndSession_IsSilentWhenTheCleanupSucceeds(t *testing.T) {
	logs := captureLogs(t)

	st, err := store.OpenForTest(t.TempDir())
	if err != nil {
		t.Fatalf("store.OpenForTest: %v", err)
	}
	t.Cleanup(func() { st.Close() })
	s := &Server{store: st}

	s.endSession(context.Background(), "some-refresh-hash", sessionEndDeactivated)

	if strings.Contains(logs.String(), msgSessionCleanupFailed) {
		t.Errorf("a successful cleanup logged a failure; logs = %q", logs.String())
	}
}

// pushThrough sends one push envelope through applyPushBatch behind the same
// middleware every route has, with apply and repair standing in for the store,
// and returns the answer and the decoded log lines.
func pushThrough(
	t *testing.T,
	mutations []Mutation,
	apply func(syncpkg.Mutation) (store.MutationResult, error),
	repair func(syncpkg.Mutation) (int64, error),
) (*httptest.ResponseRecorder, []map[string]any, string) {
	t.Helper()
	var buf bytes.Buffer
	s := &Server{
		logger:   slog.New(slog.NewJSONHandler(&buf, nil)),
		identity: singleUserIdentity{userID: "local-user"},
	}
	body, err := json.Marshal(PushRequest{Mutations: mutations})
	if err != nil {
		t.Fatalf("encode push: %v", err)
	}

	rec := httptest.NewRecorder()
	s.withLogging(s.authed(func(w http.ResponseWriter, r *http.Request) {
		if out, _, ok := applyPushBatch(w, r, pushNow, apply, repair); ok {
			writeJSON(w, out)
		}
	}))(rec, httptest.NewRequest(http.MethodPost, "/push", bytes.NewReader(body)))

	return rec, logLines(t, &buf), buf.String()
}

// nothingToRepair stands in for a repair that finds no row to log again.
func nothingToRepair(syncpkg.Mutation) (int64, error) { return 0, nil }

var pushNow = time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)

// hlcAt is a well-formed clock reading dated offset from pushNow.
func hlcAt(offset time.Duration) string {
	return fmt.Sprintf("%013d-%04x-%s", pushNow.Add(offset).UnixMilli(), 0, "0123abcd")
}

func logLines(t *testing.T, buf *bytes.Buffer) []map[string]any {
	t.Helper()
	var lines []map[string]any
	for _, raw := range bytes.Split(bytes.TrimSpace(buf.Bytes()), []byte("\n")) {
		if len(raw) == 0 {
			continue
		}
		var rec map[string]any
		if err := json.Unmarshal(raw, &rec); err != nil {
			t.Fatalf("decode log line: %v (raw: %s)", err, raw)
		}
		lines = append(lines, rec)
	}
	return lines
}

func namedMutation(id, name, hlc string) Mutation {
	return Mutation{
		MutationID: "m-" + id, Op: "upsert", Table: store.TableTripItems, ID: id,
		Fields: map[string]any{"name": name}, HLC: hlc,
	}
}

// NFR-4.14: the 500 a client reads is deliberately generic, so the log is the
// only place the cause exists.
func TestPush_AStoreFailureMidBatchLogsOneErrorLine(t *testing.T) {
	calls := 0
	rec, lines, _ := pushThrough(t,
		[]Mutation{namedMutation("a", "Tent", hlcAt(0)), namedMutation("b", "Stove", hlcAt(0))},
		func(m syncpkg.Mutation) (store.MutationResult, error) {
			if calls++; calls == 2 {
				return store.MutationResult{}, errors.New("the disk melted")
			}
			return store.MutationResult{MutationID: m.MutationID, Outcome: syncpkg.OutcomeApplied}, nil
		}, nothingToRepair)

	if rec.Code != http.StatusInternalServerError || !strings.Contains(rec.Body.String(), "push failed") {
		t.Fatalf("answer = %d %s, want 500 \"push failed\"", rec.Code, rec.Body)
	}
	if len(lines) != 1 {
		t.Fatalf("logged %d lines, want 1: %v", len(lines), lines)
	}
	line := lines[0]
	if line["level"] != "ERROR" || line["msg"] != "request failed" || line["code"] != string(ErrInternal) ||
		line["status"] != float64(http.StatusInternalServerError) {
		t.Errorf("unexpected line: %v", line)
	}
	if id, _ := line["request_id"].(string); id == "" {
		t.Error("the line has no request_id")
	}
	if cause, _ := line["error"].(string); !strings.Contains(cause, "the disk melted") {
		t.Errorf("error = %q, want the store's message", cause)
	}
}

// Sync-API §5: a refusal reaches only the client, which parks the change; the
// operator needs to see it too.
func TestPush_ARefusedMutationLogsOneWarnLine(t *testing.T) {
	_, lines, _ := pushThrough(t,
		[]Mutation{namedMutation("a", "Tent", hlcAt(48*time.Hour))},
		func(syncpkg.Mutation) (store.MutationResult, error) {
			t.Fatal("a clock_ahead mutation reached the store")
			return store.MutationResult{}, nil
		}, nothingToRepair)

	if len(lines) != 1 {
		t.Fatalf("logged %d lines, want 1: %v", len(lines), lines)
	}
	line := lines[0]
	if line["level"] != "WARN" || line["msg"] != "mutation refused" || line["table"] != store.TableTripItems ||
		line["reason"] != string(store.ReasonClockAhead) || line["op"] != "upsert" || line["caller"] != "local-user" {
		t.Errorf("unexpected line: %v", line)
	}
}

// refusedBeforeTheStore holds one push per branch that refuses a mutation
// without the store having judged it.
func refusedBeforeTheStore() map[string]struct {
	mut    Mutation
	apply  func(syncpkg.Mutation) (store.MutationResult, error)
	reason string
} {
	marked := namedMutation("a", "Tent", hlcAt(0))
	marked.Table = store.TableItems
	marked.Fields[store.MarkColumn] = strings.Repeat("x", store.MarkMaxBytes+1)
	markReason := capMark(&syncpkg.Mutation{
		Op: syncpkg.OpUpsert, Table: store.TableItems, Fields: marked.Fields,
	}).Error()
	failing := func(err error) func(syncpkg.Mutation) (store.MutationResult, error) {
		return func(syncpkg.Mutation) (store.MutationResult, error) { return store.MutationResult{}, err }
	}

	return map[string]struct {
		mut    Mutation
		apply  func(syncpkg.Mutation) (store.MutationResult, error)
		reason string
	}{
		"malformed clock":   {namedMutation("a", "Tent", "~"), nil, string(store.ReasonMalformedHLC)},
		"clock ahead":       {namedMutation("a", "Tent", hlcAt(48*time.Hour)), nil, string(store.ReasonClockAhead)},
		"mark over the cap": {marked, nil, markReason},
		"unknown table": {namedMutation("a", "Tent", hlcAt(0)),
			failing(fmt.Errorf("%w: nope", store.ErrUnknownTable)), store.ErrUnknownTable.Error()},
		"unknown column": {namedMutation("a", "Tent", hlcAt(0)),
			failing(fmt.Errorf("%w: trip_items.nope", store.ErrUnknownColumn)), store.ErrUnknownColumn.Error()},
	}
}

// ADR-031, NFR-4.14: the operator reads why, and the device gets its row back.
func TestPush_EveryRefusalBeforeTheStoreIsLoggedAndRepaired(t *testing.T) {
	for label, tc := range refusedBeforeTheStore() {
		t.Run(label, func(t *testing.T) {
			var repaired []string
			rec, lines, _ := pushThrough(t, []Mutation{tc.mut}, tc.apply, func(m syncpkg.Mutation) (int64, error) {
				repaired = append(repaired, m.ID)
				return 7, nil
			})

			if len(lines) != 1 || lines[0]["level"] != "WARN" || lines[0]["msg"] != "mutation refused" ||
				lines[0]["reason"] != tc.reason {
				t.Errorf("want one refusal line with reason %q, got: %v", tc.reason, lines)
			}
			if len(repaired) != 1 || repaired[0] != tc.mut.ID {
				t.Errorf("repaired %v, want exactly %q", repaired, tc.mut.ID)
			}
			var out PushResponse
			if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
				t.Fatalf("decode answer: %v (raw: %s)", err, rec.Body)
			}
			if out.PullHint.NextCursor != 7 {
				t.Errorf("pull hint = %d, want the repair's 7", out.PullHint.NextCursor)
			}
		})
	}
}

// The 500 of a failed repair is as generic on the wire as any other.
func TestPush_ARepairThatFailsLogsItsCause(t *testing.T) {
	for label, tc := range refusedBeforeTheStore() {
		t.Run(label, func(t *testing.T) {
			rec, lines, _ := pushThrough(t, []Mutation{tc.mut}, tc.apply, func(syncpkg.Mutation) (int64, error) {
				return 0, errors.New("the disk melted")
			})

			if rec.Code != http.StatusInternalServerError || !strings.Contains(rec.Body.String(), "push failed") {
				t.Fatalf("answer = %d %s, want 500 \"push failed\"", rec.Code, rec.Body)
			}
			if len(lines) != 2 {
				t.Fatalf("logged %d lines, want the refusal and the failure: %v", len(lines), lines)
			}
			line := lines[1]
			if line["level"] != "ERROR" || line["msg"] != "request failed" || line["error"] != "the disk melted" ||
				line["status"] != float64(http.StatusInternalServerError) {
				t.Errorf("unexpected line: %v", line)
			}
		})
	}
}

// The log outlives the row and is read by someone who may not be on the trip.
func TestPush_TheRefusalLineHoldsNoRowContent(t *testing.T) {
	const name, rowID = "Geheimzelt-7731", "row-4f1c9a"
	cases := map[string]struct {
		hlc   string
		apply func(syncpkg.Mutation) (store.MutationResult, error)
	}{
		"refused before the store": {hlc: hlcAt(48 * time.Hour)},
		"refused by the store": {hlc: hlcAt(0), apply: func(m syncpkg.Mutation) (store.MutationResult, error) {
			return store.MutationResult{
				MutationID: m.MutationID, Outcome: syncpkg.OutcomeRejected, Reason: store.ReasonOutOfScope,
			}, nil
		}},
		// The store's sentence names the column, which is whatever key the client sent.
		"unknown column": {hlc: hlcAt(0), apply: func(syncpkg.Mutation) (store.MutationResult, error) {
			return store.MutationResult{}, fmt.Errorf("%w: trip_items.%s", store.ErrUnknownColumn, name)
		}},
	}
	for label, tc := range cases {
		t.Run(label, func(t *testing.T) {
			_, lines, raw := pushThrough(t, []Mutation{namedMutation(rowID, name, tc.hlc)}, tc.apply, nothingToRepair)

			if len(lines) != 1 || lines[0]["msg"] != "mutation refused" {
				t.Fatalf("want one refusal line, got: %v", lines)
			}
			if strings.Contains(raw, name) || strings.Contains(raw, rowID) {
				t.Errorf("row content reached the log: %s", raw)
			}
		})
	}
}

func TestWriteStoreError_TheFallbackLogsItsError(t *testing.T) {
	var buf bytes.Buffer
	ctx := withLogger(context.Background(), slog.New(slog.NewJSONHandler(&buf, nil)))

	writeStoreError(ctx, httptest.NewRecorder(), errors.New("the disk melted"), "revert failed")

	lines := logLines(t, &buf)
	if len(lines) != 1 || lines[0]["level"] != "ERROR" || lines[0]["error"] != "the disk melted" {
		t.Errorf("want one ERROR line carrying the error, got: %v", lines)
	}
}

// A refused login or lookup whose cause is swallowed would log only the
// sentence the client already reads.
func TestAuthed_AFailedAccountLookupLogsItsCause(t *testing.T) {
	var buf bytes.Buffer
	s := &Server{
		logger:   slog.New(slog.NewJSONHandler(&buf, nil)),
		identity: failingIdentity{err: fmt.Errorf("%w: %w", errAccountLookup, errors.New("the disk melted"))},
	}
	rec := httptest.NewRecorder()

	s.withLogging(s.authed(func(http.ResponseWriter, *http.Request) {
		t.Fatal("an unidentified request reached the handler")
	}))(rec, httptest.NewRequest(http.MethodGet, "/me", nil))

	lines := logLines(t, &buf)
	if rec.Code != http.StatusInternalServerError || len(lines) != 1 ||
		!strings.Contains(fmt.Sprint(lines[0]["error"]), "the disk melted") {
		t.Errorf("answer %d, lines %v", rec.Code, lines)
	}
}

type failingIdentity struct {
	identity
	err error
}

func (f failingIdentity) authenticate(*http.Request) (context.Context, error) { return nil, f.err }

// A phone that loses its network mid-request is an ordinary day for an
// offline-first client, not a failure of this server.
func TestWriteFailure_AClientThatHungUpIsNotLogged(t *testing.T) {
	var buf bytes.Buffer
	ctx, cancel := context.WithCancel(withLogger(context.Background(), slog.New(slog.NewJSONHandler(&buf, nil))))
	cancel()

	writeStoreError(ctx, httptest.NewRecorder(), fmt.Errorf("feed horizon: %w", ctx.Err()), "pull failed")

	if buf.Len() != 0 {
		t.Errorf("a hung-up client was logged: %s", buf.String())
	}
}

// A time limit of the server's own, with the client still waiting, is a failure.
func TestWriteFailure_ATimeoutWithTheClientWaitingIsLogged(t *testing.T) {
	var buf bytes.Buffer
	ctx := withLogger(context.Background(), slog.New(slog.NewJSONHandler(&buf, nil)))

	writeStoreError(ctx, httptest.NewRecorder(), context.DeadlineExceeded, "pull failed")

	if lines := logLines(t, &buf); len(lines) != 1 {
		t.Errorf("want one line, got: %v", lines)
	}
}

// table and op are client strings: unchecked they are free text of any length.
func TestPush_TheRefusalLineNamesOnlyKnownTablesAndOps(t *testing.T) {
	junk := strings.Repeat("Geheimzelt-7731 ", 1000)
	m := namedMutation("a", "Tent", hlcAt(48*time.Hour))
	m.Table, m.Op = junk, MutationOp(junk)

	_, lines, _ := pushThrough(t, []Mutation{m}, nil, nothingToRepair)

	if len(lines) != 1 || lines[0]["table"] != "unknown" || lines[0]["op"] != "unknown" {
		t.Errorf("want table and op \"unknown\", got: %v", lines)
	}
}
