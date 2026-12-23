/** What a failed push or pull means for the outbox. */
import { APIRequestError } from '@/sync/apiClient'
import { isClientError, isTransientClientStatus, UNAUTHORIZED_STATUS } from '@/api/status'
import { ERROR_CODE } from '@/api/types'

/** Whether a pull was refused because the server purged what lies above its cursor (ADR-110). */
export function isCursorExpired(err: unknown): boolean {
  return err instanceof APIRequestError && err.apiError?.code === ERROR_CODE.cursor_expired
}

/**
 * Whether a failed push will still be refused on every later attempt.
 * A network error is not an `APIRequestError` at all, a 5xx is the server
 * failing rather than refusing, and a 4xx without the server's error code
 * comes from something in front of it — all keep their batch queued (ADR-059).
 */
export function isPermanentRefusal(err: unknown): err is APIRequestError {
  return (
    err instanceof APIRequestError &&
    Boolean(err.apiError?.code) &&
    isClientError(err.status) &&
    // Retryable here: the client refreshes its token and sends the same envelope again (§2).
    err.status !== UNAUTHORIZED_STATUS &&
    !isTransientClientStatus(err.status)
  )
}
