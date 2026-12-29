/** The server backend over its row cache (ADR-112): a cold start without network shows the last pull. */
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createServerBackend, type ServerBackendDeps } from '../server'
import { installHarness } from '@/__tests__/harness'
import { fixedClock } from '@/__tests__/fixedClock'
import { FakeLocks } from '@/__tests__/fakeLocks'
import { createRowCache, SERVER_CACHE_DB, type RowCache } from '@/local/rowCache'
import { IndexedDBPersistence } from '@/local/persistence'
import { useSyncStatus } from '@/composables/useSyncStatus'
import { HLCGenerator } from '@/sync/hlc'
import { MASTER_PARTITION, tripPartition } from '@/sync/partition'
import type { APIClient } from '@/sync/apiClient'
import { fakeApiClient, MemoryOutboxStore } from '@/__tests__/fakes'
import type { OutboxStore } from '@/sync/outboxStore'
import type { PullChange, PullResponse } from '@/api/types'

const owner = { origin: 'https://pack.example', subject: 'alice' }
// A second ahead of the fixed clock, within the C3 horizon.
const REMOTE_HLC = '1773478801000-0003-ffffffff'
const tripRow: PullChange = {
  seq: 4,
  table: 'trips',
  id: 't1',
  deleted: false,
  row: { name: 'Engadin', updated_hlc: REMOTE_HLC },
}
const itemRow: PullChange = {
  seq: 9,
  table: 'trip_items',
  id: 'r1',
  deleted: false,
  row: { name: 'Socken' },
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
  installHarness()
})

const persistence = () => new IndexedDBPersistence({ name: SERVER_CACHE_DB })

/** What an earlier session of the same account left on the device. */
async function earlierSession(): Promise<void> {
  const cache = createRowCache(persistence())
  await cache.open(owner)
  await Promise.all([
    cache.saveRows([tripRow, itemRow]),
    cache.savePartition(MASTER_PARTITION, { cursor: 4, held: ['trips/t1'] }),
    cache.savePartition(tripPartition('t1'), { cursor: 9, held: ['trip_items/r1'] }),
  ])
}

function build(
  get: APIClient['get'],
  rowCache?: RowCache,
  outboxStore?: OutboxStore,
  extra: Partial<ServerBackendDeps> = {},
) {
  const applied: PullChange[][] = []
  const hlc = new HLCGenerator(fixedClock, 'abcd1234')
  const client = fakeApiClient()
  client.get.mockImplementation(get)
  const backend = createServerBackend({
    client,
    hlc,
    baseUrl: owner.origin,
    syncStatus: useSyncStatus(fixedClock),
    now: fixedClock,
    apply: (changes) => {
      applied.push(changes)
      backend.applied(changes)
    },
    onEvent: vi.fn(),
    onLive: vi.fn(),
    onMasterPulled: vi.fn(),
    onConnected: vi.fn(),
    owner: () => owner,
    rowCache,
    outboxStore,
    ...extra,
  })
  return { backend, applied, hlc }
}

const offline = () => vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
const empty = (cursor: number): PullResponse => ({
  changes: [],
  next_cursor: cursor,
  has_more: false,
})

describe('server backend with a row cache (ADR-112, A1)', () => {
  it('neither claims nor clears the cache on a start whose account another tab has already replaced (C2)', async () => {
    const bob = { ...owner, subject: 'bob' }
    const bobPage = createRowCache(persistence())
    await bobPage.open(bob)
    await bobPage.saveRows([tripRow])
    const { backend, applied } = build(offline(), createRowCache(persistence()), undefined, {
      ownerChanged: () => true,
    })

    await backend.connect()

    expect(applied.flat()).toEqual([])
    const kept = await createRowCache(persistence()).open(bob)
    expect(kept?.changes.map((c) => c.id)).toEqual(['t1'])
  })

  it('shows the cached master and trip rows on a cold start without network', async () => {
    await earlierSession()
    const { backend, applied } = build(offline(), createRowCache(persistence()))

    await backend.connect()
    await backend.drainMaster()

    expect(
      applied
        .flat()
        .map((c) => c.id)
        .sort(),
    ).toEqual(['r1', 't1'])
    expect(backend.masterDataLoaded()).toBe(true)
    expect(backend.tripDataLoaded('t1')).toBe(true)
    expect(backend.tripDataLoaded('t2')).toBe(false)
  })

  it('counts a cached trip as on the device but not as pulled, so a list still asks the server for it', async () => {
    await earlierSession()
    const get = vi.fn().mockResolvedValue(empty(9))
    const { backend } = build(get, createRowCache(persistence()))
    await backend.connect()

    expect(backend.tripPulled('t1')).toBe(false)
    await backend.drainTrip('t1')
    expect(backend.tripPulled('t1')).toBe(true)
  })

  it('pulls each partition on from its cached cursor', async () => {
    await earlierSession()
    const get = vi.fn().mockResolvedValue(empty(9))
    const { backend } = build(get, createRowCache(persistence()))
    await backend.connect()

    await backend.drainMaster()
    await backend.drainTrip('t1')

    expect(get.mock.calls.map((c) => [c[0], c[1].cursor])).toEqual([
      ['/api/v1/master/sync', '4'],
      ['/api/v1/trips/t1/sync', '9'],
    ])
  })

  it('advances the device clock past every cached clock, as a pull would (Sync-API §3)', async () => {
    await earlierSession()
    const { backend, hlc } = build(offline(), createRowCache(persistence()))
    await backend.connect()

    expect(hlc.next() > REMOTE_HLC).toBe(true)
  })

  it('caches every change the stores take, but not the ones it loaded itself', async () => {
    await earlierSession()
    const cache = createRowCache(persistence())
    const saveRows = vi.spyOn(cache, 'saveRows')
    const { backend } = build(offline(), cache)
    await backend.connect()
    expect(saveRows).not.toHaveBeenCalled()

    backend.applied([{ ...itemRow, id: 'r2' }])
    await cache.whenSaved()

    expect((await persistence().load()).map((c) => c.id).sort()).toEqual(['r1', 'r2', 't1'])
  })

  it('counts a cache write as a capture under way until it is on the device (FR-25.15)', async () => {
    const cache = createRowCache(persistence())
    const saveRows = vi.spyOn(cache, 'saveRows')
    const { backend } = build(offline(), cache)
    await backend.connect()
    expect(backend.capturePending.value).toBe(false)

    backend.applied([itemRow])
    expect(backend.capturePending.value).toBe(true)
    await saveRows.mock.results[0]!.value

    expect(backend.capturePending.value).toBe(false)
    expect((await persistence().load()).map((c) => c.id)).toEqual(['r1'])
  })

  it('keeps each pulled page’s cursor, so the next start goes on from it', async () => {
    const get = vi.fn().mockResolvedValue({ changes: [tripRow], next_cursor: 4, has_more: false })
    const { backend } = build(get, createRowCache(persistence()))
    await backend.connect()
    await backend.drainMaster()

    const next = build(offline(), createRowCache(persistence()))
    await next.backend.connect()
    expect(next.backend.masterDataLoaded()).toBe(true)
    expect(next.applied.flat().map((c) => c.id)).toEqual(['t1'])
  })

  it('reads a partition a second tab edited from the start again, so an edit that lost the merge does not stay', async () => {
    await earlierSession()
    const locks = new FakeLocks()
    await createRowCache(persistence(), locks).open(owner)
    const second = createRowCache(persistence(), locks)
    const { backend } = build(offline(), second)
    await backend.connect()

    backend.applied([{ ...itemRow, seq: 0, row: { name: 'Socken', state: 'packing_now' } }])
    backend.enqueue(tripPartition('t1'), [
      {
        mutation: {
          mutation_id: 'm1',
          op: 'upsert',
          table: 'trip_items',
          id: 'r1',
          fields: { state: 'packing_now' },
          hlc: REMOTE_HLC,
        },
        optimistic: undefined,
      },
    ])
    await second.whenSaved()

    const next = await createRowCache(persistence()).open(owner)
    expect(next?.partitions).toEqual([
      [MASTER_PARTITION, { cursor: 4, held: ['trips/t1'] }],
      [tripPartition('t1'), { cursor: 0, held: ['trip_items/r1'] }],
    ])
  })

  it('does not count a trip as on the device where only an edit of a second tab is', async () => {
    await earlierSession()
    const locks = new FakeLocks()
    await createRowCache(persistence(), locks).open(owner)
    const second = createRowCache(persistence(), locks)
    await second.open(owner)
    await second.markEdited(tripPartition('t2'), ['trip_items/r9'])

    const { backend } = build(offline(), createRowCache(persistence()))
    await backend.connect()

    expect(backend.tripDataLoaded('t1')).toBe(true)
    expect(backend.tripDataLoaded('t2')).toBe(false)
  })

  it('without a cache, a cold start without network has no master rows', async () => {
    const { backend } = build(offline())
    await backend.connect()
    await backend.drainMaster()

    expect(backend.masterDataLoaded()).toBe(false)
    expect(backend.masterPullFailed()).toBe(true)
  })

  it('keeps a discarded change parked when the cache cannot keep the reset cursor', async () => {
    const store = new MemoryOutboxStore(
      [],
      [
        {
          partition: 'master',
          mutation: {
            mutation_id: 'm1',
            op: 'upsert',
            table: 'trips',
            id: 't1',
            fields: {},
            hlc: REMOTE_HLC,
          },
          reason: 'refused',
          at: 1,
        },
      ],
    )
    const cache = createRowCache(persistence())
    const refusing: RowCache = { ...cache, savePartition: () => Promise.resolve(false) }
    const { backend } = build(offline(), refusing, store)

    await backend.outbox!.discard(['m1'])

    expect(store.parked).toHaveLength(1)
  })
})
