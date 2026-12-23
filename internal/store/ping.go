package store

import (
	"context"
	"fmt"
)

// Ping proves that the database answers a query. The pool holds one
// connection, so it waits behind a running transaction; ctx bounds that wait.
func (s *Store) Ping(ctx context.Context) error {
	var one int
	if err := s.db.QueryRowContext(ctx, `SELECT 1`).Scan(&one); err != nil {
		return fmt.Errorf("ping database: %w", err)
	}
	return nil
}
