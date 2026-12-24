package api_test

import (
	"context"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
	"testing/synctest"
	"time"

	"jitpack/internal/api"
	"jitpack/internal/store"
)

// The liveness probe is a deployment contract, not an API: every shipped
// compose file gates the container on `wget --spider http://…/health`, and
// `docs/getting-started.md` tells the operator it answers 200 with an empty
// body. Nothing asserted any of that, so a status change or a rename would
// have surfaced as a container that never becomes healthy — at deploy time,
// on someone else's machine.
func TestHealth_AnswersUnauthenticatedWithAnEmptyBody(t *testing.T) {
	srv := newTestServer(t)

	// No Authorization header, deliberately: the healthcheck has no
	// credential to send, and in a multi-user instance every other route
	// refuses without one.
	resp, err := http.Get(srv.URL + api.RouteHealth)
	if err != nil {
		t.Fatalf("GET %s: %v", api.RouteHealth, err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		t.Errorf("status = %d, want %d", resp.StatusCode, http.StatusOK)
	}
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		t.Fatalf("read body: %v", err)
	}
	if len(body) != 0 {
		t.Errorf("body = %q, want empty", body)
	}
}

// The probe is a GET. A route registered without its method would answer
// anything, and the first thing to notice would be an unrelated 200.
func TestHealth_RefusesAMethodItDoesNotServe(t *testing.T) {
	srv := newTestServer(t)

	resp, err := http.Post(srv.URL+api.RouteHealth, "text/plain", http.NoBody)
	if err != nil {
		t.Fatalf("POST %s: %v", api.RouteHealth, err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusMethodNotAllowed {
		t.Errorf("status = %d, want %d", resp.StatusCode, http.StatusMethodNotAllowed)
	}
}

// A process that still listens but cannot read its database serves nobody,
// and the probe is what gets the container marked unhealthy.
func TestHealth_Answers503WhenTheDatabaseIsClosed(t *testing.T) {
	srv, st := newTestServerWithStore(t)
	if err := st.Close(); err != nil {
		t.Fatalf("close store: %v", err)
	}

	resp, err := http.Get(srv.URL + api.RouteHealth)
	if err != nil {
		t.Fatalf("GET %s: %v", api.RouteHealth, err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusServiceUnavailable {
		t.Errorf("status = %d, want %d", resp.StatusCode, http.StatusServiceUnavailable)
	}
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		t.Fatalf("read body: %v", err)
	}
	if len(body) != 0 {
		t.Errorf("body = %q, want empty", body)
	}
}

// healthBehindAHeldConnection serves one probe while a transaction holds the
// pool's only connection. It must run inside a synctest bubble, so that the
// handler's bound elapses on the bubble's clock.
func healthBehindAHeldConnection(t *testing.T, ctx context.Context, opts api.Options) (status int, waited time.Duration) {
	t.Helper()
	st, err := store.OpenForTest(t.TempDir())
	if err != nil {
		t.Fatalf("store.OpenForTest: %v", err)
	}
	defer st.Close()
	h := api.NewSingleUser(st, "local", opts).Handler()
	tx, err := st.DB().Begin()
	if err != nil {
		t.Fatalf("begin: %v", err)
	}
	defer func() { _ = tx.Rollback() }()

	start := time.Now()
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequestWithContext(ctx, http.MethodGet, api.RouteHealth, nil))
	return rec.Code, time.Since(start)
}

// The bound stays under the image HEALTHCHECK's timeout, so a held connection
// is answered with a 503 rather than with silence.
func TestHealth_Answers503AfterThreeSecondsBehindAHeldConnection(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		logs := &syncBuffer{}
		status, waited := healthBehindAHeldConnection(t, context.Background(), api.Options{Logger: bufferLogger(logs)})

		if status != http.StatusServiceUnavailable {
			t.Errorf("status = %d, want %d", status, http.StatusServiceUnavailable)
		}
		if waited != 3*time.Second {
			t.Errorf("waited = %v, want 3s", waited)
		}
		if got := logs.count("health: database did not answer"); got != 1 {
			t.Errorf("warnings = %d, want 1", got)
		}
	})
}

// A monitor that gives up early says nothing about the database.
func TestHealth_LogsNothingWhenTheClientWentAway(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		logs := &syncBuffer{}
		ctx, cancel := context.WithTimeout(context.Background(), time.Second)
		defer cancel()

		healthBehindAHeldConnection(t, ctx, api.Options{Logger: bufferLogger(logs)})

		if got := logs.count("level=" + slog.LevelWarn.String()); got != 0 {
			t.Errorf("warnings = %d, want none", got)
		}
	})
}
