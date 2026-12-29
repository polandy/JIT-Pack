package api

import "net/http"

// sameSite refuses a state-changing request a browser sent for another site's page (FR-17.2): Single-User
// Mode has no credential such a page would be missing. A client that is no browser names no site and passes.
func (s *Server) sameSite(next http.Handler) http.Handler {
	guard := http.NewCrossOriginProtection()
	guard.SetDenyHandler(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		s.logger.Warn("cross-site request refused", "method", r.Method, "origin", r.Header.Get("Origin"), "host", r.Host)
		writeError(w, http.StatusForbidden, ErrForbidden, "cross-site request refused")
	}))
	return guard.Handler(next)
}
