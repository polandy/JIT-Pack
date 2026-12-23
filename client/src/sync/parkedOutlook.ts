/**
 * G-2 — whether sending a parked change again can work.
 */
import { MAX_CLOCK_AHEAD_MS, parseHLC } from './hlc'
import type { ParkedMutation } from './outboxStore'
import { REJECTION_REASON } from './rejectionReasons'

export type ResendOutlook =
  { kind: 'ok' } | { kind: 'otherAccount' } | { kind: 'never' } | { kind: 'notBefore'; at: number }

/**
 * A resend keeps the change's clock, so a clock the server cannot read is
 * refused every time, and one dated ahead until the server's horizon reaches it.
 */
export function resendOutlook(
  entry: ParkedMutation,
  mayRequeue: boolean,
  now: number,
): ResendOutlook {
  if (!mayRequeue) return { kind: 'otherAccount' }
  if (entry.reason === REJECTION_REASON.malformedHlc) return { kind: 'never' }
  if (entry.reason !== REJECTION_REASON.clockAhead) return { kind: 'ok' }
  let millis: number
  try {
    millis = parseHLC(entry.mutation.hlc).millis
  } catch {
    return { kind: 'never' }
  }
  return millis > now + MAX_CLOCK_AHEAD_MS
    ? { kind: 'notBefore', at: millis - MAX_CLOCK_AHEAD_MS }
    : { kind: 'ok' }
}
