package api

// C6: a file or a whole partition crossing a weak mobile link gets minutes, not the server's seconds; a panicking
// handler answers 500 and is logged instead of dropping the connection.

import (
	"bytes"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"jitpack/internal/store"
)

// deadlineRecorder is a ResponseWriter that http.ResponseController can set deadlines on, and that remembers them.
type deadlineRecorder struct {
	*httptest.ResponseRecorder
	read, write time.Time
}

func (d *deadlineRecorder) SetReadDeadline(t time.Time) error  { d.read = t; return nil }
func (d *deadlineRecorder) SetWriteDeadline(t time.Time) error { d.write = t; return nil }

var transportNow = time.Date(2026, 12, 3, 10, 0, 0, 0, time.UTC)

func transportServer(t *testing.T) *Server {
	t.Helper()
	st, err := store.OpenForTest(t.TempDir())
	if err != nil {
		t.Fatalf("store.OpenForTest: %v", err)
	}
	t.Cleanup(func() { st.Close() })
	clock := connClock
	connClock = func() time.Time { return transportNow }
	t.Cleanup(func() { connClock = clock })
	return New(st, []byte("secret"), Options{})
}

func TestHandler_TransferRoutesGetTheLongDeadlines(t *testing.T) {
	h := transportServer(t).Handler()
	routes := []struct{ method, path string }{
		{http.MethodPut, "/api/v1/items/i1/image"},
		{http.MethodGet, "/api/v1/items/i1/image"},
		{http.MethodPut, "/api/v1/users/u1/avatar"},
		{http.MethodGet, "/api/v1/users/u1/avatar"},
		{http.MethodPut, "/api/v1/trips/t1/ideas/x1/images/m1"},
		{http.MethodGet, "/api/v1/trips/t1/ideas/x1/tracks/k1"},
		{http.MethodPut, "/api/v1/trips/t1/excursions/x1/tracks/k1"},
		{http.MethodGet, "/api/v1/trips/t1/export.csv"},
		{http.MethodGet, "/api/v1/me/export.json"},
		{http.MethodGet, "/api/v1/trips/t1/sync"},
		{http.MethodPost, "/api/v1/trips/t1/sync"},
		{http.MethodGet, "/api/v1/master/sync"},
		{http.MethodPost, "/api/v1/master/sync"},
	}
	// An unrouted path gets no deadline either, so a typo here fails rather than passes.
	want := transportNow.Add(transferWindow)
	for _, rt := range routes {
		t.Run(rt.method+" "+rt.path, func(t *testing.T) {
			w := &deadlineRecorder{ResponseRecorder: httptest.NewRecorder()}
			h.ServeHTTP(w, httptest.NewRequest(rt.method, rt.path, nil))
			if !w.read.Equal(want) || !w.write.Equal(want) {
				t.Errorf("deadlines read=%v write=%v, want both %v", w.read, w.write, want)
			}
		})
	}
}

func TestHandler_AnOrdinaryRouteKeepsTheServerDeadlines(t *testing.T) {
	w := &deadlineRecorder{ResponseRecorder: httptest.NewRecorder()}
	transportServer(t).Handler().ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/v1/me", nil))
	if !w.read.IsZero() || !w.write.IsZero() {
		t.Errorf("GET /api/v1/me set deadlines read=%v write=%v, want the server's own", w.read, w.write)
	}
}

func TestWithRecovery_APanicAnswers500AndIsLogged(t *testing.T) {
	var buf bytes.Buffer
	s := &Server{logger: slog.New(slog.NewJSONHandler(&buf, nil))}
	h := s.withLogging(withRecovery(func(http.ResponseWriter, *http.Request) { panic("boom") }))

	w := httptest.NewRecorder()
	h(w, httptest.NewRequest(http.MethodGet, "/x", nil))

	if w.Code != http.StatusInternalServerError {
		t.Errorf("status = %d, want 500", w.Code)
	}
	if !strings.Contains(w.Body.String(), string(ErrInternal)) {
		t.Errorf("body %q lacks the %q code", w.Body.String(), ErrInternal)
	}
	rec := decodeLogLine(t, &buf)
	if rec["level"] != "ERROR" || !strings.Contains(rec["panic"].(string), "boom") {
		t.Errorf("log line %v, want an ERROR carrying the panic", rec)
	}
}

// http.ErrAbortHandler is the standard library's own way to drop a response; it must reach the server unchanged.
func TestWithRecovery_LetsAnAbortThrough(t *testing.T) {
	s := &Server{logger: slog.New(slog.NewJSONHandler(&bytes.Buffer{}, nil))}
	h := s.withLogging(withRecovery(func(http.ResponseWriter, *http.Request) { panic(http.ErrAbortHandler) }))
	defer func() {
		if got := recover(); got != http.ErrAbortHandler {
			t.Errorf("recovered %v, want http.ErrAbortHandler re-raised", got)
		}
	}()
	h(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/x", nil))
}
