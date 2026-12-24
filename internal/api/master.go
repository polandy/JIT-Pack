// master.go exposes the master-partition sync endpoints
// (Sync-API Spec §4/§5): GET/POST /api/v1/master/sync. There is no
// membership middleware here — visibility and ownership are enforced
// per row by the store (own + published templates, member trips).

package api

import (
	"net/http"

	"jitpack/internal/store"
	syncpkg "jitpack/internal/sync"
)

func (s *Server) handlePullMaster(w http.ResponseWriter, r *http.Request) {
	q, ok := parsePullQuery(w, r)
	if !ok {
		return
	}
	userID := callerID(r.Context())

	page, err := s.store.PullMaster(r.Context(), userID, q.cursor, int(q.limit))
	if !pullAnswered(r.Context(), w, err) {
		return
	}
	if q.device != "" {
		recordPull(r, s.store.RecordMasterPull(r.Context(), q.device, page.NextCursor, s.now()))
	}
	writePullPage(w, page)
}

func (s *Server) handlePushMaster(w http.ResponseWriter, r *http.Request) {
	userID := callerID(r.Context())
	out, _, ok := applyPushBatch(w, r, s.now(), func(m syncpkg.Mutation) (store.MutationResult, error) {
		return s.store.ApplyMasterMutation(r.Context(), userID, m)
	}, func(m syncpkg.Mutation) (int64, error) {
		return s.store.RepairRefusedMaster(r.Context(), userID, m)
	})
	if !ok {
		return
	}
	writeJSON(w, out)

	// master.changed reaches only the pusher's other devices; consumers
	// of published templates discover changes lazily on their next pull
	// (spec §8, no template.changed event).
	if out.PullHint.NextCursor > 0 {
		s.hub.NotifyMasterChanged(userID, out.PullHint.NextCursor)
	}
}
