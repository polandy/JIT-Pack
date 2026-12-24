/** What the outbox is wired with, and what it reports back. */
import type { NowMs } from '@/lib/clock'
import type { OutboxOwner, OutboxStore, ParkedMutation } from '@/sync/outboxStore'
import type { PartitionRef } from '@/sync/partition'
import type { ConflictReport, RejectionReport } from '@/sync/pushReports'

/** How far a partition's feed was read, and the rows that reading left live (ADR-112). */
export interface PartitionState {
  cursor: number
  held: string[]
}

/** Optional wiring: without a store the outbox behaves exactly as before. */
export interface SyncOutboxOptions {
  /** Where the queue is kept across sessions. Omitted → memory only. */
  store?: OutboxStore
  /** Called when a mutation is taken out of the queue for good. */
  onParked?: (entry: ParkedMutation) => void
  /**
   * Called after a push whose answer says the server dropped fields of this
   * device's changes (NFR-4.2a `merged`). The partition travels with the
   * count because it decides which of the two conflict logs the user is
   * being pointed at.
   */
  onConflicts?: (report: ConflictReport) => void
  /**
   * Called after a push the server refused mutations of. The repair itself
   * needs no caller — it arrives through the ordinary pull, or is applied
   * locally — so this exists only to say that it happened: a row that
   * changes back under the user's hands with nothing said is its own defect
   * (ADR-031).
   */
  onRejections?: (report: RejectionReport) => void
  /**
   * Called when the device starts or stops being able to keep the queue.
   * G-2 must not promise durability it does not have (NFR-4.11).
   */
  onDurabilityChanged?: (durable: boolean) => void
  /**
   * How many of this device's own edits are still on their way into the
   * queue's storage (FR-25.15). Deliberately narrower than the queue: a
   * mutation the server has taken is captured, and a drain rewriting the
   * queue is not an edit — so only `enqueue` moves this number.
   */
  onCaptureChanged?: (uncaptured: number) => void
  /** Who is sending now (C2): stamped on every queued mutation; one stamped otherwise is parked, never sent. */
  owner?: () => OutboxOwner
  /**
   * Called with the partition's new state after every pulled page; a replay is reported once, after its
   * drop (ADR-112). A discard waits for the answer: false says the state was not kept. Nothing to
   * answer means nothing is kept across sessions.
   */
  onPulled?: (partition: PartitionRef, state: PartitionState) => Promise<boolean> | undefined
  /** Injected clock — parked entries are stamped with it, never Date.now(). */
  now: NowMs
}
