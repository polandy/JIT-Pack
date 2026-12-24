package main

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// backupSetup is a server's database, named the way the server names it.
func backupSetup(t *testing.T) (target string) {
	t.Helper()
	cfg := multiUserConfig(t)
	seedUser(t, cfg, "u-1", "one@example.com")
	t.Setenv(envDBPath, cfg.DBPath)
	return filepath.Join(t.TempDir(), "snapshot.db")
}

func TestBackup_WritesTheSnapshotAndSaysWhere(t *testing.T) {
	target := backupSetup(t)
	// Nothing else the server is configured with can refuse a backup.
	t.Setenv("JITPACK_SINGLE_USER", "not-a-boolean")

	var stdout, stderr bytes.Buffer
	code := runBackup([]string{target}, &stdout, &stderr)

	if code != exitOK {
		t.Fatalf("exit %d: %s", code, stderr.String())
	}
	if want := "snapshot written: " + target + "\n"; stdout.String() != want {
		t.Errorf("stdout = %q, want %q", stdout.String(), want)
	}
	if _, err := os.Stat(target); err != nil {
		t.Errorf("no snapshot: %v", err)
	}
}

// Failure path: wrong usage is told apart from a failed backup.
func TestBackup_WithoutAPathExitsWithUsage(t *testing.T) {
	for name, args := range map[string][]string{
		"no path":   nil,
		"two paths": {"a.db", "b.db"},
		"empty":     {""},
		"a flag":    {"--help"},
	} {
		t.Run(name, func(t *testing.T) {
			backupSetup(t)
			var stdout, stderr bytes.Buffer
			if code := runBackup(args, &stdout, &stderr); code != exitUsage {
				t.Errorf("exit %d, want %d", code, exitUsage)
			}
			if !strings.Contains(stderr.String(), "usage:") || stdout.Len() != 0 {
				t.Errorf("stdout = %q, stderr = %q", stdout.String(), stderr.String())
			}
		})
	}
}

// Failure path.
func TestBackup_RefusesToOverwrite(t *testing.T) {
	target := backupSetup(t)
	if err := os.WriteFile(target, []byte("yesterday"), 0o600); err != nil {
		t.Fatalf("seed: %v", err)
	}

	var stdout, stderr bytes.Buffer
	code := runBackup([]string{target}, &stdout, &stderr)

	if code != exitFailed {
		t.Errorf("exit %d, want %d", code, exitFailed)
	}
	if !strings.Contains(stderr.String(), target) || stdout.Len() != 0 {
		t.Errorf("stdout = %q, stderr = %q", stdout.String(), stderr.String())
	}
}
