// conflicts.go exposes the conflict log for the G-2
// conflict view (NFR-4.2a: every LWW loser is auditable *and manually
// revertable*). There are two, one per sync partition: a trip's, read by
// its members, and the master partition's, read per user and filtered to
// what that user may see. Each has a revert endpoint beside its list.

package api

import (
	"context"
	"net/http"

	"jitpack/internal/store"
)

func (s *Server) handleListConflicts(w http.ResponseWriter, r *http.Request) {
	entries, err := s.store.ListConflicts(r.Context(), r.PathValue(PathTripID))
	if err != nil {
		writeFailure(r.Context(), w, http.StatusInternalServerError, ErrInternal, "conflict log failed", err)
		return
	}
	writeConflicts(w, entries)
}

func (s *Server) handleListMasterConflicts(w http.ResponseWriter, r *http.Request) {
	userID := callerID(r.Context())

	entries, err := s.store.ListMasterConflicts(r.Context(), userID)
	if err != nil {
		writeFailure(r.Context(), w, http.StatusInternalServerError, ErrInternal, "conflict log failed", err)
		return
	}
	writeConflicts(w, entries)
}

func writeConflicts(w http.ResponseWriter, entries []store.ConflictEntry) {
	out := ConflictListResponse{Conflicts: make([]ConflictEntry, 0, len(entries))}
	for _, c := range entries {
		out.Conflicts = append(out.Conflicts, ConflictEntry{
			ID: c.ID, EntityTable: c.EntityTable, EntityID: c.EntityID,
			Field: c.Field, LosingValue: c.LosingValue, WinningValue: c.WinningValue,
			MutationID: c.MutationID, ActorUserID: c.ActorUserID,
			ResolvedAt: c.ResolvedAt, Reverted: c.Reverted,
		})
	}
	writeJSON(w, out)
}

func (s *Server) handleRevertConflict(w http.ResponseWriter, r *http.Request) {
	tripID := r.PathValue(PathTripID)
	userID := callerID(r.Context())

	seq, err := s.store.RevertTripConflict(r.Context(), tripID, userID, r.PathValue(PathConflictID))
	if err != nil {
		writeRevertError(r.Context(), w, err)
		return
	}
	writeRevert(w, seq)
	s.hub.NotifyTripChanged(tripID, seq)
}

func (s *Server) handleRevertMasterConflict(w http.ResponseWriter, r *http.Request) {
	userID := callerID(r.Context())

	seq, err := s.store.RevertMasterConflict(r.Context(), userID, r.PathValue(PathConflictID))
	if err != nil {
		writeRevertError(r.Context(), w, err)
		return
	}
	writeRevert(w, seq)
	// Like a master push: only the actor's own devices are pinged, and
	// everyone else discovers the change on their next pull (§8).
	s.hub.NotifyMasterChanged(userID, seq)
}

func writeRevert(w http.ResponseWriter, seq int64) {
	out := RevertResponse{OK: true}
	out.PullHint.NextCursor = seq
	writeJSON(w, out)
}

// writeRevertError gives every refusal its own code, because each is a
// different sentence for the user: the entry is spent, the row is gone,
// the merge rules outrank the revert, or it was never theirs to make.
func writeRevertError(ctx context.Context, w http.ResponseWriter, err error) {
	writeStoreError(ctx, w, err, "revert failed")
}
