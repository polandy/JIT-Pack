/** G-2 — a queue the device could not read at start is said, and read again when the app comes back. */
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createServerBackend } from '../server'
import { useSyncStatus } from '../../useSyncStatus'
import { useUnsentChanges } from '../../useUnsentChanges'
import type { PullResponse, PushResponse } from '@/api/types'
import { HLCGenerator } from '@/sync/hlc'
import { fakeApiClient, MemoryOutboxStore } from '@/__tests__/fakes'
import { fixedClock } from '@/__tests__/fixedClock'
import { installHarness } from '@/__tests__/harness'

const owner = { origin: 'https://jitpack.example.com', subject: 'alice' }

function build() {
  const store = new MemoryOutboxStore([
    {
      partition: 'trip:t1',
      owner,
      mutation: {
        mutation_id: 'm1',
        op: 'upsert',
        table: 'trip_items',
        id: 'i1',
        fields: { quantity: 3 },
        hlc: '0000000001000-0000-abcd1234',
      },
    },
  ])
  const client = fakeApiClient()
  client.get.mockResolvedValue({
    changes: [],
    next_cursor: 0,
    has_more: false,
  } satisfies PullResponse)
  client.post.mockResolvedValue({
    results: [],
    pull_hint: { next_cursor: 0 },
  } satisfies PushResponse)
  const syncStatus = useSyncStatus(fixedClock)
  const backend = createServerBackend({
    client,
    hlc: new HLCGenerator(fixedClock, 'abcd1234'),
    baseUrl: owner.origin,
    syncStatus,
    now: fixedClock,
    apply: vi.fn(),
    onEvent: vi.fn(),
    onLive: vi.fn(),
    onMasterPulled: vi.fn(),
    onConnected: vi.fn(),
    owner: () => owner,
    outboxStore: store,
  })
  const pushed = () => client.post.mock.calls.filter(([path]) => path === '/api/v1/trips/t1/sync')
  return { store, syncStatus, backend, pushed }
}

describe('a queue that could not be read at start (G-2)', () => {
  beforeEach(() => void installHarness())

  it('never reads as synced, however often the server answers', async () => {
    const { store, syncStatus, backend } = build()
    vi.spyOn(store, 'loadPending').mockRejectedValue(new Error('storage timeout'))

    await backend.connect()
    await backend.drainMaster()

    expect(syncStatus.lastSyncedAt.value).not.toBeNull()
    expect(syncStatus.state.value).toBe('unread')
    expect(syncStatus.label.value).toBe('Maybe not everything was sent')
    const unsent = useUnsentChanges({
      outbox: backend.outbox,
      syncStatus,
      now: fixedClock,
      drainMaster: () => backend.drainMaster(),
      drainTrip: (tripId) => backend.drainTrip(tripId),
      confirmDiscard: () => Promise.resolve(true),
    })
    await unsent.refresh()
    expect(unsent.reading.value).toBe('failed')
  })

  it('reads and sends it when the app comes back', async () => {
    const { store, syncStatus, backend, pushed } = build()
    vi.spyOn(store, 'loadPending').mockRejectedValueOnce(new Error('storage timeout'))
    await backend.connect()
    expect(pushed()).toHaveLength(0)

    backend.resume()
    await flushPromises()

    expect(pushed()).toHaveLength(1)
    expect(syncStatus.pendingCount.value).toBe(0)
    expect(syncStatus.state.value).toBe('synced')
  })
})
