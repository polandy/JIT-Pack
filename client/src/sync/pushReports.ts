/** What a push says to its caller besides its result: refusals and lost fields. */
import type { PartitionType } from '@/sync/partition'

/**
 * What one drain had refused, and why (Sync-API §5, ADR-031).
 *
 * Reported per *drain* rather than per mutation or push: a refusal that
 * repeats across a queue would stack a wall of identical signals, and what
 * became of a change that was sent again is known only at the end.
 */
export interface RejectionReport {
  /** How many mutations the server refused and this device undid. 0 where all that happened is `kept`. */
  count: number
  /** The reason of the last of them — the closed vocabulary of §5 — or null without one. */
  reason: string | null
  /** How many changes the server has taken without a refused row they had named. */
  kept: number
  type: PartitionType
  id: string | null
}

/** What one push lost, and where to go and look at it (NFR-4.2a). */
export interface ConflictReport {
  /** Fields the server dropped across every mutation of this push. */
  count: number
  type: PartitionType
  id: string | null
}
