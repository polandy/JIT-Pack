package api

import (
	"context"
	"net/http"

	"jitpack/internal/store"
)

// storeErrorResponses is the one place a store refusal becomes an HTTP
// answer, so the same failure reads the same sentence whichever endpoint
// meets it rather than depending on a switch or an inline `if` written by
// hand at each call site.
//
// A row with no message answers with the sentinel's own sentence. That is
// deliberate and confined to the three limits whose text a user has to
// read to know what to do about it ("avatar exceeds 100 KB limit"): the
// number is then written once, in the store, rather than copied into a
// second sentence here that nothing would keep in step.
var storeErrorResponses = []errorResponse{
	{store.ErrUserNotFound, http.StatusNotFound, ErrNotFound, "no such user"},
	// FR-23.3: remove the address from JITPACK_ADMIN_EMAILS first.
	{store.ErrAdminUndeactivatable, http.StatusConflict, ErrAdminUndeactivatable, "instance admins cannot be deactivated"},
	{store.ErrSessionNotFound, http.StatusUnauthorized, ErrUnauthorized, "unknown or expired session"},
	{store.ErrNotificationNotFound, http.StatusNotFound, ErrNotificationNotFound, "no such notification"},
	{store.ErrCursorExpired, http.StatusGone, ErrCursorExpired, "cursor outside the change feed; pull from 0"},

	// Every revert refusal keeps its own code, because each is a different
	// sentence for the user: the entry is spent, the row is gone, the merge
	// rules outrank the revert, or it was never theirs to make.
	{store.ErrConflictNotFound, http.StatusNotFound, ErrConflictNotFound, "no such conflict entry"},
	{store.ErrConflictAlreadyReverted, http.StatusConflict, ErrAlreadyReverted, "this conflict was already reverted"},
	{store.ErrConflictRowGone, http.StatusConflict, ErrRowDeleted, "the row this conflict names has been deleted"},
	{store.ErrRevertRefused, http.StatusConflict, ErrRevertRefused, "the merge rules refuse this revert"},
	{store.ErrRevertForbidden, http.StatusForbidden, ErrForbidden, "not allowed to write this row"},

	// FR-5.7 takeover: the row is gone, nobody is holding it, or it is
	// already the caller's.
	{store.ErrTripItemNotFound, http.StatusNotFound, ErrNotFound, "no such item on this trip"},
	{store.ErrClaimNotHeld, http.StatusConflict, ErrClaimNotHeld, "nobody is packing this row"},
	{store.ErrClaimIsOwn, http.StatusConflict, ErrClaimIsOwn, "this row is already yours"},

	{store.ErrMasterRowNotFound, http.StatusNotFound, ErrNotFound, "no such row"},
	// Unreachable through the mux, which binds only allowlisted tables:
	// reaching it means a route was wired to a table the store refuses,
	// which is this server's bug and not the caller's.
	{store.ErrMasterTableNotDeletable, http.StatusInternalServerError, ErrInternal, "table has no delete endpoint"},

	{store.ErrItemNotFound, http.StatusNotFound, ErrNotFound, "no such item"},
	{store.ErrTripNotFound, http.StatusNotFound, ErrTripNotFound, "trip not found"},
	{store.ErrItemImageTooLarge, http.StatusUnprocessableEntity, ErrValidation, ""},
	{store.ErrIdeaImageTooLarge, http.StatusUnprocessableEntity, ErrValidation, ""},
	{store.ErrIdeaImageLimit, http.StatusUnprocessableEntity, ErrValidation, ""},
	{store.ErrIdeaNotFound, http.StatusNotFound, ErrNotFound, "no such idea on this trip"},
	{store.ErrExcursionNotFound, http.StatusNotFound, ErrNotFound, "no such excursion on this trip"},
	{store.ErrTrackTooLarge, http.StatusUnprocessableEntity, ErrValidation, ""},
	{store.ErrTrackLimit, http.StatusUnprocessableEntity, ErrValidation, ""},
	{store.ErrTrackInvalid, http.StatusUnprocessableEntity, ErrValidation, ""},
	{store.ErrAvatarTooLarge, http.StatusUnprocessableEntity, ErrValidation, ""},
	{store.ErrInvalidDisplayName, http.StatusUnprocessableEntity, ErrValidation, ""},
}

// writeStoreError answers a store failure. The fallback sentence stays the
// handler's, because "revert failed" and "admin action failed" are not the
// same thing to read — the table decides what a *known* refusal means, not
// what an unknown one is called.
func writeStoreError(ctx context.Context, w http.ResponseWriter, err error, fallback string) {
	if !answerFrom(ctx, w, storeErrorResponses, err) {
		writeFailure(ctx, w, http.StatusInternalServerError, ErrInternal, fallback, err)
	}
}
