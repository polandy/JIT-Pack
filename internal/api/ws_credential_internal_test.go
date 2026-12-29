package api

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/golang-jwt/jwt/v5"
)

// Sync-API §7: a socket ends with the credential that opened it. The clock is the server's injected one, far
// enough ahead that the JWT library's own check of the real one never decides a case.
var credentialNow = time.Date(2099, 1, 1, 10, 0, 0, 0, time.UTC)

// credentialWatch is what the handler asked to be ended when, and the means to end it.
type credentialWatch struct {
	left   time.Duration
	expire context.CancelFunc
}

func newCredentialServer(t *testing.T) (*httptest.Server, chan credentialWatch) {
	t.Helper()
	s, _ := newKeepaliveServer(t, 0, nil)
	s.now = func() time.Time { return credentialNow }
	watched := make(chan credentialWatch, 1)
	s.wsCredentialWatch = func(ctx context.Context, left time.Duration) (context.Context, context.CancelFunc) {
		ctx, cancel := context.WithCancel(ctx)
		watched <- credentialWatch{left: left, expire: cancel}
		return ctx, cancel
	}
	srv := httptest.NewServer(s.Handler())
	t.Cleanup(srv.Close)
	return srv, watched
}

func credentialToken(t *testing.T, claims jwt.MapClaims) string {
	t.Helper()
	claims["sub"] = "user-a"
	return signedWith(t, sessionSigningMethod, "keepalive-test-secret", claims)
}

// dialCredential opens a socket with the bearer on the dial, or through a ticket the bearer fetched.
func dialCredential(t *testing.T, ctx context.Context, srv *httptest.Server, bearer string, byTicket bool) *websocket.Conn {
	t.Helper()
	header := http.Header{"Authorization": {"Bearer " + bearer}}
	target := "ws" + strings.TrimPrefix(srv.URL, "http") + RouteWS
	if byTicket {
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, srv.URL+RouteMeWSTicket, nil)
		if err != nil {
			t.Fatal(err)
		}
		req.Header = header
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatalf("ticket: %v", err)
		}
		defer resp.Body.Close()
		var ticket WSTicket
		if err := json.NewDecoder(resp.Body).Decode(&ticket); err != nil || ticket.Ticket == "" {
			t.Fatalf("ticket = %+v, status %d, err %v", ticket, resp.StatusCode, err)
		}
		target += "?" + url.Values{WSQueryTicket: {ticket.Ticket}}.Encode()
		header = nil
	}
	ws, _, err := websocket.Dial(ctx, target, &websocket.DialOptions{HTTPHeader: header})
	if err != nil {
		t.Fatalf("dial: %v", err)
	}
	t.Cleanup(func() { ws.CloseNow() })
	// The pong says the handler is past the point where it arms the watch.
	if err := ws.Write(ctx, websocket.MessageText, []byte(`{"ping":true}`)); err != nil {
		t.Fatalf("write ping: %v", err)
	}
	readUntilPong(t, ctx, ws)
	return ws
}

func TestWS_ASocketIsClosedWhenTheCredentialThatOpenedItExpires(t *testing.T) {
	for name, byTicket := range map[string]bool{"by header": false, "by ticket": true} {
		t.Run(name, func(t *testing.T) {
			// A backstop, not a timing constraint: every step is an event this test causes.
			ctx, cancel := context.WithTimeout(t.Context(), 30*time.Second)
			defer cancel()
			srv, watched := newCredentialServer(t)
			bearer := credentialToken(t, jwt.MapClaims{claimExp: credentialNow.Add(sessionAccessTTL).Unix()})
			ws := dialCredential(t, ctx, srv, bearer, byTicket)

			select {
			case w := <-watched:
				if w.left != sessionAccessTTL {
					t.Errorf("socket may live %s, want the credential's remaining %s", w.left, sessionAccessTTL)
				}
				w.expire()
			default:
				t.Fatal("nothing bounds the socket by its credential's expiry")
			}
			if _, _, err := ws.Read(ctx); err == nil || ctx.Err() != nil {
				t.Errorf("read after the expiry = %v (ctx %v), want the socket closed", err, ctx.Err())
			}
		})
	}
}

// FR-23.7: an API token minted without a lifetime bounds nothing.
func TestWS_ACredentialWithoutAnExpiryDoesNotBoundTheSocket(t *testing.T) {
	ctx, cancel := context.WithTimeout(t.Context(), 30*time.Second)
	defer cancel()
	srv, watched := newCredentialServer(t)
	dialCredential(t, ctx, srv, credentialToken(t, jwt.MapClaims{claimKind: APITokenKind}), true)

	select {
	case w := <-watched:
		t.Errorf("socket bounded to %s, want no bound", w.left)
	default:
	}
}
