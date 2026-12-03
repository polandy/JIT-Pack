package api_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/url"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/coder/websocket"

	"jitpack/internal/api"
)

// A WebSocket dial cannot carry a header from a browser, and a session token in
// the URL lands in proxy logs and browser history. The socket therefore takes a
// one-time ticket the client fetched with its header (Sync-API §7, review C8).

// mintWSTicket fetches a ticket for the bearer and returns it.
func mintWSTicket(t *testing.T, baseURL, bearer string) api.WSTicket {
	t.Helper()
	resp, raw := doJSON(t, http.MethodPost, baseURL+api.RouteMeWSTicket, bearer, nil)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("ticket: status = %d, want 200, body %s", resp.StatusCode, raw)
	}
	var out api.WSTicket
	if err := json.Unmarshal(raw, &out); err != nil {
		t.Fatalf("decode ticket: %v (%s)", err, raw)
	}
	return out
}

// dialWithTicket dials the socket with the ticket in the query and returns the status the upgrade answered.
func dialWithTicket(t *testing.T, baseURL, ticket string) (*websocket.Conn, int) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	u := "ws" + strings.TrimPrefix(baseURL, "http") + api.RouteWS + "?" +
		url.Values{api.WSQueryTicket: {ticket}}.Encode()
	ws, resp, err := websocket.Dial(ctx, u, nil)
	if err != nil {
		if resp == nil {
			t.Fatalf("dial: %v", err)
		}
		return nil, resp.StatusCode
	}
	t.Cleanup(func() { ws.CloseNow() })
	return ws, http.StatusSwitchingProtocols
}

func TestWSTicket_OpensTheSocketAsTheCallerWhoFetchedIt_C8(t *testing.T) {
	srv := newTestServer(t)

	ticket := mintWSTicket(t, srv.URL, token(t, userA, testSecret))
	if ticket.Ticket == "" || ticket.ExpiresIn <= 0 {
		t.Fatalf("ticket = %+v, want a value and a positive lifetime", ticket)
	}
	ws, status := dialWithTicket(t, srv.URL, ticket.Ticket)
	if status != http.StatusSwitchingProtocols {
		t.Fatalf("dial status = %d, want 101", status)
	}

	// Subscribing to user-a's trip proves the socket is user-a's: the hub admits members only.
	wsSendMsg(t, ws, map[string]any{"subscribe": []string{"trip:" + trip}})
	if evt := wsReadMsg(t, ws); evt["type"] != "presence" {
		t.Fatalf("type = %v, want presence", evt["type"])
	}
}

func TestWSTicket_IsSpentByItsFirstDial_C8(t *testing.T) {
	srv := newTestServer(t)
	ticket := mintWSTicket(t, srv.URL, token(t, userA, testSecret))
	if _, status := dialWithTicket(t, srv.URL, ticket.Ticket); status != http.StatusSwitchingProtocols {
		t.Fatalf("first dial status = %d, want 101", status)
	}

	if _, status := dialWithTicket(t, srv.URL, ticket.Ticket); status != http.StatusUnauthorized {
		t.Errorf("second dial status = %d, want 401 — a ticket read from a log must open nothing", status)
	}
}

func TestWSTicket_ExpiresUnspent_C8(t *testing.T) {
	var offset atomic.Int64
	base := time.Date(2026, 12, 3, 10, 0, 0, 0, time.UTC)
	srv, _, _ := newSeededServer(t, api.Options{
		Now: func() time.Time { return base.Add(time.Duration(offset.Load())) },
	})
	ticket := mintWSTicket(t, srv.URL, token(t, userA, testSecret))

	offset.Store(int64(time.Duration(ticket.ExpiresIn)*time.Second + time.Second))

	if _, status := dialWithTicket(t, srv.URL, ticket.Ticket); status != http.StatusUnauthorized {
		t.Errorf("dial status = %d, want 401 for a ticket past its lifetime", status)
	}
}

func TestWSTicket_UnknownTicketIsRefused_C8(t *testing.T) {
	srv := newTestServer(t)

	if _, status := dialWithTicket(t, srv.URL, "never-issued"); status != http.StatusUnauthorized {
		t.Errorf("dial status = %d, want 401", status)
	}
}

func TestWSTicket_MintingNeedsASession_C8(t *testing.T) {
	srv := newTestServer(t)

	resp, raw := doJSON(t, http.MethodPost, srv.URL+api.RouteMeWSTicket, "", nil)

	if resp.StatusCode != http.StatusUnauthorized {
		t.Errorf("status = %d, want 401, body %s", resp.StatusCode, raw)
	}
}

// FR-23.3: an account deactivated between fetching a ticket and dialling with it gets no socket.
func TestWSTicket_DeactivatedAfterMinting_Is403_C8(t *testing.T) {
	srv, st := newTestServerWithStore(t)
	ticket := mintWSTicket(t, srv.URL, token(t, userA, testSecret))
	if _, err := st.DB().Exec(
		`UPDATE users SET deactivated_at = '2026-08-30T10:00:00Z' WHERE id = ?`, userA); err != nil {
		t.Fatalf("deactivate: %v", err)
	}

	if _, status := dialWithTicket(t, srv.URL, ticket.Ticket); status != http.StatusForbidden {
		t.Errorf("dial status = %d, want 403", status)
	}
}

func TestWS_SessionTokenInTheQueryIsNoLongerAccepted_C8(t *testing.T) {
	srv := newTestServer(t)

	resp, _ := doJSON(t, http.MethodGet, srv.URL+api.RouteWS+"?token="+token(t, userA, testSecret), "", nil)

	if resp.StatusCode != http.StatusUnauthorized {
		t.Errorf("status = %d, want 401 — a session token must not travel in a URL", resp.StatusCode)
	}
}

// Mode 5: Single-User Mode mints and honours a ticket too, so the client dials one way in both server modes.
func TestWSTicket_SingleUserModeDialsWithATicket_C8(t *testing.T) {
	srv, _ := newSingleUserTestServer(t)

	ticket := mintWSTicket(t, srv.URL, "")

	if _, status := dialWithTicket(t, srv.URL, ticket.Ticket); status != http.StatusSwitchingProtocols {
		t.Errorf("dial status = %d, want 101", status)
	}
}
