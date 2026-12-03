/** Typed stand-ins for the sync layer's collaborators, so a spec never casts a partial object through `unknown` (A7). */
import { vi } from 'vitest'

import type { Mutation } from '@/api/types'
import { fixedClock } from '@/__tests__/fixedClock'
import { APIClient } from '@/sync/apiClient'
import type { OutboxOwner, OutboxStore, ParkedMutation, PendingMutation } from '@/sync/outboxStore'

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
  remove(ids: string[]) {
    this.pending = this.pending.filter((p) => !ids.includes(p.mutation.mutation_id))
    return Promise.resolve()
  }
  park(partition: string, mutation: Mutation, reason: string, at: number) {
    this.pending = this.pending.filter((p) => p.mutation.mutation_id !== mutation.mutation_id)
    this.parked.push({ partition, mutation, reason, at })
    return Promise.resolve()
  }
  loadParked() {
    return Promise.resolve([...this.parked])
  }
  whenSettled() {
    return Promise.resolve()
  }
}
