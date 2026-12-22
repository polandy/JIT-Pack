/**
 * HTTP statuses this client has to classify, named once.
 *
 * The outbox deciding whether a refused push can be retried (Sync-API §5)
 * treats a 4xx as final except for the handful below, whose cause is a moment
 * rather than the request. A 401 is a verdict on the credentials: the refresher
 * ends the session on it (§2, ADR-059), the outbox sends the envelope again.
 */

/** No valid credentials: the one status that ends a session whatever its body says. */
export const UNAUTHORIZED_STATUS = 401

/** Refused: ends a session only with the server's `account_deactivated` (ADR-059). */
export const FORBIDDEN_STATUS = 403

/**
 * 4xx statuses whose cause can pass, so the very same request can succeed
 * later: the server timed out waiting for the body, refused an early one,
 * or is rate-limiting this client.
 */
const TRANSIENT_CLIENT_STATUSES = new Set([408, 425, 429])

/** Whether a 4xx is one of those moments rather than a verdict on the request. */
export function isTransientClientStatus(status: number): boolean {
  return TRANSIENT_CLIENT_STATUSES.has(status)
}

/** Whether `status` is in the 4xx range at all. */
export function isClientError(status: number): boolean {
  return status >= 400 && status < 500
}
