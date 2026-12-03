/**
 * The reasons this device parks a mutation itself, without asking the server (C2). Kept out of
 * `rejectionReasons.ts`, whose vocabulary `internal/api/reject_vocabulary_test.go` holds to the server's.
 */

/** The vocabulary, named once (CODING_PRINCIPLES §4a). */
export const PARK_REASON = Object.freeze({
  otherAccount: 'other_account',
} as const)

/** One of the device's own reasons. */
export type ParkReason = (typeof PARK_REASON)[keyof typeof PARK_REASON]
