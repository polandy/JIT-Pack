package api

import (
	"context"
	"log/slog"
	"net/http"
	"strings"
	"time"
)

// Options are the startup-time choices an operator makes for a Server,
// passed to whichever constructor the mode calls for (invariant 5). They
// are read once, at construction: a Server is not reconfigured while it
// serves, and there is no per-request equivalent of any of them.
//
// The zero value is a complete configuration — every field's zero means
// "the documented default", named beside it.
type Options struct {
	// Currency is the instance-wide ISO-4217 label amounts carry
	// (FR-21.9). Empty leaves them unit-less; an unnamed currency is
	// not a default one.
	Currency string
	// PushContact is the RFC 8292 sub claim shown to push services,
	// e.g. "mailto:ops@example.com". Empty falls back to
	// defaultPushContact.
	PushContact string
	// PushClient carries the Web Push deliveries. Nil means NewPushClient,
	// which reaches public addresses only; a test hands in one that can
	// reach a push service on loopback.
	PushClient *http.Client
	// WSIdle shrinks the §9 WebSocket idle timeout, so a test does not
	// have to hold a socket for five minutes to see it reaped. Zero
	// means wsIdleTimeout.
	WSIdle time.Duration
	// AdminEmails declares which accounts hold the instance-admin role
	// (FR-23.1), matched case-insensitively against the token's email
	// claim. The list is authoritative in both directions and is
	// stamped into users.is_instance_admin at every login. Multi-user
	// mode only: Single-User Mode presents no token to match against.
	AdminEmails []string
	// Now overrides the server's clock (G-4). Nil means real UTC time,
	// which is what production passes — the field exists so a test can
	// assert an exact timestamp instead of asserting one is non-empty.
	Now func() time.Time
	// Version is what this build calls itself — the release tag the
	// image was built from, e.g. "v0.10.0". Empty, or anything that is
	// not a release tag, leaves the FR-23.8 check off: a build with no
	// version has nothing to compare against.
	Version string
	// UpdateCheck turns on the FR-23.8 release check. Off by default,
	// and the default is the decision: a self-hosted, offline-first
	// instance does not contact GitHub unless its operator says so.
	UpdateCheck bool
	// UpdateFeedURL overrides where that check reads its answer, so a
	// test can drive every one of its states without a network. Empty
	// means defaultUpdateFeedURL, which is what production passes.
	UpdateFeedURL string
	// LinkPreviews reads pasted links' pages for FR-29.16. Nil turns the
	// preview off: the route answers "not configured", which the client
	// takes as "do not ask again". cmd/jitpackd sets it unless the
	// operator switches it off.
	LinkPreviews LinkPreviewer
	// NoMapTiles turns off the maps' background tiles (FR-29.17): the
	// instance's config says so, and every device draws a track's line
	// alone. Off by default — the zero value draws tiles, which the
	// device fetches from swisstopo and OpenStreetMap itself (ADR-085).
	NoMapTiles bool
	// NoTimetable turns off the connection search (FR-29.18): the
	// instance's config says so, and a device offers the link and the hand
	// fields alone. Off by default — the zero value offers the search,
	// which the device asks transport.opendata.ch itself (ADR-086).
	NoTimetable bool
	// RoutingURL is the BRouter a device asks for paths when it edits a
	// route (FR-29.20, ADR-088); the instance's config hands it on. Empty
	// turns routing off, so a device joins a route's points by straight
	// lines. cmd/jitpackd sets the public BRouter unless the operator
	// switches it off or names another.
	RoutingURL string
	// TaskReminderAt is when FR-7.11's daily reminder runs, past midnight
	// in the server's zone: RunTaskReminders keeps to it, and the
	// instance's config names it to the task sheet (FR-7.18). The zero
	// value is midnight; cmd/jitpackd sets notify.DefaultTaskReminderAt
	// unless the operator names another.
	TaskReminderAt time.Duration
	// OIDC turns on the /auth/token, /auth/refresh and /auth/config
	// endpoints, brokering logins against the discovered IdP as a
	// confidential client (client_secret_basic, ADR-007). They answer 503
	// until Server.ConnectOIDC has resolved the issuer (ADR-109). Nil
	// leaves them answering "not configured", which is how the tests drive
	// authenticated endpoints with externally minted tokens. Multi-user
	// mode only: Single-User Mode bypasses authentication entirely.
	OIDC *OIDCConfig
	// Logger is what every request-scoped logger (ARCH-08b) derives
	// from — method, route and request_id, plus caller once authed has
	// run — and where the hub, ConnectOIDC and the JWKS refresh write their own lines. Nil means slog.Default(), which is what cmd/jitpackd passes
	// since it never builds a *slog.Logger of its own.
	Logger *slog.Logger
}

// OIDCConfig is the operator's confidential-client registration. The
// issuer is the one IdP endpoint configured; the broker's endpoints and
// signing keys are resolved from it by Server.ConnectOIDC, which keeps
// retrying while the issuer is unreachable (ADR-109). The client secret
// never leaves the server.
type OIDCConfig struct {
	// Issuer is the IdP's issuer URL, matched byte for byte against the
	// discovery document's own (see FetchDiscovery).
	Issuer   string
	ClientID string
	// ClientSecret authenticates JIT-Pack itself at the token endpoint.
	ClientSecret string
	// RetryWait pauses ConnectOIDC between two failed attempts, returning
	// early with ctx's error once ctx ends. Nil means a real timer, which
	// is what cmd/jitpackd passes — the field exists so a test can step the
	// backoff without sleeping through it.
	RetryWait func(ctx context.Context, d time.Duration) error
}

// emailSet lowercases the FR-23.1 allowlist for matching.
func emailSet(emails []string) map[string]bool {
	set := make(map[string]bool, len(emails))
	for _, e := range emails {
		set[strings.ToLower(e)] = true
	}
	return set
}
