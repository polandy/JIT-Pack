/**
 * The parked records whose move back to the queue the device refused. Their
 * changes are queued in memory all the same, so each record is out of date: it
 * is hidden, and dropped once its change was answered.
 */
import type { Mutation } from '@/api/types'
import type {
  OutboxOwner,
  OutboxStore,
  ParkedMutation,
  PartitionKey,
  QueueMarks,
} from '@/sync/outboxStore'

export class UnmovedRecords {
  /** The queued mutation's id to the parked record's, which differs where a resend took a new one. */
  private readonly records = new Map<string, string>()

  async move(
    store: OutboxStore | null,
    parkedId: string,
    partition: PartitionKey,
    mutation: Mutation,
    owner?: OutboxOwner,
    marks?: QueueMarks,
  ): Promise<void> {
    this.records.set(mutation.mutation_id, parkedId)
    await store?.requeue(parkedId, partition, mutation, owner, marks)
    this.records.delete(mutation.mutation_id)
  }

  /** Replaces a queued change by one with a new id, which then answers for the record. */
  async replace(
    store: OutboxStore | null,
    replacedId: string,
    partition: PartitionKey,
    mutation: Mutation,
    owner?: OutboxOwner,
    marks?: QueueMarks,
  ): Promise<void> {
    const record = this.records.get(replacedId)
    if (record) {
      this.records.delete(replacedId)
      this.records.set(mutation.mutation_id, record)
    }
    await store?.replace(replacedId, partition, mutation, owner, marks)
  }

  /** The parked changes without the records that are out of date. */
  current(parked: ParkedMutation[]): ParkedMutation[] {
    const stale = new Set(this.records.values())
    return parked.filter((entry) => !stale.has(entry.mutation.mutation_id))
  }

  /** Takes changes that went off the device. */
  async forget(store: OutboxStore | null, ids: string[]): Promise<void> {
    await store?.remove(ids)
    await this.drop(store, ids)
  }

  /** Parks a change; under its old id that overwrites the record. */
  async park(store: OutboxStore | null, entry: ParkedMutation): Promise<void> {
    const id = entry.mutation.mutation_id
    await store?.park(entry)
    if (this.records.get(id) === id) this.records.delete(id)
    else await this.drop(store, [id])
  }

  private async drop(store: OutboxStore | null, ids: string[]): Promise<void> {
    const stale = ids.flatMap((id) => this.records.get(id) ?? [])
    if (stale.length === 0) return
    await store?.discard(stale)
    ids.forEach((id) => this.records.delete(id))
  }
}
