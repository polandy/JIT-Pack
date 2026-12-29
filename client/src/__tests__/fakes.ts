/** Typed stand-ins for the sync layer's collaborators, so a spec never casts a partial object through `unknown` (A7). */
import { vi } from 'vitest'

import type { Mutation } from '@/api/types'
import { fixedClock } from '@/__tests__/fixedClock'
import { APIClient } from '@/sync/apiClient'
import type {
  OutboxOwner,
  OutboxStore,
  ParkedMutation,
  PendingMutation,
  QueueMarks,
} from '@/sync/outboxStore'

/** A real {@link APIClient} whose every transport method is a mock that answers nothing until a spec says so. */
export function fakeApiClient() {
  return Object.assign(new APIClient('', () => null, { now: fixedClock }), {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
    putRaw: vi.fn(),
    getBlob: vi.fn(),
  })
}

/** What {@link fakeApiClient} returns: an {@link APIClient} whose methods carry the mock API. */
export type FakeApiClient = ReturnType<typeof fakeApiClient>

/** An in-memory {@link OutboxStore} standing in for the device's IndexedDB. */
export class MemoryOutboxStore implements OutboxStore {
  constructor(
    public pending: PendingMutation[] = [],
    public parked: ParkedMutation[] = [],
  ) {}
  loadPending() {
    return Promise.resolve([...this.pending])
  }
  append(partition: string, mutation: Mutation, owner?: OutboxOwner) {
    this.pending.push(owner ? { partition, mutation, owner } : { partition, mutation })
    return Promise.resolve()
  }
  replace(
    replacedId: string,
    partition: string,
    mutation: Mutation,
    owner?: OutboxOwner,
    marks?: QueueMarks,
  ) {
    const at = this.pending.findIndex((p) => p.mutation.mutation_id === replacedId)
    const entry = { partition, mutation, ...(owner && { owner }), ...marks }
    if (at < 0) {
      // Records are keyed by mutation id, so one already stored moves to the tail.
      this.pending = this.pending.filter((p) => p.mutation.mutation_id !== mutation.mutation_id)
      this.pending.push(entry)
    } else this.pending.splice(at, 1, entry)
    return Promise.resolve()
  }
  remove(ids: string[]) {
    this.pending = this.pending.filter((p) => !ids.includes(p.mutation.mutation_id))
    return Promise.resolve()
  }
  park(entry: ParkedMutation) {
    this.pending = this.pending.filter((p) => p.mutation.mutation_id !== entry.mutation.mutation_id)
    void this.discard([entry.mutation.mutation_id])
    this.parked.push(entry)
    return Promise.resolve()
  }
  requeue(
    parkedId: string,
    partition: string,
    mutation: Mutation,
    owner?: OutboxOwner,
    marks?: QueueMarks,
  ) {
    void this.discard([parkedId])
    return this.replace('', partition, mutation, owner, marks)
  }
  discard(ids: string[]) {
    this.parked = this.parked.filter((p) => !ids.includes(p.mutation.mutation_id))
    return Promise.resolve()
  }
  loadParked() {
    return Promise.resolve([...this.parked])
  }
  whenSettled() {
    return Promise.resolve()
  }
}
