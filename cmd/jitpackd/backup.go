package main

import (
	"context"
	"fmt"
	"io"
	"os"
	"strings"

	"jitpack/internal/store"
)

// cmdBackup is the subcommand's name, written here and matched in main (§4a).
const cmdBackup = "backup"

// The subcommand's exit codes, which a scheduled job reads.
const (
	exitOK     = 0
	exitFailed = 1
	exitUsage  = 2
)

// runBackup is `jitpackd backup <path>`: it writes a snapshot of the running
// instance's database to path (NFR-4.5).
//
// It reads the database's path and nothing else from the environment:
// LoadConfig can refuse for reasons a backup does not care about.
func runBackup(args []string, stdout, stderr io.Writer) int {
	// A write to stderr that fails has nowhere left to be reported.
	if len(args) != 1 || args[0] == "" || strings.HasPrefix(args[0], "-") {
		_, _ = fmt.Fprintf(stderr, "usage: jitpackd %s <path>\n", cmdBackup)
		return exitUsage
	}
	target := args[0]
	dbPath := envOr(os.Getenv, envDBPath, defaultDBPath)
	if err := store.Snapshot(context.Background(), dbPath, target); err != nil {
		_, _ = fmt.Fprintf(stderr, "%s: %v\n", cmdBackup, err)
		return exitFailed
	}
	if _, err := fmt.Fprintf(stdout, "snapshot written: %s\n", target); err != nil {
		_, _ = fmt.Fprintf(stderr, "%s: the snapshot was written, the report was not: %v\n", cmdBackup, err)
		return exitFailed
	}
	return exitOK
}
