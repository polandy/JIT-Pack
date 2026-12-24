package main

import (
	"errors"
	"reflect"
	"strings"
	"testing"
	"time"

	"jitpack/internal/api"
)

// The configuration surface follows the session-brokering model (ADR-007):
// JIT-Pack always signs its own session tokens (JITPACK_SESSION_SECRET), and
// the OIDC group — issuer, client id, client secret — configures the login
// broker on top. The issuer is the only OIDC endpoint the operator provides;
// authorize/token/JWKS/userinfo all come from its discovery document.
// defaultReminder is FR-7.11's reminder time when nothing sets it.
const defaultReminder = 6 * time.Hour

func TestLoadConfig(t *testing.T) {
	oidc := map[string]string{
		"JITPACK_SESSION_SECRET":     "s3cret",
		"JITPACK_OIDC_ISSUER":        "https://auth.example.com",
		"JITPACK_OIDC_CLIENT_ID":     "jitpack",
		"JITPACK_OIDC_CLIENT_SECRET": "confidential",
	}

	tests := []struct {
		name    string
		env     map[string]string
		want    Config
		wantErr string
	}{
		{
			name: "multi-user with defaults",
			env:  map[string]string{"JITPACK_SESSION_SECRET": "s3cret"},
			want: Config{
				TaskReminderAt: defaultReminder,
				LinkPreviews:   true,
				MapTiles:       true,
				Timetable:      true,
				RoutingURL:     DefaultRoutingURL,
				Listen:         ":8080",
				DBPath:         "jitpack.db",
				SessionSecret:  "s3cret",
			},
		},
		{
			name: "multi-user custom listen and db",
			env: map[string]string{
				"JITPACK_SESSION_SECRET": "s3cret",
				"JITPACK_LISTEN":         ":9090",
				"JITPACK_DB_PATH":        "/data/app.db",
			},
			want: Config{
				TaskReminderAt: defaultReminder,
				LinkPreviews:   true,
				MapTiles:       true,
				Timetable:      true,
				RoutingURL:     DefaultRoutingURL,
				Listen:         ":9090",
				DBPath:         "/data/app.db",
				SessionSecret:  "s3cret",
			},
		},
		{
			// ADR-043: the published image sets this, an operator fronting
			// the SPA with their own web server leaves it unset, and both
			// are ordinary configurations rather than modes.
			name: "web root served beside the API",
			env: map[string]string{
				"JITPACK_SESSION_SECRET": "s3cret",
				"JITPACK_WEB_ROOT":       "/srv/web",
			},
			want: Config{
				TaskReminderAt: defaultReminder,
				LinkPreviews:   true,
				MapTiles:       true,
				Timetable:      true,
				RoutingURL:     DefaultRoutingURL,
				Listen:         ":8080",
				DBPath:         "jitpack.db",
				SessionSecret:  "s3cret",
				WebRoot:        "/srv/web",
			},
		},
		{
			name: "single-user mode",
			env: map[string]string{
				"JITPACK_SINGLE_USER":   "true",
				"JITPACK_LOCAL_USER_ID": "solo",
			},
			want: Config{
				TaskReminderAt: defaultReminder,
				LinkPreviews:   true,
				MapTiles:       true,
				Timetable:      true,
				RoutingURL:     DefaultRoutingURL,
				Listen:         ":8080",
				DBPath:         "jitpack.db",
				SingleUser:     true,
				LocalUserID:    "solo",
			},
		},
		{
			name: "multi-user with OIDC broker",
			env:  oidc,
			want: Config{
				TaskReminderAt:   defaultReminder,
				Listen:           ":8080",
				DBPath:           "jitpack.db",
				SessionSecret:    "s3cret",
				OIDCIssuer:       "https://auth.example.com",
				OIDCClientID:     "jitpack",
				OIDCClientSecret: "confidential",
				LinkPreviews:     true,
				MapTiles:         true,
				Timetable:        true,
				RoutingURL:       DefaultRoutingURL,
			},
		},
		{
			// Discovery URLs are built by appending to the issuer, so a
			// trailing slash would produce double-slash paths.
			name: "issuer trailing slash trimmed",
			env: merge(oidc, map[string]string{
				"JITPACK_OIDC_ISSUER": "https://auth.example.com/",
			}),
			want: Config{
				TaskReminderAt:   defaultReminder,
				Listen:           ":8080",
				DBPath:           "jitpack.db",
				SessionSecret:    "s3cret",
				OIDCIssuer:       "https://auth.example.com",
				OIDCClientID:     "jitpack",
				OIDCClientSecret: "confidential",
				LinkPreviews:     true,
				MapTiles:         true,
				Timetable:        true,
				RoutingURL:       DefaultRoutingURL,
			},
		},
		{
			name: "admin emails parsed and trimmed (FR-23.1)",
			env: map[string]string{
				"JITPACK_SESSION_SECRET": "s3cret",
				"JITPACK_ADMIN_EMAILS":   "andy@example.com, sarah@example.com ,,",
			},
			want: Config{
				TaskReminderAt: defaultReminder,
				LinkPreviews:   true,
				MapTiles:       true,
				Timetable:      true,
				RoutingURL:     DefaultRoutingURL,
				Listen:         ":8080",
				DBPath:         "jitpack.db",
				SessionSecret:  "s3cret",
				AdminEmails:    []string{"andy@example.com", "sarah@example.com"},
			},
		},
		{
			name:    "multi-user missing session secret",
			env:     map[string]string{},
			wantErr: "JITPACK_SESSION_SECRET is required",
		},
		{
			// The session secret signs what the broker issues; OIDC config
			// alone cannot stand in for it.
			name: "multi-user OIDC without session secret",
			env: merge(oidc, map[string]string{
				"JITPACK_SESSION_SECRET": "",
			}),
			wantErr: "JITPACK_SESSION_SECRET is required",
		},
		{
			name: "OIDC group incomplete",
			env: merge(oidc, map[string]string{
				"JITPACK_OIDC_CLIENT_SECRET": "",
			}),
			wantErr: "must be set together",
		},
		{
			name: "single-user missing local user ID",
			env: map[string]string{
				"JITPACK_SINGLE_USER": "true",
			},
			wantErr: "JITPACK_LOCAL_USER_ID is required",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			getenv := func(key string) string { return tt.env[key] }
			got, err := loadConfigFrom(getenv)

			if tt.wantErr != "" {
				if err == nil {
					t.Fatalf("expected error containing %q, got nil", tt.wantErr)
				}
				if !contains(err.Error(), tt.wantErr) {
					t.Fatalf("error %q does not contain %q", err.Error(), tt.wantErr)
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if !reflect.DeepEqual(got, tt.want) {
				t.Fatalf("got %+v, want %+v", got, tt.want)
			}
		})
	}
}

func merge(base, override map[string]string) map[string]string {
	out := make(map[string]string, len(base)+len(override))
	for k, v := range base {
		out[k] = v
	}
	for k, v := range override {
		out[k] = v
	}
	return out
}

func contains(s, substr string) bool {
	return len(s) >= len(substr) && searchString(s, substr)
}

func searchString(s, substr string) bool {
	for i := 0; i <= len(s)-len(substr); i++ {
		if s[i:i+len(substr)] == substr {
			return true
		}
	}
	return false
}

// FR-21.9: the instance names the currency its amounts are in, or names
// none. A typo must not quietly become "no currency" — the label would
// simply be missing and nothing would say why.
func TestLoadConfig_Currency(t *testing.T) {
	cases := []struct {
		name    string
		raw     string
		want    string
		wantErr bool
	}{
		{name: "unset means unit-less amounts", raw: "", want: ""},
		{name: "an ISO-4217 code is taken as given", raw: "CHF", want: "CHF"},
		{name: "lower case is normalised, not refused", raw: "eur", want: "EUR"},
		{name: "surrounding space is trimmed", raw: "  GBP ", want: "GBP"},
		{name: "a currency symbol is refused", raw: "€", wantErr: true},
		{name: "a two-letter code is refused", raw: "CH", wantErr: true},
		{name: "a four-letter code is refused", raw: "CHFX", wantErr: true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			env := map[string]string{
				"JITPACK_SINGLE_USER":   "true",
				"JITPACK_LOCAL_USER_ID": "local",
				"JITPACK_CURRENCY":      tc.raw,
			}
			cfg, err := loadConfigFrom(func(key string) string { return env[key] })
			if tc.wantErr {
				if err == nil {
					t.Fatalf("loadConfigFrom(%q) = nil error, want a refusal", tc.raw)
				}
				return
			}
			if err != nil {
				t.Fatalf("loadConfigFrom(%q): %v", tc.raw, err)
			}
			if cfg.Currency != tc.want {
				t.Errorf("Currency = %q, want %q", cfg.Currency, tc.want)
			}
		})
	}
}

// FR-23.8: the release check is opt-in, and the opt-in is exactly "true".
// Anything else leaves it off — a value the operator misspelled must not
// start contacting GitHub, and neither must an unset variable.
// NFR-4.5: only the exact word skips the snapshot; anything else keeps it.
func TestLoadConfig_SkipMigrationSnapshot_NFR45(t *testing.T) {
	for raw, want := range map[string]bool{"": false, "true": true, "1": false, "TRUE": false, "false": false} {
		t.Run(raw, func(t *testing.T) {
			cfg, err := loadConfigFrom(func(key string) string {
				return map[string]string{
					"JITPACK_SESSION_SECRET":          "s3cret",
					"JITPACK_SKIP_MIGRATION_SNAPSHOT": raw,
				}[key]
			})
			if err != nil {
				t.Fatal(err)
			}
			if cfg.SkipMigrationSnapshot != want {
				t.Errorf("SkipMigrationSnapshot = %v, want %v", cfg.SkipMigrationSnapshot, want)
			}
		})
	}
}

func TestLoadConfig_UpdateCheck(t *testing.T) {
	cases := []struct {
		name string
		raw  string
		want bool
	}{
		{name: "unset stays off", raw: "", want: false},
		{name: "true turns it on", raw: "true", want: true},
		{name: "yes is not true", raw: "yes", want: false},
		{name: "TRUE is not true", raw: "TRUE", want: false},
		{name: "false stays off", raw: "false", want: false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			env := map[string]string{
				"JITPACK_SINGLE_USER":   "true",
				"JITPACK_LOCAL_USER_ID": "local",
				"JITPACK_UPDATE_CHECK":  tc.raw,
			}
			cfg, err := loadConfigFrom(func(key string) string { return env[key] })
			if err != nil {
				t.Fatalf("loadConfigFrom(%q): %v", tc.raw, err)
			}
			if cfg.UpdateCheck != tc.want {
				t.Errorf("UpdateCheck = %v, want %v", cfg.UpdateCheck, tc.want)
			}
		})
	}
}

// FR-29.16: link previews are on unless the operator says "false". It is
// the one outbound request on by default, so a value that is neither word
// refuses to start: an operator who meant off and misspelled it must not be
// left fetching pages.
func TestLoadConfig_LinkPreviews_FR29_16(t *testing.T) {
	cases := []struct {
		name    string
		raw     string
		want    bool
		wantErr bool
	}{
		{name: "unset is on", raw: "", want: true},
		{name: "true is on", raw: "true", want: true},
		{name: "false turns it off", raw: "false", want: false},
		{name: "a misspelling refuses to start", raw: "flase", wantErr: true},
		{name: "no is not a word it takes", raw: "no", wantErr: true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			env := map[string]string{
				"JITPACK_SINGLE_USER":   "true",
				"JITPACK_LOCAL_USER_ID": "local",
				"JITPACK_LINK_PREVIEWS": tc.raw,
			}
			cfg, err := loadConfigFrom(func(key string) string { return env[key] })
			if tc.wantErr {
				if err == nil {
					t.Fatalf("loadConfigFrom(%q) accepted it, want an error", tc.raw)
				}
				return
			}
			if err != nil {
				t.Fatalf("loadConfigFrom(%q): %v", tc.raw, err)
			}
			if cfg.LinkPreviews != tc.want {
				t.Errorf("LinkPreviews = %v, want %v", cfg.LinkPreviews, tc.want)
			}
		})
	}
}

// FR-29.17: map tiles are on unless the operator says "false", with the
// same refusal of any other word as the link preview's switch.
func TestLoadConfig_MapTiles_FR29_17(t *testing.T) {
	cases := []struct {
		name    string
		raw     string
		want    bool
		wantErr bool
	}{
		{name: "unset is on", raw: "", want: true},
		{name: "false turns it off", raw: "false", want: false},
		{name: "a misspelling refuses to start", raw: "off", wantErr: true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			env := map[string]string{
				"JITPACK_SINGLE_USER":   "true",
				"JITPACK_LOCAL_USER_ID": "local",
				"JITPACK_MAP_TILES":     tc.raw,
			}
			cfg, err := loadConfigFrom(func(key string) string { return env[key] })
			if tc.wantErr {
				if err == nil || !strings.Contains(err.Error(), "JITPACK_MAP_TILES") {
					t.Fatalf("loadConfigFrom(%q) = %v, want an error naming the variable", tc.raw, err)
				}
				return
			}
			if err != nil {
				t.Fatalf("loadConfigFrom(%q): %v", tc.raw, err)
			}
			if cfg.MapTiles != tc.want {
				t.Errorf("MapTiles = %v, want %v", cfg.MapTiles, tc.want)
			}
		})
	}
}

// FR-29.18: the timetable search is on unless the operator says "false",
// with the same refusal of any other word as the map tiles' switch.
func TestLoadConfig_Timetable_FR29_18(t *testing.T) {
	cases := []struct {
		name    string
		raw     string
		want    bool
		wantErr bool
	}{
		{name: "unset is on", raw: "", want: true},
		{name: "false turns it off", raw: "false", want: false},
		{name: "a misspelling refuses to start", raw: "off", wantErr: true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			env := map[string]string{
				"JITPACK_SINGLE_USER":   "true",
				"JITPACK_LOCAL_USER_ID": "local",
				"JITPACK_TIMETABLE":     tc.raw,
			}
			cfg, err := loadConfigFrom(func(key string) string { return env[key] })
			if tc.wantErr {
				if err == nil || !strings.Contains(err.Error(), "JITPACK_TIMETABLE") {
					t.Fatalf("loadConfigFrom(%q) = %v, want an error naming the variable", tc.raw, err)
				}
				return
			}
			if err != nil {
				t.Fatalf("loadConfigFrom(%q): %v", tc.raw, err)
			}
			if cfg.Timetable != tc.want {
				t.Errorf("Timetable = %v, want %v", cfg.Timetable, tc.want)
			}
		})
	}
}

// FR-7.11: the reminder's time of day. A malformed value refuses to start
// rather than reminding at an hour nobody chose.
func TestLoadConfig_TaskReminderTime(t *testing.T) {
	cases := []struct {
		name    string
		raw     string
		want    time.Duration
		wantErr bool
	}{
		{name: "unset is six in the morning", raw: "", want: 6 * time.Hour},
		{name: "a chosen time", raw: "07:30", want: 7*time.Hour + 30*time.Minute},
		{name: "midnight", raw: "00:00", want: 0},
		{name: "surrounding space", raw: " 21:05 ", want: 21*time.Hour + 5*time.Minute},
		{name: "no minutes", raw: "7", wantErr: true},
		{name: "past the day", raw: "24:00", wantErr: true},
		{name: "a word", raw: "morning", wantErr: true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			env := map[string]string{
				"JITPACK_SINGLE_USER":        "true",
				"JITPACK_LOCAL_USER_ID":      "local",
				"JITPACK_TASK_REMINDER_TIME": tc.raw,
			}
			cfg, err := loadConfigFrom(func(key string) string { return env[key] })
			if tc.wantErr {
				if err == nil {
					t.Fatalf("loadConfigFrom(%q) = nil error, want one", tc.raw)
				}
				return
			}
			if err != nil {
				t.Fatalf("loadConfigFrom(%q): %v", tc.raw, err)
			}
			if cfg.TaskReminderAt != tc.want {
				t.Errorf("TaskReminderAt = %v, want %v", cfg.TaskReminderAt, tc.want)
			}
		})
	}
}

// FR-29.20: routing is on with the public BRouter unless the operator turns
// it off or names another; a misspelt switch or an address that is no
// http(s) URL refuses to start.
func TestLoadConfig_Routing_FR29_20(t *testing.T) {
	cases := []struct {
		name    string
		on, url string
		want    string
		wantErr string
	}{
		{name: "unset is the public BRouter", want: DefaultRoutingURL},
		{name: "false turns it off", on: "false", url: "https://ignored.example", want: ""},
		{name: "an address of its own", url: " https://router.example/brouter ", want: "https://router.example/brouter"},
		{name: "a misspelt switch refuses", on: "off", wantErr: "JITPACK_ROUTING"},
		{name: "an address without a scheme refuses", url: "router.example", wantErr: "JITPACK_ROUTING_URL"},
		{name: "a file address refuses", url: "file:///etc/passwd", wantErr: "JITPACK_ROUTING_URL"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			env := map[string]string{
				"JITPACK_SINGLE_USER":   "true",
				"JITPACK_LOCAL_USER_ID": "local",
				"JITPACK_ROUTING":       tc.on,
				"JITPACK_ROUTING_URL":   tc.url,
			}
			cfg, err := loadConfigFrom(func(key string) string { return env[key] })
			if tc.wantErr != "" {
				if err == nil || !strings.Contains(err.Error(), tc.wantErr) {
					t.Fatalf("loadConfigFrom = %v, want an error naming %s", err, tc.wantErr)
				}
				return
			}
			if err != nil {
				t.Fatalf("loadConfigFrom: %v", err)
			}
			if cfg.RoutingURL != tc.want {
				t.Errorf("RoutingURL = %q, want %q", cfg.RoutingURL, tc.want)
			}
		})
	}
}

// apiOptions is the pure half of what main does with a Config: every
// api.Options field but OIDC, which main sets only once discovery against
// OIDCIssuer has succeeded.
func TestConfig_APIOptions(t *testing.T) {
	cases := []struct {
		name string
		cfg  Config
		want api.Options
	}{
		{
			name: "every feature on",
			cfg: Config{
				Currency: "CHF", PushContact: "mailto:ops@example.com", AdminEmails: []string{"a@example.com"},
				UpdateCheck: true, LinkPreviews: true, MapTiles: true, Timetable: true,
				RoutingURL: "https://brouter.de/brouter", TaskReminderAt: 7 * time.Hour,
			},
			want: api.Options{
				Currency: "CHF", PushContact: "mailto:ops@example.com", AdminEmails: []string{"a@example.com"},
				Version: "v1.2.3", UpdateCheck: true, RoutingURL: "https://brouter.de/brouter",
				TaskReminderAt: 7 * time.Hour,
			},
		},
		{
			// NoMapTiles/NoTimetable are api.Options' half of the switch —
			// Config spells the feature on, api spells the exception off.
			name: "every feature off",
			cfg:  Config{},
			want: api.Options{Version: "v1.2.3", NoMapTiles: true, NoTimetable: true},
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := tc.cfg.apiOptions("v1.2.3")
			gotPreview, wantPreview := got.LinkPreviews != nil, tc.cfg.LinkPreviews
			if gotPreview != wantPreview {
				t.Errorf("LinkPreviews set = %v, want %v", gotPreview, wantPreview)
			}
			got.LinkPreviews = nil
			if got.OIDC != nil {
				t.Errorf("OIDC = %v, apiOptions must leave it for main to set", got.OIDC)
			}
			if !reflect.DeepEqual(got, tc.want) {
				t.Errorf("apiOptions() = %+v, want %+v", got, tc.want)
			}
		})
	}
}

// banners is main's feature-flag startup lines, each naming the variable
// that turns the feature off and the FR it serves.
func TestConfig_Banners(t *testing.T) {
	cases := []struct {
		name string
		cfg  Config
		want []string
	}{
		{name: "nothing configured", cfg: Config{}, want: nil},
		{
			name: "link previews",
			cfg:  Config{LinkPreviews: true},
			want: []string{"link previews on: pasted links' pages are read from the internet " +
				"(FR-29.16, JITPACK_LINK_PREVIEWS=false turns this off)"},
		},
		{
			name: "map tiles",
			cfg:  Config{MapTiles: true},
			want: []string{"map tiles on: devices fetch them from swisstopo and OpenStreetMap " +
				"(FR-29.17, JITPACK_MAP_TILES=false turns this off)"},
		},
		{
			name: "timetable",
			cfg:  Config{Timetable: true},
			want: []string{"timetable on: devices search transport.opendata.ch for connections " +
				"(FR-29.18, JITPACK_TIMETABLE=false turns this off)"},
		},
		{
			name: "routing",
			cfg:  Config{RoutingURL: "https://brouter.de/brouter"},
			want: []string{"routing on: devices ask https://brouter.de/brouter for paths when a route is edited " +
				"(FR-29.20, JITPACK_ROUTING=false turns this off)"},
		},
		{
			name: "update check names the build",
			cfg:  Config{UpdateCheck: true},
			want: []string{`release check on, this build is "v1.2.3" (an untagged build makes no check)`},
		},
		{
			name: "admin emails count",
			cfg:  Config{AdminEmails: []string{"a@example.com", "b@example.com"}},
			want: []string{"instance admins: 2 address(es) (FR-23.1)"},
		},
		{
			name: "currency",
			cfg:  Config{Currency: "CHF"},
			want: []string{"amounts are labelled CHF (FR-21.9)"},
		},
		{
			name: "every feature, in the order main prints them",
			cfg: Config{
				LinkPreviews: true, MapTiles: true, Timetable: true, RoutingURL: "https://r.example",
				UpdateCheck: true, AdminEmails: []string{"a@example.com"}, Currency: "CHF",
			},
			want: []string{
				"link previews on: pasted links' pages are read from the internet " +
					"(FR-29.16, JITPACK_LINK_PREVIEWS=false turns this off)",
				"map tiles on: devices fetch them from swisstopo and OpenStreetMap " +
					"(FR-29.17, JITPACK_MAP_TILES=false turns this off)",
				"timetable on: devices search transport.opendata.ch for connections " +
					"(FR-29.18, JITPACK_TIMETABLE=false turns this off)",
				"routing on: devices ask https://r.example for paths when a route is edited " +
					"(FR-29.20, JITPACK_ROUTING=false turns this off)",
				`release check on, this build is "v1.2.3" (an untagged build makes no check)`,
				"instance admins: 1 address(es) (FR-23.1)",
				"amounts are labelled CHF (FR-21.9)",
			},
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := tc.cfg.banners("v1.2.3")
			if !reflect.DeepEqual(got, tc.want) {
				t.Errorf("banners() = %v, want %v", got, tc.want)
			}
		})
	}
}

// A startup failure reads as the docs quote it, "step: error", with a
// multi-line error's line breaks and indentation intact — the stale-schema
// refusal is instructions an operator reads straight off the log.
func TestFatalMessage_KeepsTheErrorReadable(t *testing.T) {
	err := errors.New("database schema is stale: /data/jitpack.db\n\tto discard it:   rm /data/jitpack.db")
	want := "store: database schema is stale: /data/jitpack.db\n\tto discard it:   rm /data/jitpack.db"
	if got := fatalMessage("store", err); got != want {
		t.Errorf("fatalMessage() = %q, want %q", got, want)
	}
}

// C9g: Single-User Mode answers every request unauthenticated, so start-up warns whenever it listens beyond
// loopback — the default `:8080` included, because inside a container loopback is unreachable from the host.
func TestConfig_SingleUserExposed(t *testing.T) {
	cases := []struct {
		name   string
		cfg    Config
		listen bool
	}{
		{"multi-user on every interface", Config{Listen: ":8080"}, false},
		{"single-user on every interface", Config{SingleUser: true, Listen: ":8080"}, true},
		{"single-user on 0.0.0.0", Config{SingleUser: true, Listen: "0.0.0.0:8080"}, true},
		{"single-user on a LAN address", Config{SingleUser: true, Listen: "192.168.1.20:8080"}, true},
		{"single-user on IPv4 loopback", Config{SingleUser: true, Listen: "127.0.0.1:8080"}, false},
		{"single-user on IPv6 loopback", Config{SingleUser: true, Listen: "[::1]:8080"}, false},
		{"single-user on localhost", Config{SingleUser: true, Listen: "localhost:8080"}, false},
		{"single-user on an unparsable address", Config{SingleUser: true, Listen: "nonsense"}, true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := tc.cfg.singleUserExposed(); got != tc.listen {
				t.Errorf("singleUserExposed() = %v, want %v", got, tc.listen)
			}
		})
	}
}
