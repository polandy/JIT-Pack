package api

import (
	"bytes"
	"log/slog"
	"net/http"
	"reflect"
	"testing"
	"time"

	"jitpack/internal/linkpreview"
	"jitpack/internal/store"
)

// testPreviewer is a real fetcher that is never asked: construction makes
// no request, so its identity is all the check below needs.
var testPreviewer = linkpreview.NewFetcher()

// testPushClient is never used here either: its identity is the check.
var testPushClient = &http.Client{}

// fixedNow is the instant a configured clock must produce. Deliberately
// not "now": the assertion has to be able to tell an injected clock from
// the ambient one, which a value near real time cannot.
var fixedNow = time.Date(2026, 9, 4, 12, 0, 0, 0, time.UTC)

// testLogger is a logger an options-check assertion can tell apart from
// slog.Default() by identity — construction writes nowhere the check reads.
var testLogger = slog.New(slog.NewTextHandler(&bytes.Buffer{}, nil))

// fullOptions names every knob at once, so a Server built from it has
// nothing left at its default.
func fullOptions() Options {
	return Options{
		Currency:    "CHF",
		PushContact: "mailto:ops@example.com",
		PushClient:  testPushClient,
		WSIdle:      42 * time.Millisecond,
		AdminEmails: []string{"Andy@Example.com"},
		Version:     "v0.7.0",
		UpdateCheck: true,
		// A URL that is never fetched here: the checker is built at
		// construction and asks upstream only when a request arrives.
		UpdateFeedURL: "https://feed.example/releases/latest",
		Now:           func() time.Time { return fixedNow },
		LinkPreviews:  testPreviewer,
		NoMapTiles:    true,
		NoTimetable:   true,
		RoutingURL:    "https://router.example/brouter",
		// 07:30, not the 06:00 default, so the field is seen arriving.
		TaskReminderAt: 7*time.Hour + 30*time.Minute,
		Logger:         testLogger,
		// Never connected here: the issuer is resolved by ConnectOIDC,
		// not at construction (ADR-109).
		OIDC: &OIDCConfig{
			Issuer:       "https://idp.example",
			ClientID:     "jitpack",
			ClientSecret: "s3cret",
		},
	}
}

// applied says, per Options field, what a Server configured from
// fullOptions must look like. The map is keyed by field name so the
// count check below can prove it is exhaustive.
var applied = map[string]func(*Server) bool{
	"Currency":    func(s *Server) bool { return s.instance.Currency == "CHF" },
	"NoMapTiles":  func(s *Server) bool { return !s.instance.MapTiles },
	"NoTimetable": func(s *Server) bool { return !s.instance.Timetable },
	"RoutingURL":  func(s *Server) bool { return s.instance.RoutingURL == "https://router.example/brouter" },
	// The run keeps to it, and the task sheet reads it off the instance (FR-7.18).
	"TaskReminderAt": func(s *Server) bool {
		return s.reminderAt == 7*time.Hour+30*time.Minute && s.instance.ReminderTime == "07:30"
	},
	"PushContact": func(s *Server) bool { return s.notifier.Contact() == "mailto:ops@example.com" },
	"PushClient":  func(s *Server) bool { return s.notifier.PushClient() == testPushClient },
	"WSIdle":      func(s *Server) bool { return s.wsIdle() == 42*time.Millisecond },
	// Lowercased on the way in, which is what the FR-23.1 match relies on.
	"AdminEmails": func(s *Server) bool { return s.adminEmails["andy@example.com"] },
	"Now":         func(s *Server) bool { return s.now().Equal(fixedNow) },
	"Version":     func(s *Server) bool { return s.version == "v0.7.0" },
	// The checker exists only where the operator asked for one, so its
	// presence is what UpdateCheck reaching the Server looks like.
	"UpdateCheck": func(s *Server) bool { return s.update != nil },
	"UpdateFeedURL": func(s *Server) bool {
		return s.update != nil && s.update.feedURL == "https://feed.example/releases/latest"
	},
	"LinkPreviews": func(s *Server) bool { return s.previews == testPreviewer },
	"Logger":       func(s *Server) bool { return s.logger == testLogger },
	// Held for ConnectOIDC, and no broker before it has run (ADR-109).
	"OIDC": func(s *Server) bool {
		return s.oidcConfig != nil && s.oidcConfig.Issuer == "https://idp.example" &&
			s.oidcConfig.ClientID == "jitpack" && s.oidcConfig.ClientSecret == "s3cret" &&
			s.oidc.Load() == nil
	},
}

func testStore(t *testing.T) *store.Store {
	t.Helper()
	st, err := store.OpenForTest(t.TempDir())
	if err != nil {
		t.Fatalf("store.OpenForTest: %v", err)
	}
	t.Cleanup(func() { st.Close() })
	return st
}

// G-13: the options replaced four post-construction setters, and the
// failure they invite is a field one constructor honours and the other
// drops — invisible, because each mode is tested through its own server.
// Both constructors must apply every field, and the count check makes an
// Options field added without an expectation here a red test rather than
// an untested knob.
func TestOptions_EveryFieldReachesBothConstructors(t *testing.T) {
	if got, want := reflect.TypeOf(Options{}).NumField(), len(applied); got != want {
		t.Fatalf("Options has %d fields, %d are asserted — add the new one to `applied`", got, want)
	}
	for _, f := range reflect.VisibleFields(reflect.TypeOf(Options{})) {
		if _, ok := applied[f.Name]; !ok {
			t.Fatalf("Options.%s has no expectation in `applied`", f.Name)
		}
	}

	servers := map[string]*Server{
		"New":           New(testStore(t), []byte("secret"), fullOptions()),
		"NewSingleUser": NewSingleUser(testStore(t), "local-user", fullOptions()),
	}
	for mode, s := range servers {
		for field, ok := range applied {
			if !ok(s) {
				t.Errorf("%s: Options.%s did not reach the Server", mode, field)
			}
		}
	}
}

// The zero Options is a complete configuration: every field's zero means
// the documented default rather than an unset server.
func TestOptions_ZeroValueKeepsTheDocumentedDefaults(t *testing.T) {
	s := New(testStore(t), []byte("secret"), Options{})

	if s.instance.Currency != "" {
		t.Errorf("currency = %q, want empty — an unnamed currency is not a default one", s.instance.Currency)
	}
	if s.oidcConfig != nil || s.oidc.Load() != nil {
		t.Error("no OIDC configured must leave the broker off (ADR-007)")
	}
	if got := s.wsIdle(); got != wsIdleTimeout {
		t.Errorf("wsIdle() = %s, want the §9 default %s", got, wsIdleTimeout)
	}
	// Never nil: every call site reads it unconditionally, so a zero
	// Options that left it unset would panic on the first push rather
	// than fall back to real time.
	if s.now == nil {
		t.Fatal("an unset clock must be real time, not nil")
	}
	if time.Since(s.now()) > time.Minute {
		t.Errorf("the default clock is not reading real time: %s", s.now())
	}
	// The allowlist is a map either way, so a lookup on an unconfigured
	// server answers false rather than panicking.
	if s.adminEmails == nil || s.adminEmails["andy@example.com"] {
		t.Error("an empty allowlist must grant no admin role (FR-23.1)")
	}
	// FR-23.8 is opt-in: a zero Options makes no check, so nothing about
	// this server can reach GitHub.
	if s.update != nil {
		t.Error("an unconfigured instance must make no release check (FR-23.8)")
	}
}
