// Command jitpackd is the JIT-Pack server binary. Configuration is
// entirely via environment variables (see Config).
package main

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
	// The image carries no zoneinfo, and FR-7.11's reminder runs at a time
	// of day in the zone TZ names: without this, TZ=Europe/Zurich would be
	// silently UTC.
	_ "time/tzdata"

	"jitpack/internal/api"
	"jitpack/internal/webui"
)

// version is the release tag this binary was built from, stamped by the
// Docker build's -ldflags (see the Dockerfile). A build that names none
// stays "dev", and the FR-23.8 release check stays off for it: there is
// nothing a release could be compared against.
var version = "dev"

// fatal logs err at the given step and exits 1. Every startup failure goes
// through it, so a reader of the log never has to tell a fatal apart from
// an ordinary error by whether the process happens to still be running.
func fatal(step string, err error) {
	slog.Error(fatalMessage(step, err))
	os.Exit(1)
}

// fatalMessage carries the error in the message rather than as an
// attribute: some are multi-line instructions (store.ErrSchemaStale's) that
// an attribute would quote onto one escaped line, and docs/configuration.md
// and docs/troubleshooting.md quote them as "step: error".
func fatalMessage(step string, err error) string {
	return step + ": " + err.Error()
}

func main() {
	// Before LoadConfig: a backup must not depend on the server's configuration
	// being acceptable.
	if len(os.Args) > 1 && os.Args[1] == cmdBackup {
		os.Exit(runBackup(os.Args[2:], os.Stdout, os.Stderr))
	}

	cfg, err := LoadConfig()
	if err != nil {
		fatal("config", err)
	}

	// Before the store is opened, and without ever contacting the IdP: an
	// issuer that is down is the one situation `token create` is most needed
	// in (FR-23.7).
	if len(os.Args) > 2 && os.Args[1] == cmdToken && os.Args[2] == "create" {
		if err := runTokenCreate(context.Background(), os.Args[3:], tokenEnv{
			cfg: cfg, stdout: os.Stdout, stdoutIsTerminal: isTerminal(os.Stdout),
		}); err != nil {
			fatal(fmt.Sprintf("%s create", cmdToken), err)
		}
		return
	}

	st, err := openStore(cfg)
	if err != nil {
		fatal("store", err)
	}
	defer st.Close()

	opts := cfg.apiOptions(version)
	for _, line := range cfg.banners(version) {
		slog.Info(line)
	}

	var srv *api.Server
	if cfg.SingleUser {
		slog.Info("starting in single-user mode", "user", cfg.LocalUserID)
		if cfg.singleUserExposed() {
			slog.Warn("SINGLE-USER MODE AUTHENTICATES NOBODY and listens beyond loopback: anyone who reaches "+
				"this address can read and change every trip; keep it on a trusted network or behind an authenticating proxy",
				"addr", cfg.Listen)
		}
		// The server attributes every request to this id; seed the row so
		// owner_id foreign keys (trips, memberships) resolve (FR-17.2).
		if err := st.EnsureLocalSingleUserID(context.Background(), cfg.LocalUserID); err != nil {
			fatal("seed local user", err)
		}
		srv = api.NewSingleUser(st, cfg.LocalUserID, opts)
	} else {
		// FR-23.1: an address taken off the list loses the role now, not at a login that may never come.
		if err := st.RevokeUnlistedAdmins(context.Background(), cfg.AdminEmails); err != nil {
			fatal("instance admins", err)
		}
		if cfg.OIDCIssuer != "" {
			// One configured endpoint, everything else discovered —
			// authorize/token/userinfo for the broker, jwks_uri for the
			// ID-token check (ADR-007) — by srv.ConnectOIDC below, once
			// the server is up (ADR-109).
			opts.OIDC = &api.OIDCConfig{
				Issuer:       cfg.OIDCIssuer,
				ClientID:     cfg.OIDCClientID,
				ClientSecret: cfg.OIDCClientSecret,
			}
			slog.Info("starting in multi-user mode", "oidc_broker", cfg.OIDCIssuer)
		} else {
			slog.Info("starting in multi-user mode (externally minted session tokens)")
		}
		srv = api.New(st, []byte(cfg.SessionSecret), opts)
	}

	// The API first, then the client bundle around it when this process is
	// also the web server (ADR-043). A configured root that cannot be served
	// stops the process: an instance answering a white page hides the mistake
	// until someone opens a browser.
	handler := srv.Handler()
	if cfg.WebRoot != "" {
		handler, err = webui.Handler(cfg.WebRoot, handler, api.APIPrefix, api.RouteWS, api.RouteHealth)
		if err != nil {
			fatal("web ui", err)
		}
		slog.Info("serving the client", "web_root", cfg.WebRoot)
	}

	// Short deadlines for the JSON routes; a route moving files or a partition lifts them per request (C6).
	httpSrv := &http.Server{
		Addr:              cfg.Listen,
		Handler:           handler,
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	// Graceful shutdown on SIGINT/SIGTERM.
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	// FR-7.11: the daily task reminder, stopped by the same signal.
	go srv.RunTaskReminders(ctx)
	// C9f, ADR-110: expired sessions and the change feed are swept daily.
	go srv.RunDailySweeps(ctx)
	// ADR-109: an unreachable issuer is retried while the server serves;
	// only a document no retry can fix stops the process.
	go func() {
		if err := srv.ConnectOIDC(ctx); err != nil && ctx.Err() == nil {
			fatal("oidc discovery", err)
		}
	}()
	// The zone's abbreviation rather than time.Local, whose name is always
	// "Local" and would not tell an operator whether TZ took.
	zone, _ := time.Now().Zone()
	slog.Info(fmt.Sprintf("task reminders daily at %02d:%02d %s (FR-7.11)",
		int(cfg.TaskReminderAt/time.Hour), int(cfg.TaskReminderAt%time.Hour/time.Minute), zone))

	go func() {
		slog.Info("listening", "addr", cfg.Listen)
		if err := httpSrv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			fatal("listen", err)
		}
	}()

	<-ctx.Done()
	slog.Info("shutting down…")

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := httpSrv.Shutdown(shutdownCtx); err != nil {
		fatal("shutdown", err)
	}
	// The requests are answered; their Web Push deliveries may not be.
	// Same budget, because both are the one shutdown deadline.
	if err := srv.WaitDetached(shutdownCtx); err != nil {
		slog.Warn("gave up on in-flight web push deliveries", "error", err)
	}
	slog.Info("stopped")
}
