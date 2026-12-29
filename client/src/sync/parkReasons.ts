/** Reasons this device parks a mutation itself (C2, P-5); apart from the server-held `rejectionReasons.ts`. */

/** The vocabulary, named once (CODING_PRINCIPLES §4a). */
export const PARK_REASON = Object.freeze({
  otherAccount: 'other_account',
  /** The server knows the change already and, being an older one, does not say whether it took it. */
  unconfirmed: 'unconfirmed',
} as const)

/** One of the device's own reasons. */
export type ParkReason = (typeof PARK_REASON)[keyof typeof PARK_REASON]
