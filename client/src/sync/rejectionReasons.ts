/**
 * The reasons the server refuses a mutation (Sync-API §5).
 *
 * A `rejected` outcome carries one of these in the push result's `error`.
 * The set is closed and declared server-side (`store.RejectReason`); it is
 * repeated here because it is compared against, and because the *sentence*
 * has to be written in the user's language, which the server does not know.
 *
 * Anything outside the set — a validation error naming a column, an older
 * server saying nothing at all — is deliberately not translated: raw server
 * words are diagnostics, not copy, and G-2 says that no known reason was given.
 */

import { t, type MessageKey } from '@/i18n'
import type { ParkedMutation } from '@/sync/outboxStore'
import { PARK_REASON, type ParkReason } from '@/sync/parkReasons'

/** The vocabulary, named once (CODING_PRINCIPLES §4a). */
export const REJECTION_REASON = Object.freeze({
  notAuthorized: 'not_authorized',
  outOfScope: 'out_of_scope',
  stillReferenced: 'still_referenced',
  templateScope: 'template_scope',
  constraintViolated: 'constraint_violated',
  malformedHlc: 'malformed_hlc',
  clockAhead: 'clock_ahead',
  rowDeleted: 'row_deleted',
  notATripMember: 'not_a_trip_member',
} as const)

/** One of the reasons above. */
export type RejectionReason = (typeof REJECTION_REASON)[keyof typeof REJECTION_REASON]

/**
 * The reasons under which a change keeps its mutation id (P-5). Two refusals are given
 * before the store is reached, so no memo records them. `other_account` is no refusal:
 * the device set the change aside while it was still queued, and the server may have
 * applied it with the answer lost, which only the old id is recognised for.
 */
const UNRECORDED: readonly string[] = [
  REJECTION_REASON.malformedHlc,
  REJECTION_REASON.clockAhead,
  PARK_REASON.otherAccount,
]

/** Whether a change refused for `reason` may be taken once something about it is changed: a clock that is wrong stays wrong. */
export function isRepeatable(reason: string): boolean {
  return !UNRECORDED.includes(reason)
}

/** The reasons that say by themselves that the server has recorded the mutation. */
const RECORDED: readonly string[] = [
  ...Object.values(REJECTION_REASON).filter((reason) => !UNRECORDED.includes(reason)),
  PARK_REASON.unconfirmed,
]

/**
 * Whether the server has recorded a parked change under its id, so that only a new id
 * is looked at. A record that does not say whether its batch was refused keeps the old
 * one unless the reason tells: at worst that is answered `duplicate`, applied twice never.
 */
export function isRecordedRefusal({
  reason,
  wholeBatch,
}: Pick<ParkedMutation, 'reason' | 'wholeBatch'>): boolean {
  if (wholeBatch || UNRECORDED.includes(reason)) return false
  return wholeBatch === false || RECORDED.includes(reason)
}

const REASON_KEYS: Record<RejectionReason | ParkReason, MessageKey> = {
  [REJECTION_REASON.notAuthorized]: 'sync.detail.rejected.notAuthorized',
  [REJECTION_REASON.outOfScope]: 'sync.detail.rejected.outOfScope',
  [REJECTION_REASON.stillReferenced]: 'sync.detail.rejected.stillReferenced',
  [REJECTION_REASON.templateScope]: 'sync.detail.rejected.templateScope',
  [REJECTION_REASON.constraintViolated]: 'sync.detail.rejected.constraintViolated',
  [REJECTION_REASON.malformedHlc]: 'sync.detail.rejected.malformedHlc',
  [REJECTION_REASON.clockAhead]: 'sync.detail.rejected.clockAhead',
  [REJECTION_REASON.rowDeleted]: 'sync.detail.rejected.rowDeleted',
  [REJECTION_REASON.notATripMember]: 'sync.detail.rejected.notATripMember',
  [PARK_REASON.otherAccount]: 'sync.detail.rejected.otherAccount',
  [PARK_REASON.unconfirmed]: 'sync.detail.rejected.unconfirmed',
}

/**
 * The catalogue key that explains `reason`, or null when the server said
 * something this build has no sentence for.
 */
export function rejectionReasonKey(reason: string | null | undefined): MessageKey | null {
  if (!reason) return null
  return REASON_KEYS[reason as RejectionReason | ParkReason] ?? null
}

/**
 * The sentence the toast says when a drain came back with refusals
 * (ADR-031). Composed here rather than in the view because it is the same
 * parts everywhere: how many changes were undone, where this build has a
 * sentence for it why, and how many others were saved without what they named.
 */
export function rejectionToastMessage(count: number, reason: string | null, kept = 0): string {
  const saved = kept > 0 ? t('sync.rejectionToastKept', { n: kept }) : ''
  if (count === 0) return saved
  const headline = t('sync.rejectionToast', { n: count })
  const key = rejectionReasonKey(reason)
  const sentence = key ? `${headline}. ${t(key)}` : `${headline}.`
  return saved ? `${sentence} ${saved}` : sentence
}
