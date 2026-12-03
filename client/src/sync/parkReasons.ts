/** Reasons this device parks a mutation itself (C2); apart from the server-held `rejectionReasons.ts`. */

/** The vocabulary, named once (CODING_PRINCIPLES §4a). */
export const PARK_REASON = Object.freeze({
  otherAccount: 'other_account',
} as const)

/** One of the device's own reasons. */
export type ParkReason = (typeof PARK_REASON)[keyof typeof PARK_REASON]
