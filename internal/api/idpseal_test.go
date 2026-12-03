package api_test

import (
	"net/http"
	"strings"
	"testing"

	"jitpack/internal/store"
)

// The IdP refresh token is a credential at the identity provider, so a copy of the database must not hand it out
// (review C8): it rests sealed under a key derived from the session secret.

// storedIDPRefresh reads the one session row's IdP refresh token as the database holds it.
func storedIDPRefresh(t *testing.T, st *store.Store) string {
	t.Helper()
	var v string
	if err := st.DB().QueryRow(`SELECT idp_refresh_token FROM sessions`).Scan(&v); err != nil {
		t.Fatalf("read session: %v", err)
	}
	return v
}

func refreshStatus(t *testing.T, srvURL, refresh string) int {
	t.Helper()
	resp, _ := doJSON(t, http.MethodPost, srvURL+"/api/v1/auth/refresh", "", map[string]any{"refresh_token": refresh})
	return resp.StatusCode
}

func TestIDPRefresh_RestsSealedAndStillReachesTheIdP_C8(t *testing.T) {
	idp := newFakeIDP(t)
	srv, st := newBrokerServer(t, idp)
	_, refresh := login(t, srv.URL)

	if got := storedIDPRefresh(t, st); strings.Contains(got, idp.refreshValue()) {
		t.Fatalf("stored IdP refresh token = %q, want it sealed", got)
	}
	if status := refreshStatus(t, srv.URL, refresh); status != http.StatusOK {
		t.Fatalf("refresh status = %d, want 200", status)
	}
	if got := idp.lastTokenForm.Get("refresh_token"); got != idp.refreshValue() {
		t.Errorf("IdP saw %q, want the original %q", got, idp.refreshValue())
	}
}

func TestIDPRefresh_ALegacyPlaintextRowStillWorksAndIsSealedOnRotation_C8(t *testing.T) {
	idp := newFakeIDP(t)
	srv, st := newBrokerServer(t, idp)
	_, refresh := login(t, srv.URL)
	if _, err := st.DB().Exec(`UPDATE sessions SET idp_refresh_token = 'idp-refresh-legacy'`); err != nil {
		t.Fatalf("plant legacy row: %v", err)
	}

	if status := refreshStatus(t, srv.URL, refresh); status != http.StatusOK {
		t.Fatalf("refresh status = %d, want 200", status)
	}

	if got := idp.lastTokenForm.Get("refresh_token"); got != "idp-refresh-legacy" {
		t.Errorf("IdP saw %q, want the legacy value as stored", got)
	}
	if got := storedIDPRefresh(t, st); strings.Contains(got, idp.refreshValue()) {
		t.Errorf("stored after rotation = %q, want it sealed", got)
	}
}

// A seal that will not open — a changed session secret, a damaged row — ends the session rather than skip the IdP check.
func TestIDPRefresh_AnUnreadableSealEndsTheSession_C8(t *testing.T) {
	idp := newFakeIDP(t)
	srv, st := newBrokerServer(t, idp)
	_, refresh := login(t, srv.URL)
	sealed := storedIDPRefresh(t, st)
	damaged := sealed[:len(sealed)-2] + "AA"
	if damaged == sealed {
		damaged = sealed[:len(sealed)-2] + "BB"
	}
	if _, err := st.DB().Exec(`UPDATE sessions SET idp_refresh_token = ?`, damaged); err != nil {
		t.Fatalf("damage row: %v", err)
	}
	idp.lastTokenForm = nil

	if status := refreshStatus(t, srv.URL, refresh); status != http.StatusUnauthorized {
		t.Errorf("refresh status = %d, want 401", status)
	}
	if idp.lastTokenForm != nil {
		t.Errorf("IdP was asked with %v, want no request", idp.lastTokenForm)
	}
	var n int
	if err := st.DB().QueryRow(`SELECT COUNT(*) FROM sessions`).Scan(&n); err != nil || n != 0 {
		t.Errorf("sessions = %d (%v), want the chain ended", n, err)
	}
}
