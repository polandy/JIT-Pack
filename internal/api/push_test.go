package api_test

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"jitpack/internal/api"
	"jitpack/internal/store"
)

// NFR-4.6: Web Push against a fake push service — real VAPID signing and
// RFC 8291 encryption end to end, only the push-service URL is local.

// fakePushService records incoming web-push deliveries.
type fakePushService struct {
	srv      *httptest.Server
	received chan *http.Request
	status   int
	// held, when non-nil, keeps every delivery inside the handler until
	// it is closed — a push service that has not answered yet.
	held chan struct{}
}

func newFakePushService(t *testing.T, status int) *fakePushService {
	t.Helper()
	f := &fakePushService{received: make(chan *http.Request, 4), status: status}
	f.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		f.received <- r.Clone(context.Background())
		if f.held != nil {
			<-f.held
		}
		w.WriteHeader(f.status)
	}))
	t.Cleanup(f.srv.Close)
	return f
}

// holdDeliveries makes every delivery block after it has been recorded,
// and returns the release. Registered as a cleanup as well, because
// httptest's own Close waits for the handler this is holding.
func (f *fakePushService) holdDeliveries(t *testing.T) (release func()) {
	t.Helper()
	f.held = make(chan struct{})
	var once sync.Once
	release = func() { once.Do(func() { close(f.held) }) }
	t.Cleanup(release)
	return release
}

// delivered is the delivery the server made, read once WaitDetached has said
// every delivery is done — so its absence is a fact, not a timeout. It
// relies on handlePush starting the delivery before the handler returns,
// which is when the buffered push response reaches the client: a Flush
// before notifier.Pushed would let WaitDetached run ahead of it.
func (f *fakePushService) delivered(t *testing.T, apiSrv *api.Server) *http.Request {
	t.Helper()
	if err := apiSrv.WaitDetached(context.Background()); err != nil {
		t.Fatalf("WaitDetached: %v", err)
	}
	select {
	case r := <-f.received:
		return r
	default:
		t.Fatal("no web push delivery")
		return nil
	}
}

// The browser half of a subscription, valid enough for RFC 8291 to encrypt to.
const (
	testP256dh = "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM"
	testAuth   = "tBHItJI5svbpez7KI4CCXg"
)

// newPushTestServer is newTestServerWithAPI delivering through a plain
// client, so the fake push service on loopback can be reached at all.
func newPushTestServer(t *testing.T) (*httptest.Server, *store.Store, *api.Server) {
	t.Helper()
	return newSeededServer(t, api.Options{PushClient: http.DefaultClient})
}

// storeSubscription puts a subscription on a loopback push service into the
// store, past the registration that refuses one.
func storeSubscription(t *testing.T, st *store.Store, user, endpoint string) {
	t.Helper()
	if err := st.SavePushSubscription(context.Background(), store.PushSubscription{
		UserID: user, Endpoint: endpoint, P256dh: testP256dh, Auth: testAuth,
	}); err != nil {
		t.Fatal(err)
	}
}

// registerSubscription registers a browser-shaped subscription for user.
// The keys are a valid P-256 point + auth secret (needed for RFC 8291
// encryption to succeed); generated once with the webpush-go test vector
// shape: any real browser subscription works, these are throwaways.
func registerSubscription(t *testing.T, srv *httptest.Server, user, endpoint string) {
	t.Helper()
	resp, raw := doJSON(t, http.MethodPost, srv.URL+"/api/v1/push/subscriptions",
		token(t, user, testSecret), map[string]any{
			"endpoint": endpoint,
			"keys": map[string]string{
				"p256dh": testP256dh,
				"auth":   testAuth,
			},
		})
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("register status = %d (body %s)", resp.StatusCode, raw)
	}
}

func TestWebPush_DeliveredOnNotification(t *testing.T) {
	srv, st, apiSrv := newPushTestServer(t)
	push := newFakePushService(t, http.StatusCreated)
	storeSubscription(t, st, userB, push.srv.URL+"/sub-1")
	seedItem(t, srv, "item-1", "Zelt")

	pushAs(t, srv, userA, mutation("item-1", "m-delegate", "upsert",
		map[string]any{"packer_user_id": userB}, "0000000002000-0000-aaaaaaaa"))

	r := push.delivered(t, apiSrv)
	if auth := r.Header.Get("Authorization"); auth == "" {
		t.Error("delivery missing VAPID Authorization header")
	}
	if enc := r.Header.Get("Content-Encoding"); enc != "aes128gcm" {
		t.Errorf("Content-Encoding = %q, want aes128gcm (RFC 8291)", enc)
	}
	if r.Header.Get("TTL") == "" {
		t.Error("delivery missing TTL header")
	}
}

func TestWebPush_GoneSubscriptionIsDropped(t *testing.T) {
	srv, st, apiSrv := newPushTestServer(t)
	push := newFakePushService(t, http.StatusGone)
	storeSubscription(t, st, userB, push.srv.URL+"/sub-gone")
	seedItem(t, srv, "item-1", "Zelt")

	pushAs(t, srv, userA, mutation("item-1", "m-delegate", "upsert",
		map[string]any{"packer_user_id": userB}, "0000000002000-0000-aaaaaaaa"))

	// WaitDetached inside delivered says the send has finished acting on
	// the 410; without it, reading the subscriptions would need a poll.
	push.delivered(t, apiSrv)

	if subs := subscriptions(t, st, userB); len(subs) != 0 {
		t.Fatalf("gone subscription still registered: %+v", subs)
	}
}

// NFR-4.6 shutdown budget: WaitDetached is bounded, so a push service
// that never answers cannot hold the process open — and bounded is not
// the same as never waiting, which is why each of the two calls below is
// checked against the subscription rather than against its own return.
// The push service answers 410 and is held there, so "the work has
// finished" has a visible consequence to be read for.
func TestWebPush_WaitDetachedGivesUpWithTheContext(t *testing.T) {
	srv, st, apiSrv := newPushTestServer(t)
	push := newFakePushService(t, http.StatusGone)
	release := push.holdDeliveries(t)
	storeSubscription(t, st, userB, push.srv.URL+"/sub-slow")
	seedItem(t, srv, "item-1", "Zelt")

	pushAs(t, srv, userA, mutation("item-1", "m-delegate", "upsert",
		map[string]any{"packer_user_id": userB}, "0000000002000-0000-aaaaaaaa"))
	// The delivery is in the push service's hands and held there; it
	// arrives, so the receive needs no deadline of its own.
	<-push.received

	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if err := apiSrv.WaitDetached(ctx); !errors.Is(err, context.Canceled) {
		t.Errorf("WaitDetached = %v, want context.Canceled", err)
	}
	if n := len(subscriptions(t, st, userB)); n != 1 {
		t.Errorf("subscriptions while the delivery is held = %d, want 1 — "+
			"WaitDetached returned an error over work that was already done", n)
	}

	// And once the delivery lands it answers nil, having actually waited:
	// the 410 has been acted on by the time it returns.
	release()
	if err := apiSrv.WaitDetached(context.Background()); err != nil {
		t.Errorf("WaitDetached after release = %v, want nil", err)
	}
	if n := len(subscriptions(t, st, userB)); n != 0 {
		t.Errorf("subscriptions after the drain = %d, want 0", n)
	}
}

// subscriptions reads userpush registrations straight from the store —
// there is no endpoint that lists them, by design (M17 offers the opt-out
// for the device it runs on, never a roster).
func subscriptions(t *testing.T, st *store.Store, user string) []store.PushSubscription {
	t.Helper()
	subs, err := st.PushSubscriptions(context.Background(), user)
	if err != nil {
		t.Fatal(err)
	}
	return subs
}

func TestWebPush_VAPIDKeyStableAcrossRequests(t *testing.T) {
	srv := newTestServer(t)

	fetch := func() string {
		resp, raw := doJSON(t, http.MethodGet, srv.URL+"/api/v1/push/vapid-key",
			token(t, userA, testSecret), nil)
		if resp.StatusCode != http.StatusOK {
			t.Fatalf("vapid-key status = %d", resp.StatusCode)
		}
		var out map[string]string
		if err := json.Unmarshal(raw, &out); err != nil {
			t.Fatal(err)
		}
		return out["key"]
	}

	first := fetch()
	if first == "" {
		t.Fatal("empty VAPID public key")
	}
	if second := fetch(); second != first {
		t.Errorf("VAPID key changed between requests: %q vs %q", first, second)
	}
}

func TestWebPush_DeleteSubscriptionOwnerScoped(t *testing.T) {
	srv, st := newTestServerWithStore(t)
	registerSubscription(t, srv, userB, "https://push.example/sub-b")

	// A foreign user cannot unregister B's device.
	resp, _ := doJSON(t, http.MethodDelete, srv.URL+"/api/v1/push/subscriptions",
		token(t, userA, testSecret), map[string]string{"endpoint": "https://push.example/sub-b"})
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("delete status = %d", resp.StatusCode)
	}
	if subs, _ := st.PushSubscriptions(context.Background(), userB); len(subs) != 1 {
		t.Fatalf("foreign delete removed the subscription")
	}

	resp, _ = doJSON(t, http.MethodDelete, srv.URL+"/api/v1/push/subscriptions",
		token(t, userB, testSecret), map[string]string{"endpoint": "https://push.example/sub-b"})
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("own delete status = %d", resp.StatusCode)
	}
	if subs, _ := st.PushSubscriptions(context.Background(), userB); len(subs) != 0 {
		t.Errorf("own delete left subscription behind: %+v", subs)
	}
}

// NFR-4.6: the endpoint is an address a user chose, and the server must not become their way into its own network (ADR-082).
func TestWebPush_ASubscriptionOffThePublicHTTPSWebIsRefused_NFR4_6(t *testing.T) {
	cases := map[string]string{
		"plain http":         "http://push.example/sub",
		"loopback":           "https://127.0.0.1/sub",
		"loopback, own port": "https://127.0.0.1:8080/sub",
		"loopback as IPv6":   "https://[::1]/sub",
		"the home network":   "https://192.168.1.1/sub",
		"carrier-grade NAT":  "https://100.64.0.1/sub",
		"a port not dialled": "https://push.example:8443/sub",
		"another scheme":     "file:///etc/passwd",
		"no host":            "https:///sub",
		"not an address":     "https://%zz/sub",
	}
	for name, endpoint := range cases {
		t.Run(name, func(t *testing.T) {
			srv, st := newTestServerWithStore(t)
			resp, raw := doJSON(t, http.MethodPost, srv.URL+api.RoutePushSubscriptions,
				token(t, userA, testSecret), map[string]any{
					"endpoint": endpoint, "keys": map[string]string{"p256dh": testP256dh, "auth": testAuth},
				})
			if resp.StatusCode != http.StatusUnprocessableEntity {
				t.Errorf("status = %d, want 422 (body %s)", resp.StatusCode, raw)
			}
			if subs := subscriptions(t, st, userA); len(subs) != 0 {
				t.Errorf("stored = %+v, want nothing", subs)
			}
		})
	}
}

// A name says nothing about where it resolves, and rows from before the check are still there: the dial decides.
func TestWebPush_ADeliveryIntoTheServersOwnNetworkIsNotDialled_NFR4_6(t *testing.T) {
	srv, st, apiSrv := newTestServerWithAPI(t)
	push := newFakePushService(t, http.StatusGone)
	storeSubscription(t, st, userB, push.srv.URL+"/by-address")
	storeSubscription(t, st, userB, strings.Replace(push.srv.URL, "127.0.0.1", "localhost", 1)+"/by-name")
	seedItem(t, srv, "item-1", "Zelt")

	pushAs(t, srv, userA, mutation("item-1", "m-delegate", "upsert",
		map[string]any{"packer_user_id": userB}, "0000000002000-0000-aaaaaaaa"))
	if err := apiSrv.WaitDetached(context.Background()); err != nil {
		t.Fatalf("WaitDetached: %v", err)
	}

	select {
	case r := <-push.received:
		t.Errorf("delivered to %s, want no connection to loopback", r.URL.Path)
	default:
	}
	// The positive signal: the notification that owes the delivery exists.
	var created int
	if err := st.DB().QueryRow(`SELECT count(*) FROM notifications WHERE user_id = ?`, userB).Scan(&created); err != nil {
		t.Fatal(err)
	}
	if created != 1 {
		t.Errorf("notifications for %s = %d, want 1", userB, created)
	}
}

// The first hop is public, the second would be wherever the push service says.
func TestWebPush_ARedirectIsNotFollowed_NFR4_6(t *testing.T) {
	inner := newFakePushService(t, http.StatusCreated)
	outer := httptest.NewServer(http.RedirectHandler(inner.srv.URL+"/internal", http.StatusFound))
	t.Cleanup(outer.Close)
	client := api.NewPushClient()
	client.Transport = http.DefaultTransport

	resp, err := client.Post(outer.URL, "application/octet-stream", nil)
	if err != nil {
		t.Fatalf("post: %v", err)
	}
	resp.Body.Close()

	if resp.StatusCode != http.StatusFound || len(inner.received) != 0 {
		t.Errorf("status = %d, inner requests = %d; want the redirect itself and no second request",
			resp.StatusCode, len(inner.received))
	}
}
