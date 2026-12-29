// Package api exposes the sync protocol over HTTP (Sync-API Spec §4/§5):
// stateless JWT auth (NFR-4.4), trip-membership enforcement (FR-4.5), and
// the push/pull wire format.
package api

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"sync/atomic"
	"time"

	"github.com/golang-jwt/jwt/v5"

	"jitpack/internal/notify"
	"jitpack/internal/store"
	syncpkg "jitpack/internal/sync"
)

const (
	defaultPullLimit = 500
	maxPullLimit     = 1000
	maxPushBatch     = 200
)

// Server wires the sync endpoints. Per-request authentication is
// always against JIT-Pack's own HS256 session tokens (ADR-007); the
// IdP is involved only at login and refresh, inside the OIDC broker.
type Server struct {
	store         *store.Store
	sessionSecret []byte
	// idpSeal keeps the IdP refresh token encrypted at rest; nil in Single-User Mode, which has no broker.
	idpSeal *idpSealer
	// identity is the mode's answer to who is asking and whether anyone
	// else can exist — chosen once, at construction (invariant 5).
	identity identity
	// now is the server's one clock: session expiry, token minting and
	// the fallback tap time all read it. Never nil, see newServer.
	now func() time.Time
	// instance is what /instance/config answers: the currency label
	// (FR-21.9) and whether maps draw tiles (FR-29.17). One value rather
	// than a field each, so no switch of the operator's sits on the Server
	// as a bool a handler could branch on.
	instance InstanceConfigResponse
	// reminderAt is Options.TaskReminderAt, the daily reminder's time.
	reminderAt time.Duration
	hub        *Hub
	wsTickets  *wsTickets
	// oidcConfig is Options.OIDC: nil means the instance has no OIDC
	// login at all, as opposed to one that is not resolved yet.
	oidcConfig *OIDCConfig
	// oidc is the login broker, stored once by ConnectOIDC after the
	// issuer's discovery document and signing keys are both in hand, and
	// read by every auth request — hence atomic. Nil until then.
	oidc atomic.Pointer[oidcBroker]
	// wsIdleOverride shrinks the §9 WebSocket idle timeout
	// (Options.WSIdle); zero means the wsIdleTimeout constant.
	wsIdleOverride time.Duration
	// wsIdleWatch decides the context a single WebSocket read waits on.
	// Never nil, see newServer; replaced only by a test.
	wsIdleWatch idleWatchFunc
	// wsCredentialWatch ends a socket's context once its credential has no
	// time left (Sync-API §7). Never nil; replaced only by a test.
	wsCredentialWatch func(ctx context.Context, left time.Duration) (context.Context, context.CancelFunc)
	// notifier is the notification sub-domain (FR-6.2, NFR-4.6): who a
	// push or a takeover notifies, the daily reminder and Web Push.
	notifier *notify.Notifier
	// version is the release tag this binary was built as (Options.Version);
	// empty in a build that names none.
	version string
	// update answers the FR-23.8 release check, nil where the instance
	// does not make one — which is the default and every build whose
	// version cannot be compared.
	update *updateChecker
	// previews reads pasted links' pages (FR-29.16); nil where the
	// operator turned it off.
	previews LinkPreviewer
	// adminEmails (FR-23.1): the lowercased Options.AdminEmails
	// allowlist, matched against the token's email claim.
	adminEmails map[string]bool
	// logger is the base every request-scoped logger (ARCH-08b) derives
	// from. Never nil, see newServer.
	logger *slog.Logger
}

// WaitDetached blocks until the Web Push deliveries the requests already
// served started have finished, or until ctx is done — notify.Notifier.Wait,
// which says why shutdown needs it. Call it only once the server has stopped
// accepting requests.
func (s *Server) WaitDetached(ctx context.Context) error {
	return s.notifier.Wait(ctx)
}

// RunTaskReminders runs FR-7.11's daily reminder at Options.TaskReminderAt
// and FR-7.18's timed ones until ctx ends — notify.Notifier.RunReminders.
func (s *Server) RunTaskReminders(ctx context.Context) {
	s.notifier.RunReminders(ctx, s.reminderAt)
}

// dailySweepInterval is how often the housekeeping sweeps run (C9f, ADR-110).
const dailySweepInterval = 24 * time.Hour

// RunDailySweeps sweeps expired sessions (C9f) and the change feed (A2, ADR-110) now and daily until ctx ends.
func (s *Server) RunDailySweeps(ctx context.Context) {
	ticker := time.NewTicker(dailySweepInterval)
	defer ticker.Stop()
	s.sweepDaily(ctx, ticker.C)
}

// sweepDaily sweeps once, then once per tick; the tick is a parameter so tests drive it.
func (s *Server) sweepDaily(ctx context.Context, tick <-chan time.Time) {
	for {
		if err := s.store.PurgeExpiredSessions(ctx, s.now()); err != nil && ctx.Err() == nil {
			logger(ctx).Warn("session sweep failed", "error", err)
		}
		if err := s.store.PruneChangeLog(ctx, s.now()); err != nil && ctx.Err() == nil {
			logger(ctx).Warn("change log retention failed", "error", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-tick:
		}
	}
}

// clockOf is a time past midnight on the 24-hour clock, `HH:MM`.
func clockOf(at time.Duration) string {
	return fmt.Sprintf("%02d:%02d", int(at/time.Hour), int(at%time.Hour/time.Minute))
}

// isAdminEmail resolves the FR-23.1 allowlist; a token without an
// email claim simply yields no admin role.
//
// The address only counts when the IdP also asserts that it verified it.
// OIDC Core §5.7 gives `email` no verification guarantee of its own —
// `email_verified` carries that — so on any IdP with self-service
// profiles an unverified claim would let an account name the configured
// admin address and inherit the role on its next request.
func (s *Server) isAdminEmail(email string, verified bool) bool {
	return verified && email != "" && s.adminEmails[strings.ToLower(email)]
}

// newServer applies the Options both modes share. It is the one place a
// field of Options reaches the Server, so a field cannot be honoured by
// one constructor and forgotten by the other.
func newServer(st *store.Store, opts Options) *Server {
	s := &Server{
		store:             st,
		instance:          InstanceConfigResponse{Currency: opts.Currency, MapTiles: !opts.NoMapTiles, Timetable: !opts.NoTimetable, RoutingURL: opts.RoutingURL, ReminderTime: clockOf(opts.TaskReminderAt)},
		reminderAt:        opts.TaskReminderAt,
		wsIdleOverride:    opts.WSIdle,
		wsIdleWatch:       idleDeadline,
		wsCredentialWatch: context.WithTimeout,
		adminEmails:       emailSet(opts.AdminEmails),
		now:               opts.Now,
		version:           opts.Version,
		logger:            opts.Logger,
	}
	// The gate reads s.identity, which both constructors fill in after
	// this one returns — a method value is what makes that legal.
	s.hub = NewHub(st.HeadSeq, s.mayReceiveTripEvents)
	s.wsTickets = newWSTickets()
	if s.now == nil {
		s.now = time.Now
	}
	if s.logger == nil {
		s.logger = slog.Default()
	}
	s.hub.logger = s.logger
	// FR-29.19: a shared position is stamped with the server's clock.
	s.hub.now = func() time.Time { return s.now() }
	if opts.PushClient == nil {
		opts.PushClient = NewPushClient()
	}
	s.notifier = notify.New(st, s.hub, notify.Options{Contact: opts.PushContact, PushClient: opts.PushClient, Now: s.now})
	// After the clock is settled, and reading it through a closure rather
	// than by value: the checker's idea of "a day ago" must be the
	// server's own clock, including the one a test injects (G-4).
	s.update = newUpdateChecker(opts, func() time.Time { return s.now() })
	s.previews = opts.LinkPreviews
	s.oidcConfig = opts.OIDC
	return s
}

// New creates the multi-user Server. The secret signs and validates
// JIT-Pack's own HS256 session tokens (ADR-007): with Options.OIDC set
// the login flow issues them; without it, tokens minted externally with
// the same secret are accepted — which is how the tests drive
// authenticated endpoints directly.
func New(st *store.Store, secret []byte, opts Options) *Server {
	s := newServer(st, opts)
	s.sessionSecret = secret
	seal, err := newIDPSealer(secret)
	if err != nil {
		panic("api.New: idp sealer: " + err.Error()) // fixed AES-256 key size: cannot fail
	}
	s.idpSeal = seal
	s.identity = sessionIdentity{
		keyFunc:      func(*jwt.Token) (any, error) { return secret, nil },
		validMethods: []string{sessionSigningMethod.Alg()},
		accounts:     st,
	}
	return s
}

// NewSingleUser builds a Server for Single-User Mode (Addendum FR-17.2):
// authentication and trip-membership checks are bypassed entirely, and
// every request is attributed to localUserID. This is a startup-time
// choice (FR-17.11), never a per-request toggle: the mode is one value —
// the identity — chosen here, so no handler downstream can ask which mode
// it is running in.
func NewSingleUser(st *store.Store, localUserID string, opts Options) *Server {
	s := newServer(st, opts)
	s.identity = singleUserIdentity{userID: localUserID}
	return s
}

// pattern is the mux's "METHOD /path" spelling. The method stays at the
// registration because it is the server's own; the path comes from wire.go
// because the client needs the same one.
func pattern(method, route string) string { return method + " " + route }

// Handler returns the routed HTTP handler.
func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	// handle is the one place a route reaches the mux, so a route added
	// here cannot forget withLogging — attached at registration, rather
	// than at each handler, because r.Pattern (ARCH-08b's route
	// attribute) is only set once the mux has matched, and every
	// handler below sees it already on r.Context() either way.
	handle := func(method, route string, next http.HandlerFunc) {
		mux.HandleFunc(pattern(method, route), s.withLogging(withRecovery(next)))
	}
	// transfer is handle for a route that moves a file or a whole partition: it gets transferWindow.
	transfer := func(method, route string, next http.HandlerFunc) {
		handle(method, route, withTransferWindow(next))
	}
	// Grouped by scope, because the scope is what the path leads with
	// (NFR-4.14, ADR-027). The paths themselves are declared in wire.go and
	// generated into the client from there; what belongs here is the method
	// and the middleware, which are the server's alone.

	// Trip scope.
	transfer(http.MethodGet, RouteTripSync, s.authed(s.member(s.handlePull)))
	transfer(http.MethodPost, RouteTripSync, s.authed(s.member(s.handlePush)))
	handle(http.MethodGet, RouteTripConflicts, s.authed(s.member(s.handleListConflicts)))
	// The revert half of NFR-4.2a, one endpoint per partition beside its
	// list — a conflict belongs to the partition it was pushed to.
	handle(http.MethodPost, RouteTripConflictRevert, s.authed(s.member(s.handleRevertConflict)))
	// The one server-side part of G-3's lock (FR-5.7): a takeover has to
	// be stamped and has to notify, so it is an RPC rather than a mutation.
	handle(http.MethodPost, RouteTripItemTakeover, s.authed(s.member(s.handleTakeover)))
	handle(http.MethodGet, RouteTripLockEvents, s.authed(s.member(s.handleListLockEvents)))
	handle(http.MethodGet, RouteTripActivity, s.authed(s.member(s.handleTripActivity)))
	transfer(http.MethodGet, RouteTripExportCSV, s.authed(s.member(s.handleExportTripCSV)))
	transfer(http.MethodGet, RouteTripIdeaImage, s.authed(s.member(s.handleGetIdeaImage)))
	transfer(http.MethodPut, RouteTripIdeaImage, s.authed(s.member(s.handlePutIdeaImage)))
	transfer(http.MethodGet, RouteTripIdeaTrack, s.authed(s.member(s.handleGetIdeaTrack)))
	transfer(http.MethodPut, RouteTripIdeaTrack, s.authed(s.member(s.handlePutIdeaTrack)))
	transfer(http.MethodGet, RouteTripExcursionTrack, s.authed(s.member(s.handleGetExcursionTrack)))
	transfer(http.MethodPut, RouteTripExcursionTrack, s.authed(s.member(s.handlePutExcursionTrack)))
	handle(http.MethodPost, RouteTripLinkPreview, s.authed(s.member(s.handleLinkPreview)))
	handle(http.MethodPost, RouteTripLinkPreviewImage, s.authed(s.member(s.handleLinkPreviewImage)))

	// Master scope.
	transfer(http.MethodGet, RouteMasterSync, s.authed(s.handlePullMaster))
	transfer(http.MethodPost, RouteMasterSync, s.authed(s.handlePushMaster))
	handle(http.MethodGet, RouteMasterConflicts, s.authed(s.handleListMasterConflicts))
	handle(http.MethodGet, RouteMasterActivity, s.authed(s.handleMasterActivity))
	handle(http.MethodPost, RouteMasterConflictRevert, s.authed(s.handleRevertMasterConflict))
	handle(http.MethodDelete, RouteMasterTag, s.authed(s.deleteMasterRow(store.TableTags, PathTagID)))
	handle(http.MethodDelete, RouteMasterItem, s.authed(s.deleteMasterRow(store.TableItems, PathItemID)))
	handle(http.MethodPost, RouteMasterItemPrune, s.authed(s.handlePruneMasterItem))
	handle(http.MethodDelete, RouteMasterTemplate, s.authed(s.deleteMasterRow(store.TableTemplates, PathTemplateID)))
	handle(http.MethodDelete, RouteMasterTemplateItem, s.authed(s.deleteMasterRow(store.TableTemplateItems, PathTemplateItemID)))

	// The caller's own scope.
	handle(http.MethodGet, RouteMe, s.authed(s.handleMe))
	handle(http.MethodGet, RouteMeNotificationPrefs, s.authed(s.handleGetNotificationPrefs))
	handle(http.MethodPut, RouteMeNotificationPrefs, s.authed(s.handlePutNotificationPrefs))
	transfer(http.MethodGet, RouteMeExport, s.authed(s.handleExportFull))
	handle(http.MethodPost, RouteMeTokens, s.authed(s.handleMintAPIToken))

	// User scope.
	handle(http.MethodGet, RouteUsers, s.authed(s.handleListUsers))
	transfer(http.MethodGet, RouteUserAvatar, s.handleGetAvatar)
	transfer(http.MethodPut, RouteUserAvatar, s.authed(s.self(s.handlePutAvatar)))
	handle(http.MethodPut, RouteUserDisplayName, s.authed(s.self(s.handlePutDisplayName)))

	// Item scope. Item images (FR-22): GET public like avatars; PUT/DELETE
	// need only authentication (FR-22.6) — items carry no trip role to check.
	transfer(http.MethodGet, RouteItemImage, s.handleGetItemImage)
	transfer(http.MethodPut, RouteItemImage, s.authed(s.handlePutItemImage))
	handle(http.MethodDelete, RouteItemImage, s.authed(s.handleDeleteItemImage))

	// Notification scope.
	handle(http.MethodGet, RouteNotifications, s.authed(s.handleListNotifications))
	handle(http.MethodPost, RouteNotificationRead, s.authed(s.handleMarkNotificationRead))

	// Web Push scope.
	handle(http.MethodGet, RoutePushVAPIDKey, s.authed(s.handleGetVAPIDKey))
	handle(http.MethodPost, RoutePushSubscriptions, s.authed(s.handleRegisterPushSubscription))
	handle(http.MethodDelete, RoutePushSubscriptions, s.authed(s.handleDeletePushSubscription))

	// Admin scope.
	handle(http.MethodGet, RouteAdminUsers, s.authed(s.adminOnly(s.handleAdminUsers)))
	handle(http.MethodPost, RouteAdminDeactivateUser, s.authed(s.adminOnly(s.handleDeactivateUser)))
	handle(http.MethodPost, RouteAdminReactivateUser, s.authed(s.adminOnly(s.handleReactivateUser)))
	handle(http.MethodDelete, RouteAdminResetAvatar, s.authed(s.adminOnly(s.handleAdminResetAvatar)))
	handle(http.MethodDelete, RouteAdminResetDisplayName, s.authed(s.adminOnly(s.handleAdminResetDisplayName)))

	// Instance scope: no caller, no partition.
	handle(http.MethodPost, RouteAuthToken, s.handleAuthToken)
	handle(http.MethodPost, RouteAuthRefresh, s.handleAuthRefresh)
	handle(http.MethodGet, RouteAuthConfig, s.handleAuthConfig)
	handle(http.MethodGet, RouteInstanceConfig, s.handleInstanceConfig)
	handle(http.MethodGet, RouteInstanceUpdate, s.handleInstanceUpdate)
	handle(http.MethodPost, RouteMeWSTicket, s.authed(s.handleMintWSTicket))
	handle(http.MethodGet, RouteWS, s.wsAuth(s.handleWS))
	handle(http.MethodGet, RouteHealth, s.handleHealth)
	return s.sameSite(mux)
}

// sameSite refuses a state-changing request a browser sent for another site's page (FR-17.2): Single-User
// Mode has no credential such a page would be missing. A client that is no browser names no site and passes.
func (s *Server) sameSite(next http.Handler) http.Handler {
	guard := http.NewCrossOriginProtection()
	guard.SetDenyHandler(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		s.logger.Warn("cross-site request refused", "method", r.Method, "origin", r.Header.Get("Origin"), "host", r.Host)
		writeError(w, http.StatusForbidden, ErrForbidden, "cross-site request refused")
	}))
	return guard.Handler(next)
}

// healthTimeout bounds the probe's query. It has to stay under the timeout of
// the image's HEALTHCHECK, so that a stuck database is answered with a 503
// rather than with silence.
const healthTimeout = 3 * time.Second

// handleHealth answers 200 while the database answers and 503 when it does
// not, with an empty body either way. An identity provider that is not ready
// does not change the answer.
func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), healthTimeout)
	defer cancel()
	if err := s.store.Ping(ctx); err != nil {
		// A client that hung up says nothing about the database.
		if r.Context().Err() == nil {
			logger(r.Context()).Warn("health: database did not answer", "error", err)
		}
		w.WriteHeader(http.StatusServiceUnavailable)
		return
	}
	w.WriteHeader(http.StatusOK)
}

type ctxKey int

const (
	userIDKey ctxKey = iota
	// tokenKindKey carries the credential's own kind, so one endpoint —
	// the mint — can refuse to be called by what it produces (FR-23.7).
	tokenKindKey
	// credentialExpiryKey carries when the credential expires, absent for one
	// that never does: a socket outlives its request and has to end by then.
	credentialExpiryKey
	// loggerKey carries the request-scoped *slog.Logger withLogging built
	// (ARCH-08b), so a handler's log line can be tied back to the request
	// it ran inside.
	loggerKey
)

// callerID is the authenticated user id authed stamped onto the request's
// context, or "" when none was (a route reached without that middleware).
func callerID(ctx context.Context) string {
	id, _ := ctx.Value(userIDKey).(string)
	return id
}

// withCredentialExpiry attaches when the caller's credential expires.
func withCredentialExpiry(ctx context.Context, at time.Time) context.Context {
	return context.WithValue(ctx, credentialExpiryKey, at)
}

// credentialExpiry is when the caller's credential expires, or the zero time for one that never does.
func credentialExpiry(ctx context.Context) time.Time {
	at, _ := ctx.Value(credentialExpiryKey).(time.Time)
	return at
}

// withLogger attaches l to ctx for logger to find.
func withLogger(ctx context.Context, l *slog.Logger) context.Context {
	return context.WithValue(ctx, loggerKey, l)
}

// logger is the request-scoped logger withLogging built — carrying
// method, route and request_id, and caller once authed has run — or
// slog.Default() when ctx carries none: a background goroutine, or a
// test that calls a handler directly rather than through Handler().
func logger(ctx context.Context) *slog.Logger {
	if l, ok := ctx.Value(loggerKey).(*slog.Logger); ok {
		return l
	}
	return slog.Default()
}

// requestLogID is a per-request correlation id (ARCH-08b): 8 random bytes,
// hex-encoded, generated here rather than read from an inbound
// X-Request-ID — a header the caller fully controls would let one
// request's log lines be stitched onto another's, or onto none at all.
func requestLogID() string {
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

// withLogging is the one place every route — authenticated or not —
// gets a request-scoped logger on its context, carrying the attributes
// that do not depend on who is asking: method, route (the ServeMux
// pattern r.Pattern, never the raw path or a query — either could repeat
// a row's content) and request_id. It runs as the innermost step of
// registration, below authed/member/adminOnly/self, so every one of
// those — and therefore every handler — sees it already on r.Context();
// authed is the single place downstream that knows a caller, and adds it
// to the same logger rather than this middleware existing twice.
func (s *Server) withLogging(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		l := s.logger.With("method", r.Method, "route", r.Pattern, "request_id", requestLogID())
		next(w, r.WithContext(withLogger(r.Context(), l)))
	}
}

// identityRefusals is the one place a refused identity becomes an HTTP
// answer, for the same reason the broker's table exists: a refusal must
// read the same way at every endpoint that meets it.
var identityRefusals = []errorResponse{
	{errNoBearerToken, http.StatusUnauthorized, ErrUnauthorized, "missing bearer token"},
	{errBadToken, http.StatusUnauthorized, ErrUnauthorized, "invalid token"},
	{errNoTokenSubject, http.StatusUnauthorized, ErrUnauthorized, "token has no subject"},
	{errAccountDeactivated, http.StatusForbidden, ErrAccountDeactivated, "account is deactivated"},
	{errAccountLookup, http.StatusInternalServerError, ErrInternal, "account lookup failed"},
}

func (s *Server) authed(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx, err := s.identity.authenticate(r)
		if err != nil {
			// An unlisted refusal is a bug in this package rather than
			// anything the caller did, so it answers 500 rather than
			// letting an unknown case through as authenticated.
			if !answerFrom(r.Context(), w, identityRefusals, err) {
				writeFailure(r.Context(), w, http.StatusInternalServerError, ErrInternal, "authentication failed", err)
			}
			return
		}
		// The caller is only known from here on, so it is added to the
		// logger withLogging already placed on ctx rather than that
		// middleware running a second time for authenticated routes.
		ctx = withLogger(ctx, logger(ctx).With("caller", callerID(ctx)))
		next(w, r.WithContext(ctx))
	}
}

// adminOnly layers on authed: only instance admins pass (FR-23.2) —
// endpoints reject with 403, the screen is never merely hidden.
func (s *Server) adminOnly(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		userID := callerID(r.Context())
		admin, err := s.store.IsInstanceAdmin(r.Context(), userID)
		if err != nil {
			writeFailure(r.Context(), w, http.StatusInternalServerError, ErrInternal, "admin lookup failed", err)
			return
		}
		if !admin {
			writeError(w, http.StatusForbidden, ErrForbidden, "instance admin role required")
			return
		}
		next(w, r)
	}
}

func (s *Server) member(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		tripID := r.PathValue(PathTripID)
		userID := callerID(r.Context())
		ok, err := s.identity.isMember(r.Context(), tripID, userID)
		if err != nil {
			writeFailure(r.Context(), w, http.StatusInternalServerError, ErrInternal, "membership check failed", err)
			return
		}
		if !ok {
			writeError(w, http.StatusForbidden, ErrForbidden, "not a member of this trip")
			return
		}
		next(w, r)
	}
}

// self restricts a route addressed by {userID} to the account that owns
// it. The path names the target row, so without this the client picks
// whose profile it writes to — and the client's identity claims are never
// trusted (invariant 3). Instance admins reach the same rows through the
// /admin/users/{userID} endpoints, which carry their own authorization.
func (s *Server) self(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		userID := callerID(r.Context())
		if !s.identity.ownsProfile(r, userID) {
			writeError(w, http.StatusForbidden, ErrForbidden, "cannot modify another user's profile")
			return
		}
		next(w, r)
	}
}

func (s *Server) handlePull(w http.ResponseWriter, r *http.Request) {
	q, ok := parsePullQuery(w, r)
	if !ok {
		return
	}
	tripID := r.PathValue(PathTripID)
	page, err := s.store.Pull(r.Context(), tripID, q.cursor, int(q.limit))
	if !pullAnswered(r.Context(), w, err) {
		return
	}
	if q.device != "" {
		recordPull(r, s.store.RecordTripPull(r.Context(), tripID, q.device, page.NextCursor, s.now()))
	}
	writePullPage(w, page)
}

// pullQuery is a pull's parsed query string (Sync-API §4).
type pullQuery struct {
	cursor, limit int64
	// device is the puller's HLC device id, empty when it sent none.
	device string
}

func parsePullQuery(w http.ResponseWriter, r *http.Request) (pullQuery, bool) {
	cursor, err := queryInt(r, "cursor", 0)
	if err != nil {
		writeError(w, http.StatusUnprocessableEntity, ErrValidation, "cursor must be an integer")
		return pullQuery{}, false
	}
	limit, err := queryInt(r, "limit", defaultPullLimit)
	if err != nil || limit < 1 || limit > maxPullLimit {
		writeError(w, http.StatusUnprocessableEntity, ErrValidation, "limit must be 1..1000")
		return pullQuery{}, false
	}
	device := r.URL.Query().Get("device")
	if device != "" && !syncpkg.ValidDeviceID(device) {
		writeError(w, http.StatusUnprocessableEntity, ErrValidation, "device must be 8 lowercase hex characters")
		return pullQuery{}, false
	}
	return pullQuery{cursor: cursor, limit: limit, device: device}, true
}

// pullAnswered writes the error a failed pull owes and reports whether the pull succeeded.
func pullAnswered(ctx context.Context, w http.ResponseWriter, err error) bool {
	if err == nil {
		return true
	}
	writeStoreError(ctx, w, err, "pull failed")
	return false
}

// recordPull logs a position that could not be stored; the pull is served regardless (ADR-110).
func recordPull(r *http.Request, err error) {
	if err != nil {
		logger(r.Context()).Warn("record pull position failed", "error", err)
	}
}

func writePullPage(w http.ResponseWriter, page store.PullPage) {
	out := PullResponse{Changes: []PullChange{}, NextCursor: page.NextCursor, HasMore: page.HasMore}
	for _, c := range page.Changes {
		out.Changes = append(out.Changes, PullChange{
			Seq: c.Seq, Table: c.Table, ID: c.ID, Deleted: c.Deleted, Row: c.Row,
		})
	}
	writeJSON(w, out)
}

func (s *Server) handlePush(w http.ResponseWriter, r *http.Request) {
	tripID := r.PathValue(PathTripID)
	userID := callerID(r.Context())
	out, pushed, ok := applyPushBatch(w, r, s.now(), func(m syncpkg.Mutation) (store.MutationResult, error) {
		return s.store.ApplyMutation(r.Context(), tripID, userID, m)
	}, func(m syncpkg.Mutation) (int64, error) {
		return s.store.RepairRefused(r.Context(), tripID, userID, m)
	})
	if !ok {
		return
	}
	writeJSON(w, out)

	// Ephemeral G-3 lock events first (§7 fast path), then the
	// trip.changed ping so clients pull the persisted state.
	s.notifyLockEvents(tripID, userID, pushed)
	if out.PullHint.NextCursor > 0 {
		s.hub.NotifyTripChanged(tripID, out.PullHint.NextCursor)
	}
	// FR-6.2 side effects last — FR-17.3: no second party in Single-User
	// Mode, so no detection at all.
	if s.identity.hasSecondParty() {
		s.notifier.Pushed(r.Context(), tripID, userID, landedMutations(pushed))
	}
}

// landedMutations are the mutations of a push that changed the trip — the
// ones a side effect is owed for.
func landedMutations(pushed []pushedMutation) []syncpkg.Mutation {
	out := make([]syncpkg.Mutation, 0, len(pushed))
	for _, p := range pushed {
		if p.landed() {
			out = append(out, p.mut)
		}
	}
	return out
}

// notifyLockEvents emits item.locked/item.unlocked for state changes
// that touched packing_now. Over-notifying on merges is fine — the
// events are ephemeral hints, clients converge via pull (§7).
func (s *Server) notifyLockEvents(tripID, userID string, pushed []pushedMutation) {
	for _, p := range pushed {
		m := p.mut
		if !p.landed() || m.Table != store.TableTripItems {
			continue
		}
		state, ok := m.Fields[syncpkg.FieldState].(string)
		if !ok {
			continue
		}
		name, _ := m.Fields["name"].(string)
		if state == syncpkg.StatePackingNow {
			s.hub.NotifyItemLocked(tripID, m.ID, userID, name)
		} else {
			s.hub.NotifyItemUnlocked(tripID, m.ID, userID, name)
		}
	}
}

// pushedMutation is one mutation of a push together with the verdict it got.
// The side effects that run after the push read the two as one value, so a
// mutation refused before the store saw it cannot hand its neighbour's
// verdict to the next one.
type pushedMutation struct {
	mut     syncpkg.Mutation
	outcome MutationOutcome
}

// landed reports whether the mutation changed the trip — applied whole or
// merged in part — which is what earns a side effect.
func (p pushedMutation) landed() bool {
	return p.outcome == OutcomeApplied || p.outcome == OutcomeMerged
}

// The two lines an operator searches the log for (docs/troubleshooting.md).
const (
	msgRequestFailed   = "request failed"
	msgMutationRefused = "mutation refused"
)

// logUnknown stands in the log for a table or op the server does not have: the
// string is the client's, of any content and length.
const logUnknown = "unknown"

func knownTable(table string) string {
	if store.IsSyncTable(table) {
		return table
	}
	return logUnknown
}

func knownOp(op syncpkg.Op) string {
	switch op {
	case syncpkg.OpUpsert, syncpkg.OpInsert, syncpkg.OpDelete:
		return string(op)
	}
	return logUnknown
}

// applyPushBatch decodes the push envelope and applies each mutation via
// apply, judging clocks against now. It answers every mutation twice in
// step: once on the wire, once as a pushedMutation for the side effects. A
// mutation refused here rather than by apply goes through repair, so the
// device gets the server's row back (ADR-031). It reports ok=false after
// writing an error response itself.
func applyPushBatch(
	w http.ResponseWriter,
	r *http.Request,
	now time.Time,
	apply func(syncpkg.Mutation) (store.MutationResult, error),
	repair func(syncpkg.Mutation) (int64, error),
) (PushResponse, []pushedMutation, bool) {
	var req PushRequest
	if err := decodeJSON(w, r, maxPushBodyBytes, &req); err != nil {
		writeDecodeError(w, err, "malformed push envelope")
		return PushResponse{}, nil, false
	}
	if len(req.Mutations) > maxPushBatch {
		writeError(w, http.StatusUnprocessableEntity, ErrValidation,
			fmt.Sprintf("batch exceeds %d mutations", maxPushBatch))
		return PushResponse{}, nil, false
	}

	var out PushResponse
	pushed := make([]pushedMutation, 0, len(req.Mutations))
	// inLog is apart from res.Error, which may quote a key the client sent.
	answer := func(mut syncpkg.Mutation, res MutationResult, inLog string) {
		if res.Outcome == OutcomeRejected {
			logger(r.Context()).Warn(msgMutationRefused, "table", knownTable(mut.Table), "reason", inLog, "op", knownOp(mut.Op))
		}
		out.Results = append(out.Results, res)
		pushed = append(pushed, pushedMutation{mut: mut, outcome: res.Outcome})
	}
	hint := func(seq int64) {
		if seq > out.PullHint.NextCursor {
			out.PullHint.NextCursor = seq
		}
	}
	repaired := func(mut syncpkg.Mutation) bool {
		seq, err := repair(mut)
		if err != nil {
			writeFailure(r.Context(), w, http.StatusInternalServerError, ErrInternal, "push failed", err)
			return false
		}
		hint(seq)
		return true
	}
	for _, m := range req.Mutations {
		mut := syncpkg.Mutation{
			MutationID: m.MutationID, Op: syncpkg.Op(m.Op), Table: m.Table,
			ID: m.ID, Fields: m.Fields, HLC: syncpkg.HLC(m.HLC),
		}
		// Invariant 3 reaches the clock too: it is a client value that
		// decides who wins, and one outside the format (Sync-API §3) sorts
		// above every real clock rather than failing to sort. Refused before
		// the store sees it, like the mark below.
		if !syncpkg.Valid(mut.HLC) {
			answer(mut, MutationResult{
				MutationID: m.MutationID, Outcome: OutcomeRejected,
				Error: string(store.ReasonMalformedHLC),
			}, string(store.ReasonMalformedHLC))
			if !repaired(mut) {
				return PushResponse{}, nil, false
			}
			continue
		}
		// C3: a clock from a device dated far ahead would outrank every honest write until that date arrives.
		if syncpkg.Ahead(mut.HLC, now) {
			answer(mut, MutationResult{
				MutationID: m.MutationID, Outcome: OutcomeRejected,
				Error: string(store.ReasonClockAhead),
			}, string(store.ReasonClockAhead))
			if !repaired(mut) {
				return PushResponse{}, nil, false
			}
			continue
		}
		// FR-28.9: refused by length before the store sees it, so the client
		// is told which field was wrong rather than meeting a CHECK.
		if err := capMark(&mut); err != nil {
			answer(mut, MutationResult{
				MutationID: m.MutationID, Outcome: OutcomeRejected, Error: err.Error(),
			}, err.Error())
			if !repaired(mut) {
				return PushResponse{}, nil, false
			}
			continue
		}
		res, err := apply(mut)
		switch {
		case errors.Is(err, store.ErrUnknownTable), errors.Is(err, store.ErrUnknownColumn):
			sentinel := store.ErrUnknownTable
			if errors.Is(err, store.ErrUnknownColumn) {
				sentinel = store.ErrUnknownColumn
			}
			answer(mut, MutationResult{
				MutationID: m.MutationID, Outcome: OutcomeRejected, Error: err.Error(),
			}, sentinel.Error())
			if !repaired(mut) {
				return PushResponse{}, nil, false
			}
			continue
		case err != nil:
			writeFailure(r.Context(), w, http.StatusInternalServerError, ErrInternal, "push failed", err)
			return PushResponse{}, nil, false
		}
		// Sync-API §5: a refusal carries its reason, so the client can say
		// what happened instead of parking the mutation in silence. The
		// vocabulary is the store's; the sentence is the client's, because
		// only it knows the user's language.
		answer(mut, MutationResult{
			MutationID: res.MutationID, Outcome: MutationOutcome(res.Outcome),
			Conflicts: toWireConflicts(res.Conflicts), Error: string(res.Reason),
		}, string(res.Reason))
		hint(res.Seq)
	}
	return out, pushed, true
}

func toWireConflicts(conflicts []syncpkg.Conflict) []MutationConflict {
	if len(conflicts) == 0 {
		return nil
	}
	out := make([]MutationConflict, len(conflicts))
	for i, c := range conflicts {
		out[i] = MutationConflict{Field: c.Field, LosingValue: c.LosingValue, WinningValue: c.WinningValue}
	}
	return out
}

func queryInt(r *http.Request, key string, fallback int64) (int64, error) {
	raw := r.URL.Query().Get(key)
	if raw == "" {
		return fallback, nil
	}
	return strconv.ParseInt(raw, 10, 64)
}
