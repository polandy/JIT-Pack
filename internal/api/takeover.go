// takeover.go is the one server-side part of G-3's lock
// (FR-5.7, ADR-028). A claim is otherwise a client rendering rule over
// synced fields; taking one over is not, because the taker has to be
// stamped by the server (invariant 3) and the holder has to be notified,
// and a client can do neither for itself.

package api

import (
	"context"
	"net/http"
)

// handleTakeover serves POST /trips/{tripID}/items/{itemID}/takeover.
func (s *Server) handleTakeover(w http.ResponseWriter, r *http.Request) {
	tripID, itemID := r.PathValue(PathTripID), r.PathValue(PathItemID)
	takerID := callerID(r.Context())

	ev, err := s.store.TakeOverClaim(r.Context(), tripID, itemID, takerID)
	if err != nil {
		writeTakeoverError(r.Context(), w, err)
		return
	}

	out := TakeoverResponse{OK: true, PreviousHolder: ev.FromUserID}
	out.PullHint.NextCursor = ev.Seq
	writeJSON(w, out)

	s.hub.NotifyTripChanged(tripID, ev.Seq)
	// The ephemeral lock event repaints the other screens before their
	// pull lands, exactly as a pushed claim does (§7).
	s.hub.NotifyItemLocked(tripID, itemID, takerID, ev.ItemName)
	// FR-6.2: the person the row was taken from hears who took it.
	s.notifier.LockTaken(r.Context(), ev)
}

// handleListLockEvents serves GET /trips/{tripID}/lock-events: who took
// what from whom on this trip, readable by its members the way the
// conflict log is. It is deliberately not part of that log (ADR-028) —
// one list holding two unrelated kinds of event stops being readable.
func (s *Server) handleListLockEvents(w http.ResponseWriter, r *http.Request) {
	events, err := s.store.ListLockEvents(r.Context(), r.PathValue(PathTripID))
	if err != nil {
		writeFailure(r.Context(), w, http.StatusInternalServerError, ErrInternal, "lock events failed", err)
		return
	}
	out := LockEventListResponse{LockEvents: make([]LockEvent, 0, len(events))}
	for _, e := range events {
		out.LockEvents = append(out.LockEvents, LockEvent{
			ID: e.ID, TripItemID: e.TripItemID, ItemName: e.ItemName,
			FromUserID: e.FromUserID, ToUserID: e.ToUserID, CreatedAt: e.CreatedAt,
		})
	}
	writeJSON(w, out)
}

// writeTakeoverError gives each refusal its own code: the row is gone,
// nobody is holding it, or it is already the caller's.
func writeTakeoverError(ctx context.Context, w http.ResponseWriter, err error) {
	writeStoreError(ctx, w, err, "takeover failed")
}
