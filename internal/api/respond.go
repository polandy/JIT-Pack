package api

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"strings"
)

// errorResponse maps one sentinel to the answer it always gets. The
// tables built from it are what keep a failure reading the same way at
// every endpoint that meets it.
type errorResponse struct {
	err    error
	status int
	code   ErrorCode
	msg    string
}

// answerFrom writes the first row matching err and reports whether the
// table knew it. The caller decides what an unknown error means, because
// that differs: a login says 500, a store error may have a fallback.
func answerFrom(ctx context.Context, w http.ResponseWriter, table []errorResponse, err error) bool {
	for _, e := range table {
		if errors.Is(err, e.err) {
			msg := e.msg
			if msg == "" {
				// The sentinel's own sentence is the answer — see
				// storeErrorResponses for when that is the right call.
				msg = err.Error()
			}
			writeFailure(ctx, w, e.status, e.code, msg, err)
			return true
		}
	}
	return false
}

// quotedText is a Go-quoted string, with the "name " database/sql writes before
// a column's name kept apart.
var quotedText = regexp.MustCompile(`(name )?"(?:[^"\\]|\\.)*"`)

// withoutQuotedValues cuts what an error quotes: a scan or parse error quotes
// the stored value it choked on. Column names stay.
func withoutQuotedValues(message string) string {
	return quotedText.ReplaceAllStringFunc(message, func(match string) string {
		if strings.HasPrefix(match, "name ") {
			return match
		}
		return `"…"`
	})
}

// writeFailure answers like writeError and, for a status of 500 or above, logs
// the cause: the message on the wire is deliberately generic (NFR-4.14).
//
// ctx is the request's. Once it is done the client has gone, which is not this
// server's failure, so nothing is logged. The one 5xx logged below ERROR is
// /health's 503, a WARN of its own: a probe repeats it for as long as it lasts.
func writeFailure(ctx context.Context, w http.ResponseWriter, status int, code ErrorCode, message string, err error) {
	if status >= http.StatusInternalServerError && ctx.Err() == nil {
		logger(ctx).Error(msgRequestFailed, "status", status, "code", code, "error", withoutQuotedValues(err.Error()))
	}
	writeError(w, status, code, message)
}

// writeError writes the one error shape the whole surface uses (NFR-4.14).
// The code is an ErrorCode rather than a string so a value the client does not
// know cannot be invented at a call site.
func writeError(w http.ResponseWriter, status int, code ErrorCode, message string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(APIError{Error: APIErrorBody{Code: code, Message: message}})
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	if err := json.NewEncoder(w).Encode(v); err != nil {
		http.Error(w, "encoding failure", http.StatusInternalServerError)
	}
}
