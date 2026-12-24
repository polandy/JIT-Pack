package main

import (
	"errors"
	"fmt"

	"jitpack/internal/store"
)

// openStore opens the configured database, and tells an operator whose start
// was refused for want of a snapshot how to get past it (NFR-4.5).
func openStore(cfg Config) (*store.Store, error) {
	st, err := store.OpenWith(cfg.DBPath, store.Options{SkipMigrationSnapshot: cfg.SkipMigrationSnapshot})
	if errors.Is(err, store.ErrMigrationSnapshot) {
		return nil, fmt.Errorf("%w\n"+
			"\tnothing was migrated: free disk space or make the database's directory writable, and restart\n"+
			"\tto migrate without a snapshot, take a backup yourself and set %s=%s",
			err, envSkipMigrationSnapshot, envTrue)
	}
	return st, err
}
