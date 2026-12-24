// admin.go exposes instance user management (Addendum
// 3.23) under /api/v1/admin/, guarded by adminOnly. Application-data
// administration only: who holds the admin role is declarative
// (JITPACK_ADMIN_EMAILS) and has no endpoint.

package api

import (
	"context"
	"net/http"
)

// handleAdminUsers returns the FR-23.2 overview.
func (s *Server) handleAdminUsers(w http.ResponseWriter, r *http.Request) {
	users, err := s.store.AdminUsers(r.Context())
	if err != nil {
		writeFailure(r.Context(), w, http.StatusInternalServerError, ErrInternal, "user overview failed", err)
		return
	}
	out := make([]AdminUser, 0, len(users))
	for _, u := range users {
		out = append(out, AdminUser{
			UserID: u.UserID, DisplayName: u.DisplayName, Email: u.Email,
			CreatedAt: u.CreatedAt, IsInstanceAdmin: u.IsInstanceAdmin,
			DeactivatedAt: u.DeactivatedAt, TripCount: u.TripCount, TemplateCount: u.TemplateCount,
		})
	}
	writeJSON(w, AdminUserListResponse{Users: out})
}

// adminUserAction answers one admin write: the shared refusal table, or
// the acknowledgement every one of them has in common.
func adminUserAction(ctx context.Context, w http.ResponseWriter, err error) {
	if err != nil {
		writeStoreError(ctx, w, err, "admin action failed")
		return
	}
	writeJSON(w, OKResponse{OK: true})
}

func (s *Server) handleDeactivateUser(w http.ResponseWriter, r *http.Request) {
	adminUserAction(r.Context(), w, s.store.DeactivateUser(r.Context(), r.PathValue(PathUserID)))
}

func (s *Server) handleReactivateUser(w http.ResponseWriter, r *http.Request) {
	adminUserAction(r.Context(), w, s.store.ReactivateUser(r.Context(), r.PathValue(PathUserID)))
}

func (s *Server) handleAdminResetAvatar(w http.ResponseWriter, r *http.Request) {
	adminUserAction(r.Context(), w, s.store.ResetAvatar(r.Context(), r.PathValue(PathUserID)))
}

func (s *Server) handleAdminResetDisplayName(w http.ResponseWriter, r *http.Request) {
	adminUserAction(r.Context(), w, s.store.ResetDisplayName(r.Context(), r.PathValue(PathUserID)))
}
