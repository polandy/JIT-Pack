package main

import (
	"errors"
	"fmt"
	"net"
	"net/url"
	"os"
	"strings"
	"time"

	"jitpack/internal/api"
	"jitpack/internal/linkpreview"
	"jitpack/internal/notify"
)

// The database's path is read by the server and by `jitpackd backup` (§4a).
const (
	envDBPath     = "JITPACK_DB_PATH"
	defaultDBPath = "jitpack.db"
)

// envSkipMigrationSnapshot is named again in the refusal it gets an operator
// past (§4a).
const envSkipMigrationSnapshot = "JITPACK_SKIP_MIGRATION_SNAPSHOT"

// currencyCodeLen is ISO 4217's alphabetic code length.
const currencyCodeLen = 3

// Config holds the startup-time configuration read from environment
// variables (PRD Section 2: declarative, twelve-factor style).
type Config struct {
	Listen      string // JITPACK_LISTEN, default ":8080"
	DBPath      string // JITPACK_DB_PATH, default "jitpack.db"
	SingleUser  bool   // JITPACK_SINGLE_USER, "true" enables
	LocalUserID string // JITPACK_LOCAL_USER_ID, required when SingleUser

	// SkipMigrationSnapshot migrates the database without first writing a
	// snapshot of it beside it (NFR-4.5).
	SkipMigrationSnapshot bool // JITPACK_SKIP_MIGRATION_SNAPSHOT, "true" enables

	// SessionSecret signs the HS256 session tokens JIT-Pack issues for
	// its own API (ADR-007). Required in multi-user mode: with the OIDC
	// broker configured it signs what the broker hands out after login,
	// and without one it validates externally minted tokens (tests,
	// scripted deployments).
	SessionSecret string // JITPACK_SESSION_SECRET

	// OIDC login broker (ADR-007, Sync-API §2). The issuer is the only
	// endpoint the operator provides — authorize/token/JWKS/userinfo are
	// resolved from {issuer}/.well-known/openid-configuration at startup.
	// JIT-Pack is a confidential client (client_secret_basic), so the
	// secret lives here, server-side, never in the SPA.
	OIDCIssuer       string // JITPACK_OIDC_ISSUER, no trailing slash
	OIDCClientID     string // JITPACK_OIDC_CLIENT_ID
	OIDCClientSecret string // JITPACK_OIDC_CLIENT_SECRET

	// Web Push (NFR-4.6): operator contact for the VAPID sub claim,
	// e.g. "mailto:ops@example.com". Optional — the keys themselves are
	// self-generated on first use.
	PushContact string // JITPACK_PUSH_CONTACT

	// Currency the instance's amounts are in (FR-21.9): an ISO-4217
	// code such as "CHF". Empty ⇒ amounts stay unit-less, which is what
	// every instance did before this existed. No conversion is implied —
	// the value is a label on a number, and one number is one currency.
	Currency string // JITPACK_CURRENCY

	// WebRoot is the built client bundle this process serves beside the
	// API, on the same origin (ADR-043) — the published image sets it, so
	// one container is the whole app. Empty ⇒ the binary serves the API
	// alone, which is what it did before and what a deployment fronting the
	// SPA with its own web server still wants.
	WebRoot string // JITPACK_WEB_ROOT

	// UpdateCheck turns on the FR-23.8 release check: once a day, the
	// server asks GitHub whether a newer release exists and M17 says so.
	// Off unless the value is exactly "true" — a self-hosted, offline-first
	// instance contacts nothing its operator did not ask it to.
	UpdateCheck bool // JITPACK_UPDATE_CHECK, "true" enables

	// LinkPreviews lets the server read a pasted link's page for its title,
	// description and picture (FR-29.16). On unless the value is "false" —
	// the one outbound request that is on by default (ADR-082).
	LinkPreviews bool // JITPACK_LINK_PREVIEWS, "false" disables

	// MapTiles lets a device draw a map's background tiles, which it
	// fetches from swisstopo and OpenStreetMap itself (FR-29.17). On
	// unless the value is "false" (ADR-085).
	MapTiles bool // JITPACK_MAP_TILES, "false" disables

	// Timetable lets a device search the Swiss public-transport timetable
	// when it adds a connection, asking transport.opendata.ch itself
	// (FR-29.18, ADR-086). On unless the value is "false".
	Timetable bool // JITPACK_TIMETABLE, "false" disables

	// RoutingURL is the BRouter a device asks for paths when it edits a
	// route (FR-29.20, ADR-088): the public one unless JITPACK_ROUTING_URL
	// names another, and empty where JITPACK_ROUTING is "false".
	RoutingURL string // JITPACK_ROUTING, JITPACK_ROUTING_URL

	// Instance admins (FR-23.1): comma-separated e-mail addresses,
	// matched case-insensitively against the verified email the UserInfo
	// endpoint reports at login. Empty ⇒ the feature is dormant.
	AdminEmails []string // JITPACK_ADMIN_EMAILS

	// TaskReminderAt is when FR-7.11's daily reminder runs, as a time of
	// day in the server's own time zone (the TZ variable): "HH:MM",
	// default 06:00 (notify.DefaultTaskReminderAt).
	TaskReminderAt time.Duration // JITPACK_TASK_REMINDER_TIME
}

// LoadConfig reads configuration from the environment. It returns an
// error if the combination of values is invalid (e.g. multi-user mode
// without a session secret).
func LoadConfig() (Config, error) {
	return loadConfigFrom(os.Getenv)
}

func loadConfigFrom(getenv func(string) string) (Config, error) {
	c := Config{
		Listen:      envOr(getenv, "JITPACK_LISTEN", ":8080"),
		DBPath:      envOr(getenv, envDBPath, defaultDBPath),
		SingleUser:  getenv("JITPACK_SINGLE_USER") == envTrue,
		LocalUserID: getenv("JITPACK_LOCAL_USER_ID"),

		SessionSecret: getenv("JITPACK_SESSION_SECRET"),

		OIDCIssuer:       strings.TrimRight(getenv("JITPACK_OIDC_ISSUER"), "/"),
		OIDCClientID:     getenv("JITPACK_OIDC_CLIENT_ID"),
		OIDCClientSecret: getenv("JITPACK_OIDC_CLIENT_SECRET"),

		PushContact: getenv("JITPACK_PUSH_CONTACT"),

		SkipMigrationSnapshot: getenv(envSkipMigrationSnapshot) == envTrue,

		WebRoot: getenv("JITPACK_WEB_ROOT"),

		UpdateCheck: getenv("JITPACK_UPDATE_CHECK") == envTrue,

		AdminEmails: splitList(getenv("JITPACK_ADMIN_EMAILS")),
	}

	currency, err := parseCurrency(getenv("JITPACK_CURRENCY"))
	if err != nil {
		return Config{}, err
	}
	c.Currency = currency

	at, err := parseReminderTime(getenv("JITPACK_TASK_REMINDER_TIME"))
	if err != nil {
		return Config{}, err
	}
	c.TaskReminderAt = at

	previews, err := parseOnByDefault("JITPACK_LINK_PREVIEWS", getenv("JITPACK_LINK_PREVIEWS"))
	if err != nil {
		return Config{}, err
	}
	c.LinkPreviews = previews

	tiles, err := parseOnByDefault("JITPACK_MAP_TILES", getenv("JITPACK_MAP_TILES"))
	if err != nil {
		return Config{}, err
	}
	c.MapTiles = tiles

	timetable, err := parseOnByDefault("JITPACK_TIMETABLE", getenv("JITPACK_TIMETABLE"))
	if err != nil {
		return Config{}, err
	}
	c.Timetable = timetable

	routing, err := parseRouting(getenv("JITPACK_ROUTING"), getenv("JITPACK_ROUTING_URL"))
	if err != nil {
		return Config{}, err
	}
	c.RoutingURL = routing

	if c.SingleUser {
		if c.LocalUserID == "" {
			return Config{}, errors.New("JITPACK_LOCAL_USER_ID is required in single-user mode")
		}
		return c, nil
	}

	if c.SessionSecret == "" {
		return Config{}, errors.New("JITPACK_SESSION_SECRET is required in multi-user mode (it signs the sessions JIT-Pack issues, see ADR-007)")
	}

	oidcVars := []string{c.OIDCIssuer, c.OIDCClientID, c.OIDCClientSecret}
	oidcSet := 0
	for _, v := range oidcVars {
		if v != "" {
			oidcSet++
		}
	}
	if oidcSet > 0 && oidcSet < len(oidcVars) {
		return Config{}, errors.New("JITPACK_OIDC_ISSUER, JITPACK_OIDC_CLIENT_ID, and JITPACK_OIDC_CLIENT_SECRET must be set together")
	}
	return c, nil
}

// parseCurrency normalises an ISO-4217 code and refuses anything else.
// A malformed value is an error rather than a silent fallback to "no
// currency": the only visible effect of the fallback would be a missing
// label, which names neither the cause nor the fix.
func parseCurrency(raw string) (string, error) {
	code := strings.ToUpper(strings.TrimSpace(raw))
	if code == "" {
		return "", nil
	}
	if len(code) != currencyCodeLen {
		return "", errors.New("JITPACK_CURRENCY must be a three-letter ISO 4217 code such as CHF, or unset")
	}
	for _, r := range code {
		if r < 'A' || r > 'Z' {
			return "", errors.New("JITPACK_CURRENCY must be a three-letter ISO 4217 code such as CHF, not a symbol")
		}
	}
	return code, nil
}

// parseReminderTime reads "HH:MM" as an offset from midnight; unset is the
// default. A malformed value is an error for parseCurrency's reason: the
// fallback's only visible effect would be a reminder at the wrong hour.
func parseReminderTime(raw string) (time.Duration, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return notify.DefaultTaskReminderAt, nil
	}
	t, err := time.Parse("15:04", raw)
	if err != nil {
		return 0, errors.New("JITPACK_TASK_REMINDER_TIME must be a time of day such as 06:00, or unset")
	}
	return time.Duration(t.Hour())*time.Hour + time.Duration(t.Minute())*time.Minute, nil
}

// The two words a switch takes: an opt-in is exactly envTrue, and a switch
// that is on by default is turned off by exactly envFalse.
const (
	envTrue  = "true"
	envFalse = "false"
)

// parseOnByDefault reads a switch that is on by default — one that makes
// a request to another host. Anything but "true", "false" or unset refuses
// to start: an operator who meant off and misspelled it must not be left
// with the request being made.
func parseOnByDefault(name, raw string) (bool, error) {
	switch strings.TrimSpace(raw) {
	case "", envTrue:
		return true, nil
	case envFalse:
		return false, nil
	}
	return false, fmt.Errorf("%s must be true or false, or unset (on)", name)
}

// DefaultRoutingURL is the public BRouter a device asks unless the operator
// names another (ADR-088).
const DefaultRoutingURL = "https://brouter.de/brouter"

// parseRouting reads the routing switch and its address: the address, the
// public BRouter where none is named, or empty where routing is off. An
// address that is not an absolute http(s) URL refuses to start, as a
// misspelt switch does.
func parseRouting(on, raw string) (string, error) {
	enabled, err := parseOnByDefault("JITPACK_ROUTING", on)
	if err != nil || !enabled {
		return "", err
	}
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return DefaultRoutingURL, nil
	}
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" {
		return "", fmt.Errorf("JITPACK_ROUTING_URL must be an http(s) address, got %q", raw)
	}
	return raw, nil
}

func envOr(getenv func(string) string, key, fallback string) string {
	if v := getenv(key); v != "" {
		return v
	}
	return fallback
}

// splitList parses a comma-separated env value, trimming whitespace and
// dropping empty entries; nil for an unset variable.
func splitList(raw string) []string {
	if raw == "" {
		return nil
	}
	var out []string
	for part := range strings.SplitSeq(raw, ",") {
		if p := strings.TrimSpace(part); p != "" {
			out = append(out, p)
		}
	}
	return out
}

// apiOptions is c's fields translated into api.Options — every one but
// OIDC, which main sets only once discovery against OIDCIssuer has
// succeeded, not something this pure a translation can do.
func (c Config) apiOptions(version string) api.Options {
	opts := api.Options{
		Currency:    c.Currency,
		PushContact: c.PushContact,
		AdminEmails: c.AdminEmails,
		Version:     version,
		UpdateCheck: c.UpdateCheck,
		NoMapTiles:  !c.MapTiles,
		NoTimetable: !c.Timetable,
		RoutingURL:  c.RoutingURL,

		TaskReminderAt: c.TaskReminderAt,
	}
	if c.LinkPreviews {
		opts.LinkPreviews = linkpreview.NewFetcher()
	}
	return opts
}

// singleUserExposed reports whether Single-User Mode, which authenticates
// nobody, listens beyond loopback (C9g); main warns loudly when it does.
func (c Config) singleUserExposed() bool {
	if !c.SingleUser {
		return false
	}
	host, _, err := net.SplitHostPort(c.Listen)
	if err != nil {
		return true
	}
	if host == "localhost" {
		return false
	}
	ip := net.ParseIP(host)
	return ip == nil || !ip.IsLoopback()
}

// banners is the startup line for every optional feature c turns on, in
// the order main prints them.
func (c Config) banners(version string) []string {
	var lines []string
	if c.LinkPreviews {
		lines = append(lines, "link previews on: pasted links' pages are read from the internet "+
			"(FR-29.16, JITPACK_LINK_PREVIEWS=false turns this off)")
	}
	if c.MapTiles {
		lines = append(lines, "map tiles on: devices fetch them from swisstopo and OpenStreetMap "+
			"(FR-29.17, JITPACK_MAP_TILES=false turns this off)")
	}
	if c.Timetable {
		lines = append(lines, "timetable on: devices search transport.opendata.ch for connections "+
			"(FR-29.18, JITPACK_TIMETABLE=false turns this off)")
	}
	if c.RoutingURL != "" {
		lines = append(lines, fmt.Sprintf("routing on: devices ask %s for paths when a route is edited "+
			"(FR-29.20, JITPACK_ROUTING=false turns this off)", c.RoutingURL))
	}
	if c.UpdateCheck {
		// The build names itself in the line, because that is the half an
		// operator cannot otherwise see: an image built without a release
		// tag makes no check at all (FR-23.8).
		lines = append(lines, fmt.Sprintf("release check on, this build is %q (an untagged build makes no check)", version))
	}
	if len(c.AdminEmails) > 0 {
		lines = append(lines, fmt.Sprintf("instance admins: %d address(es) (FR-23.1)", len(c.AdminEmails)))
	}
	if c.Currency != "" {
		lines = append(lines, fmt.Sprintf("amounts are labelled %s (FR-21.9)", c.Currency))
	}
	return lines
}
