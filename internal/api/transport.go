package api

import (
	"fmt"
	"net/http"
	"runtime/debug"
	"time"
)

// transferWindow is how long a route moving a file or a whole partition may read and write (C6): minutes on a weak link.
const transferWindow = 5 * time.Minute

// withTransferWindow lifts the server's short read and write deadlines for one route that moves bulk data.
func (s *Server) withTransferWindow(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		rc := http.NewResponseController(w)
		deadline := s.now().Add(transferWindow)
		// A writer without deadlines (a test recorder) has none to lift, so the error is no failure.
		_ = rc.SetReadDeadline(deadline)
		_ = rc.SetWriteDeadline(deadline)
		next(w, r)
	}
}

// withRecovery turns a handler's panic into a logged 500 rather than a dropped connection and a silent log (C6).
func withRecovery(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			v := recover()
			if v == nil {
				return
			}
			if v == http.ErrAbortHandler {
				panic(v)
			}
			logger(r.Context()).Error("handler panicked", "panic", fmt.Sprint(v), "stack", string(debug.Stack()))
			writeError(w, http.StatusInternalServerError, ErrInternal, "internal error")
		}()
		next(w, r)
	}
}
