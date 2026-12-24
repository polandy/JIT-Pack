/** What a push says to its caller besides its result: refusals and lost fields. */
import type { PartitionType } from '@/sync/partition'

/**
 * What one push had refused, and why (Sync-API §5, ADR-031).
 *
 * Reported per *push* rather than per mutation, for the same reason the
 * conflict report is: a reconnect drains a whole queue, and a refusal that
 * repeats across it would stack a wall of identical signals.
 */
export interface RejectionReport {
  /** How many mutations of this push the server refused. */
  count: number
  /** The reason of the last of them — the closed vocabulary of §5. */
  reason: string
  /** How many changes were sent again without a refused row they named, and so are not undone. */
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
