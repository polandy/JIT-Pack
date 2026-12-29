// push.go serves Web Push's endpoints (NFR-4.6): the VAPID
// public key and the subscription registration. Delivery is internal/notify's.

package api

import (
	"net/http"
	"net/netip"
	"net/url"
	"strconv"

	"jitpack/internal/linkpreview"
	"jitpack/internal/store"
)

// handleGetVAPIDKey serves GET /api/v1/push/vapid-key — the public key
// the browser needs as applicationServerKey for pushManager.subscribe.
func (s *Server) handleGetVAPIDKey(w http.ResponseWriter, r *http.Request) {
	pub, err := s.notifier.VAPIDPublicKey(r.Context())
	if err != nil {
		writeFailure(r.Context(), w, http.StatusInternalServerError, ErrInternal, "vapid keys unavailable", err)
		return
	}
	writeJSON(w, VAPIDKeyResponse{Key: pub})
}

// pushSubscriptionBody mirrors the browser's PushSubscription.toJSON().
type pushSubscriptionBody struct {
	Endpoint string `json:"endpoint"`
	Keys     struct {
		P256dh string `json:"p256dh"`
		Auth   string `json:"auth"`
	} `json:"keys"`
}

// What the two subscription endpoints answer with, each from two places:
// a body that would not decode, and one that decoded without the field.
const (
	msgSubscriptionFieldsRequired = "endpoint and keys required"
	msgEndpointRequired           = "endpoint required"
)

// msgEndpointNotPublic refuses a subscription no browser's push service hands out.
const msgEndpointNotPublic = "endpoint must be a public https address"

// NewPushClient is the client Web Push deliveries go through: a subscription's
// endpoint is an address a user chose, so it dials public addresses only and
// follows no redirect (ADR-082).
func NewPushClient() *http.Client {
	transport := linkpreview.PublicTransport()
	// A transport with its own dialer speaks HTTP/1.1 unless told otherwise, and push services speak HTTP/2.
	transport.ForceAttemptHTTP2 = true
	return &http.Client{
		Transport:     transport,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
}

// httpsPort is the one port a push service answers on.
const httpsPort = 443

// publicHTTPS reports whether endpoint can be a push service's. A name is
// taken as it is: where it resolves is judged at the dial.
func publicHTTPS(endpoint string) bool {
	u, err := url.Parse(endpoint)
	if err != nil || u.Scheme != "https" || u.Hostname() == "" {
		return false
	}
	if port := u.Port(); port != "" && port != strconv.Itoa(httpsPort) {
		return false
	}
	addr, err := netip.ParseAddr(u.Hostname())
	return err != nil || linkpreview.PublicOnly(netip.AddrPortFrom(addr, httpsPort))
}

// handleRegisterPushSubscription serves POST /api/v1/push/subscriptions.
func (s *Server) handleRegisterPushSubscription(w http.ResponseWriter, r *http.Request) {
	userID := callerID(r.Context())
	var body pushSubscriptionBody
	if err := decodeJSON(w, r, maxJSONBodyBytes, &body); err != nil {
		writeDecodeError(w, err, msgSubscriptionFieldsRequired)
		return
	}
	if body.Endpoint == "" || body.Keys.P256dh == "" || body.Keys.Auth == "" {
		writeError(w, http.StatusUnprocessableEntity, ErrValidation, msgSubscriptionFieldsRequired)
		return
	}
	if !publicHTTPS(body.Endpoint) {
		writeError(w, http.StatusUnprocessableEntity, ErrValidation, msgEndpointNotPublic)
		return
	}
	err := s.store.SavePushSubscription(r.Context(), store.PushSubscription{
		UserID: userID, Endpoint: body.Endpoint, P256dh: body.Keys.P256dh, Auth: body.Keys.Auth,
	})
	if err != nil {
		writeFailure(r.Context(), w, http.StatusInternalServerError, ErrInternal, "save subscription failed", err)
		return
	}
	writeJSON(w, OKResponse{OK: true})
}

// handleDeletePushSubscription serves DELETE /api/v1/push/subscriptions
// with {"endpoint": "..."} — the M17 opt-out. Owner-scoped.
func (s *Server) handleDeletePushSubscription(w http.ResponseWriter, r *http.Request) {
	userID := callerID(r.Context())
	var body struct {
		Endpoint string `json:"endpoint"`
	}
	if err := decodeJSON(w, r, maxJSONBodyBytes, &body); err != nil {
		writeDecodeError(w, err, msgEndpointRequired)
		return
	}
	if body.Endpoint == "" {
		writeError(w, http.StatusUnprocessableEntity, ErrValidation, msgEndpointRequired)
		return
	}
	if err := s.store.DeleteUserPushSubscription(r.Context(), userID, body.Endpoint); err != nil {
		writeFailure(r.Context(), w, http.StatusInternalServerError, ErrInternal, "delete subscription failed", err)
		return
	}
	writeJSON(w, OKResponse{OK: true})
}
