package main

import (
	"context"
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

// openServerStore is openStore for the serving process, whose list of instance
// admins is the one that counts: an address taken off it loses the role now,
// not at a login that may never come (FR-23.1).
func openServerStore(ctx context.Context, cfg Config) (*store.Store, error) {
	st, err := openStore(cfg)
	if err != nil || cfg.SingleUser {
		return st, err
	}
	if err := st.RevokeUnlistedAdmins(ctx, cfg.AdminEmails); err != nil {
		st.Close()
		return nil, err
	}
	return st, nil
}
