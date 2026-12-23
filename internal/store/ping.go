package store

import (
	"context"
	"fmt"
)

// Ping reads one row, to prove that the database answers. A query without a
// table would not touch the file. It is no integrity check: cached pages can
// hide damage. The pool holds one connection, so it waits behind a running
// transaction; ctx bounds that wait.
func (s *Store) Ping(ctx context.Context) error {
	var one int
	if err := s.db.QueryRowContext(ctx, `SELECT 1 FROM schema_meta LIMIT 1`).Scan(&one); err != nil {
		return fmt.Errorf("ping database: %w", err)
	}
	return nil
}
