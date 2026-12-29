package api

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"net/http"
	"sync"
	"time"
)

// wsTicketTTL is how long a ticket stays redeemable: long enough for the dial that follows its fetch.
const wsTicketTTL = 30 * time.Second

// wsTicket is what a redeemed ticket stands for: its caller, until when.
type wsTicket struct {
	userID  string
	expires time.Time
	// credentialExpires is when the credential that fetched the ticket ends; zero for never.
	credentialExpires time.Time
}

// wsTickets holds the unspent tickets in memory: a restart only costs a client one more fetch.
type wsTickets struct {
	mu      sync.Mutex
	pending map[string]wsTicket
}

func newWSTickets() *wsTickets {
	return &wsTickets{pending: map[string]wsTicket{}}
}

// issue mints a ticket for userID, whose credential ends at credentialExpires, and sweeps the expired ones, which bounds the map by the fetch rate.
func (t *wsTickets) issue(userID string, credentialExpires, now time.Time) string {
	b := make([]byte, 32)
	rand.Read(b) // crypto/rand.Read never fails on supported platforms
	value := base64.RawURLEncoding.EncodeToString(b)
	t.mu.Lock()
	defer t.mu.Unlock()
	for k, v := range t.pending {
		if !now.Before(v.expires) {
			delete(t.pending, k)
		}
	}
	t.pending[value] = wsTicket{userID: userID, expires: now.Add(wsTicketTTL), credentialExpires: credentialExpires}
	return value
}

// redeem spends the ticket and returns what it stands for; an unknown, spent or expired one yields false.
func (t *wsTickets) redeem(value string, now time.Time) (wsTicket, bool) {
	t.mu.Lock()
	defer t.mu.Unlock()
	ticket, ok := t.pending[value]
	delete(t.pending, value)
	if !ok || !now.Before(ticket.expires) {
		return wsTicket{}, false
	}
	return ticket, true
}

// handleMintWSTicket answers the authenticated caller with a ticket for one WebSocket dial (Sync-API §7).
func (s *Server) handleMintWSTicket(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, WSTicket{
		Ticket:    s.wsTickets.issue(callerID(r.Context()), credentialExpiry(r.Context()), s.now()),
		ExpiresIn: int(wsTicketTTL.Seconds()),
	})
}

// ticketIdentity resolves a dial's ticket into the context authed would have built, or answers the refusal.
func (s *Server) ticketIdentity(w http.ResponseWriter, r *http.Request, value string) (context.Context, bool) {
	ticket, ok := s.wsTickets.redeem(value, s.now())
	if !ok {
		writeError(w, http.StatusUnauthorized, ErrUnauthorized, "unknown or expired ticket")
		return nil, false
	}
	if !s.identity.isActive(r.Context(), ticket.userID) {
		writeError(w, http.StatusForbidden, ErrAccountDeactivated, errAccountDeactivated.Error())
		return nil, false
	}
	ctx := withCredentialExpiry(context.WithValue(r.Context(), userIDKey, ticket.userID), ticket.credentialExpires)
	return withLogger(ctx, logger(ctx).With("caller", ticket.userID)), true
}

// credentialExpiryKey carries when the caller's credential expires: a socket outlives its request and has to end by then.
type credentialExpiryKey struct{}

// withCredentialExpiry attaches when the caller's credential expires.
func withCredentialExpiry(ctx context.Context, at time.Time) context.Context {
	return context.WithValue(ctx, credentialExpiryKey{}, at)
}

// credentialExpiry is when the caller's credential expires, or the zero time for one that never does.
func credentialExpiry(ctx context.Context) time.Time {
	at, _ := ctx.Value(credentialExpiryKey{}).(time.Time)
	return at
}
