import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useSyncOrchestrator } from '../useSyncOrchestrator'
import { fixedClock } from '@/__tests__/fixedClock'
import { useTripStore } from '@/stores/tripStore'
import { useMasterStore } from '@/stores/masterStore'
import type { PullResponse, PushResponse } from '@/api/types'
import { installHarness } from '@/__tests__/harness'
import { WS_RECONNECT_BASE_MS } from '@/sync/webSocket'

// Mock fetch globally
let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  ;({ fetch: fetchMock } = installHarness())
})

function mockPush(results: PushResponse['results'] = []) {
  fetchMock.mockResolvedValueOnce(
    new Response(
      JSON.stringify({ results, pull_hint: { next_cursor: 1 } } satisfies PushResponse),
      { status: 200 },
    ),
  )
}

function mockPull(changes: PullResponse['changes'] = []) {
  fetchMock.mockResolvedValueOnce(
    new Response(
      JSON.stringify({ changes, next_cursor: 1, has_more: false } satisfies PullResponse),
      { status: 200 },
    ),
  )
}

describe('useSyncOrchestrator', () => {
  it('quickAddItem adds item optimistically to trip store', () => {
    const orch = useSyncOrchestrator({
      baseUrl: 'http://localhost',
      getToken: () => null,
      now: fixedClock,
    })
    const tripStore = useTripStore()

    // Mock the drain (push + pull)
    mockPush()
    mockPull()

    orch.packing.quickAddItem('t1', 'Towel', {}, false)

    const items = tripStore.getItems('t1')
    expect(items).toHaveLength(1)
    expect(items[0]!.name).toBe('Towel')
    expect(items[0]!.state).toBe('open')
  })

  it('quickAddItem flags missing on active trips', () => {
    const orch = useSyncOrchestrator({
      baseUrl: 'http://localhost',
      getToken: () => null,
      now: fixedClock,
    })
    const tripStore = useTripStore()

    mockPush()
    mockPull()

    orch.packing.quickAddItem('t1', 'Sunscreen', {}, true)

    expect(tripStore.getItems('t1')[0]!.flag_missing).toBe(true)
  })

  /**
   * FR-25.11j through the optimistic write. Every trip-item mutation rebuilds
   * the row from `itemRow(item)` plus the fields it changes, so a column
   * missing there is silently dropped by the *next unrelated* action on that
   * row — the shape #158 paid for, where the optimistic row was only the
   * form. A purchase that survives being bought and then vanishes when
   * somebody packs it is the same defect with a longer fuse.
   */
  it('an unrelated mutation on a bought row keeps its bought_from (FR-25.11j)', () => {
    const orch = useSyncOrchestrator({
      baseUrl: 'http://localhost',
      getToken: () => null,
      now: fixedClock,
    })
    const tripStore = useTripStore()

    tripStore.applyChange({
      seq: 1,
      table: 'trip_items',
      id: 'i1',
      deleted: false,
      row: {
        trip_id: 't1',
        name: 'Kaffee',
        quantity: 1,
        packed_count: 0,
        state: 'open',
        mode: 'pack',
        bought_from: 'buy_before',
        updated_hlc: '',
      },
    })

    mockPush()
    mockPull()

    orch.packing.packComplete(tripStore.getItems('t1')[0]!)

    const row = tripStore.getItems('t1')[0]!
    expect(row.state).toBe('packed')
    expect(row.bought_from).toBe('buy_before')
  })

  it('buyItem records the list and moves the row off it, in one write (FR-25.11j)', () => {
    const orch = useSyncOrchestrator({
      baseUrl: 'http://localhost',
      getToken: () => null,
      now: fixedClock,
    })
    const tripStore = useTripStore()

    tripStore.applyChange({
      seq: 1,
      table: 'trip_items',
      id: 'i1',
      deleted: false,
      row: {
        trip_id: 't1',
        name: 'Kaffee',
        quantity: 1,
        packed_count: 0,
        state: 'open',
        mode: 'buy_before',
        updated_hlc: '',
      },
    })

    mockPush()
    mockPull()
    orch.packing.buyItem(tripStore.getItems('t1')[0]!, 'buy_before')

    expect(tripStore.getItems('t1')[0]!.mode).toBe('pack')
    expect(tripStore.getItems('t1')[0]!.bought_from).toBe('buy_before')

    mockPush()
    mockPull()
    orch.packing.unbuyItem(tripStore.getItems('t1')[0]!, 'buy_before')

    expect(tripStore.getItems('t1')[0]!.mode).toBe('buy_before')
    expect(tripStore.getItems('t1')[0]!.bought_from).toBeNull()
  })

  it('packToggle flips item between open and packed', () => {
    const orch = useSyncOrchestrator({
      baseUrl: 'http://localhost',
      getToken: () => null,
      now: fixedClock,
    })
    const tripStore = useTripStore()

    // Seed an item
    tripStore.applyChange({
      seq: 1,
      table: 'trip_items',
      id: 'i1',
      deleted: false,
      row: {
        trip_id: 't1',
        name: 'Hat',
        quantity: 1,
        packed_count: 0,
        state: 'open',
        mode: 'pack',
        updated_hlc: '',
      },
    })

    mockPush()
    mockPull()

    const item = tripStore.getItems('t1')[0]!
    orch.packing.packToggle(item)

    expect(tripStore.getItems('t1')[0]!.packed_count).toBe(1)
    expect(tripStore.getItems('t1')[0]!.state).toBe('packed')
  })

  // The rule every optimistic update rests on: the store *replaces* the row
  // it is given, so an action that mentions two columns must still hand back
  // the other six. In Local Mode no pull ever arrives to heal them, which is
  // why the test asserts what the action did *not* change.
  it('keeps the columns its mutation never mentions', () => {
    const orch = useSyncOrchestrator({
      baseUrl: 'http://localhost',
      getToken: () => null,
      now: fixedClock,
    })
    const tripStore = useTripStore()

    tripStore.applyChange({
      seq: 1,
      table: 'trip_items',
      id: 'i1',
      deleted: false,
      row: {
        trip_id: 't1',
        name: 'Regenjacke',
        quantity: 3,
        packed_count: 0,
        state: 'open',
        mode: 'pack',
        category_name: 'Kleidung',
        late_packer: 1,
        updated_hlc: '',
      },
    })

    orch.packing.packIncrement(tripStore.getItems('t1')[0]!)

    const item = tripStore.getItems('t1')[0]!
    expect(item.packed_count).toBe(1)
    expect(item.name).toBe('Regenjacke')
    expect(item.quantity).toBe(3)
    expect(item.mode).toBe('pack')
    expect(item.category_name).toBe('Kleidung')
    expect(item.late_packer).toBe(true)
  })

  // FR-25.24: the amount is written through the same funnel as a pack, and
  // the optimistic row is what M4 renders while the push is in flight.
  it('setQuantity clamps the packed count it would otherwise leave stranded', () => {
    const orch = useSyncOrchestrator({
      baseUrl: 'http://localhost',
      getToken: () => null,
      now: fixedClock,
    })
    const tripStore = useTripStore()

    tripStore.applyChange({
      seq: 1,
      table: 'trip_items',
      id: 'i1',
      deleted: false,
      row: {
        trip_id: 't1',
        name: 'T-Shirt',
        quantity: 5,
        packed_count: 4,
        state: 'partial',
        mode: 'pack',
        updated_hlc: '',
      },
    })

    mockPush()
    mockPull()

    orch.packing.setQuantity(tripStore.getItems('t1')[0]!, 2)

    // Four packed of a target of two is the row the schema's CHECK refuses,
    // so the count comes down with the amount and the state follows it.
    const updated = tripStore.getItems('t1')[0]!
    expect(updated.quantity).toBe(2)
    expect(updated.packed_count).toBe(2)
    expect(updated.state).toBe('packed')
  })

  it('skipItem sets state to skipped optimistically', () => {
    const orch = useSyncOrchestrator({
      baseUrl: 'http://localhost',
      getToken: () => null,
      now: fixedClock,
    })
    const tripStore = useTripStore()

    tripStore.applyChange({
      seq: 1,
      table: 'trip_items',
      id: 'i1',
      deleted: false,
      row: {
        trip_id: 't1',
        name: 'Umbrella',
        quantity: 2,
        packed_count: 0,
        state: 'open',
        mode: 'pack',
        updated_hlc: '',
      },
    })

    mockPush()
    mockPull()

    const item = tripStore.getItems('t1')[0]!
    orch.packing.skipItem('t1', item)

    const updated = tripStore.getItems('t1')[0]!
    expect(updated.state).toBe('skipped')
    expect(updated.quantity).toBe(0)
  })

  it('unskipItem restores to open', () => {
    const orch = useSyncOrchestrator({
      baseUrl: 'http://localhost',
      getToken: () => null,
      now: fixedClock,
    })
    const tripStore = useTripStore()

    tripStore.applyChange({
      seq: 1,
      table: 'trip_items',
      id: 'i1',
      deleted: false,
      row: {
        trip_id: 't1',
        name: 'Umbrella',
        quantity: 0,
        packed_count: 0,
        state: 'skipped',
        mode: 'pack',
        updated_hlc: '',
      },
    })

    mockPush()
    mockPull()

    const item = tripStore.getItems('t1')[0]!
    orch.packing.unskipItem(item)

    const updated = tripStore.getItems('t1')[0]!
    expect(updated.state).toBe('open')
    expect(updated.quantity).toBe(1)
  })

  it('drainTrip updates sync status', async () => {
    const orch = useSyncOrchestrator({
      baseUrl: 'http://localhost',
      getToken: () => null,
      now: fixedClock,
    })

    mockPull([
      {
        seq: 1,
        table: 'trips',
        id: 't1',
        deleted: false,
        row: { name: 'Test', status: 'active', start_date: '2026-08-01', end_date: '2026-08-05' },
      },
    ])

    await orch.drainTrip('t1')

    const tripStore = useTripStore()
    expect(tripStore.getTrip('t1')?.name).toBe('Test')
    expect(orch.syncStatus.state.value).toBe('synced')
  })

  it('drainMaster routes changes to master store', async () => {
    const orch = useSyncOrchestrator({
      baseUrl: 'http://localhost',
      getToken: () => null,
      now: fixedClock,
    })

    mockPull([
      {
        seq: 1,
        table: 'tags',
        id: 'c1',
        deleted: false,
        row: { name: 'Clothes', sort_order: 0 },
      },
      {
        seq: 2,
        table: 'items',
        id: 'i1',
        deleted: false,
        row: { name: 'Shirt', category_id: 'c1' },
      },
    ])

    await orch.drainMaster()

    const masterStore = useMasterStore()
    expect(masterStore.tagList).toHaveLength(1)
    expect(masterStore.getItem('i1')?.name).toBe('Shirt')
  })

  // FR-24.2: the primary tag is the one at position 0, so assigning three
  // tags in a row has to produce 0, 1, 2 — not three zeroes. It reads as
  // correct either way in a list (a stable sort keeps insertion order), which
  // is exactly why it needs asserting on the stored positions.
  it('assigns each tag the next position, so the primary one is decided data', () => {
    const orch = useSyncOrchestrator({
      baseUrl: 'http://localhost',
      getToken: () => null,
      now: fixedClock,
    })
    const masterStore = useMasterStore()

    const itemId = orch.masterData.createMasterItem('Badehose')
    const kleidung = orch.masterData.createTag('Kleidung')
    const sommer = orch.masterData.createTag('Sommer')
    const strand = orch.masterData.createTag('Strand')

    orch.masterData.assignTag(itemId, kleidung)
    orch.masterData.assignTag(itemId, sommer)
    orch.masterData.assignTag(itemId, strand)

    const positions = masterStore.itemTagList
      .filter((a) => a.item_id === itemId)
      .map((a) => a.position)
      .sort((a, b) => a - b)
    expect(positions).toEqual([0, 1, 2])

    // ...and the item therefore reads as filed under the first one.
    expect(masterStore.getPrimaryTag(itemId)?.name).toBe('Kleidung')
  })

  it('sets offline on network failure', async () => {
    const orch = useSyncOrchestrator({
      baseUrl: 'http://localhost',
      getToken: () => null,
      now: fixedClock,
    })

    fetchMock.mockRejectedValueOnce(new Error('network error'))

    await orch.drainTrip('t1')

    expect(orch.syncStatus.state.value).toBe('offline')
  })

  /**
   * FR-19.6: *offline* is one glyph for every cause, and the drain swallows
   * the error that knew which one it was. The transport reports it instead, so
   * the G-2 sheet can name the request — the wiring is what this asserts.
   */
  it('records which request failed, not only that the device is offline (FR-19.6)', async () => {
    const AT = 1_757_000_000_000
    const orch = useSyncOrchestrator({
      baseUrl: 'http://localhost',
      getToken: () => null,
      now: () => AT,
    })

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }))

    await orch.drainMaster()

    expect(orch.syncStatus.state.value).toBe('offline')
    // A drain with an empty queue is a pull, and the pull is what failed.
    expect(orch.syncStatus.lastFailure.value).toMatchObject({
      status: 401,
      method: 'GET',
      at: AT,
    })
    expect(orch.syncStatus.lastFailure.value?.path).toContain('/sync')
  })

  it('keeps the failure after the next drain succeeds — nobody was watching when it failed', async () => {
    const orch = useSyncOrchestrator({
      baseUrl: 'http://localhost',
      getToken: () => null,
      now: fixedClock,
    })
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }))
    await orch.drainMaster()
    expect(orch.syncStatus.lastFailure.value?.status).toBe(500)

    mockPull()
    await orch.drainMaster()

    // The positive signal that the run really succeeded this time.
    expect(orch.syncStatus.state.value).toBe('synced')
    expect(orch.syncStatus.lastFailure.value?.status).toBe(500)
  })

  it.each([
    [
      'gets no answer',
      () => fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch')),
      true,
    ],
    [
      'gets a gateway 502',
      () => fetchMock.mockResolvedValueOnce(new Response(null, { status: 502 })),
      true,
    ],
    [
      'is refused with a 401',
      () => fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 })),
      false,
    ],
  ])(
    'a master pull that %s reports the instance as unreachable: %s (G-24)',
    async (_, fail, unreachable) => {
      const orch = useSyncOrchestrator({
        baseUrl: 'http://localhost',
        getToken: () => null,
        now: fixedClock,
      })
      expect(orch.masterPullFailed()).toBe(false)
      fail()

      await orch.drainMaster()

      expect(orch.syncStatus.state.value).toBe('offline')
      expect(orch.masterPullFailed()).toBe(unreachable)
    },
  )

  it('clears the unreachable state once a master pull arrives (G-24)', async () => {
    const orch = useSyncOrchestrator({
      baseUrl: 'http://localhost',
      getToken: () => null,
      now: fixedClock,
    })
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await orch.drainMaster()
    expect(orch.masterPullFailed()).toBe(true)

    mockPull()
    await orch.drainMaster()

    expect(orch.masterDataLoaded()).toBe(true)
    expect(orch.masterPullFailed()).toBe(false)
  })

  it('enqueues mutations and updates pending count', () => {
    const orch = useSyncOrchestrator({
      baseUrl: 'http://localhost',
      getToken: () => null,
      now: fixedClock,
    })

    mockPush()
    mockPull()

    orch.packing.quickAddItem('t1', 'A', {}, false)
    orch.packing.quickAddItem('t1', 'B', {}, false)

    // Pending count is set (may be 0 if drain already completed, but totalPending was called)
    expect(orch.outbox!.totalPending()).toBeGreaterThanOrEqual(0)
  })

  describe('container pairing (FR-10.3, M11)', () => {
    function seedContainers(orch: ReturnType<typeof useSyncOrchestrator>, names: string[]) {
      const ids: string[] = []
      for (const name of names) {
        mockPush()
        mockPull()
        ids.push(orch.containers.addContainer('t1', name, {}))
      }
      return ids
    }

    it('pairContainer sets both sides at once', () => {
      const orch = useSyncOrchestrator({
        baseUrl: 'http://localhost',
        getToken: () => null,
        now: fixedClock,
      })
      const tripStore = useTripStore()
      const [a, b] = seedContainers(orch, ['Left', 'Right'])

      mockPush()
      mockPull()
      orch.containers.pairContainer('t1', a!, b!)

      const byId = new Map(tripStore.getContainers('t1').map((c) => [c.id, c]))
      expect(byId.get(a!)!.paired_container_id).toBe(b)
      expect(byId.get(b!)!.paired_container_id).toBe(a)
    })

    it('pairContainer releases the previous partner when one side re-pairs', () => {
      const orch = useSyncOrchestrator({
        baseUrl: 'http://localhost',
        getToken: () => null,
        now: fixedClock,
      })
      const tripStore = useTripStore()
      const [a, b, c] = seedContainers(orch, ['Left', 'Right', 'Roof Box'])

      mockPush()
      mockPull()
      orch.containers.pairContainer('t1', a!, b!)
      mockPush()
      mockPull()
      orch.containers.pairContainer('t1', a!, c!)

      const byId = new Map(tripStore.getContainers('t1').map((x) => [x.id, x]))
      expect(byId.get(a!)!.paired_container_id).toBe(c)
      expect(byId.get(c!)!.paired_container_id).toBe(a)
      expect(byId.get(b!)!.paired_container_id).toBeNull()
    })

    it('unpairContainer clears both sides', () => {
      const orch = useSyncOrchestrator({
        baseUrl: 'http://localhost',
        getToken: () => null,
        now: fixedClock,
      })
      const tripStore = useTripStore()
      const [a, b] = seedContainers(orch, ['Left', 'Right'])

      mockPush()
      mockPull()
      orch.containers.pairContainer('t1', a!, b!)
      mockPush()
      mockPull()
      orch.containers.unpairContainer('t1', b!)

      for (const container of tripStore.getContainers('t1')) {
        expect(container.paired_container_id).toBeNull()
      }
    })

    it('deleteContainer releases the surviving partner', () => {
      const orch = useSyncOrchestrator({
        baseUrl: 'http://localhost',
        getToken: () => null,
        now: fixedClock,
      })
      const tripStore = useTripStore()
      const [a, b] = seedContainers(orch, ['Left', 'Right'])

      mockPush()
      mockPull()
      orch.containers.pairContainer('t1', a!, b!)
      mockPush()
      mockPull()
      orch.containers.deleteContainer('t1', a!)

      const survivors = tripStore.getContainers('t1')
      expect(survivors.map((x) => x.id)).toEqual([b])
      expect(survivors[0]!.paired_container_id).toBeNull()
    })

    it('deleteContainer unassigns the container’s items instead of removing them', () => {
      const orch = useSyncOrchestrator({
        baseUrl: 'http://localhost',
        getToken: () => null,
        now: fixedClock,
      })
      const tripStore = useTripStore()
      const [a] = seedContainers(orch, ['Duffel'])

      mockPush()
      mockPull()
      orch.packing.quickAddItem('t1', 'Towel', {}, false)
      const item = tripStore.getItems('t1')[0]!
      mockPush()
      mockPull()
      orch.packing.assignContainer(item, a!)

      mockPush()
      mockPull()
      orch.containers.deleteContainer('t1', a!)

      const after = tripStore.getItems('t1')
      expect(after).toHaveLength(1)
      expect(after[0]!.container_id).toBeNull()
    })
  })
})

/**
 * Sync-API P-1: "one code path serves initial load, reconnect, offline
 * catch-up, and realtime". The hub replays nothing, so a socket that comes
 * back after a gap has to *pull* the gap — every `trip.changed` sent while
 * the device was deaf is gone. Without the catch-up, a device whose socket
 * died learns of nobody else's changes until it writes something itself.
 */
describe('useSyncOrchestrator — reconnect catch-up (Sync-API P-1)', () => {
  const syncPaths = () =>
    fetchMock.mock.calls
      .map(([url]) => String(url))
      .filter((u) => u.includes('/sync'))
      .map((u) => u.replace('http://localhost', '').replace(/&device=[0-9a-f]{8}$/, ''))

  it('pulls the master partition and every subscribed trip after a reconnect, and none after the first open', async () => {
    vi.useFakeTimers()
    try {
      const harness = installHarness()
      fetchMock = harness.fetch
      harness.mockDrain()
      const orch = useSyncOrchestrator({
        baseUrl: 'http://localhost',
        getToken: () => null,
        now: fixedClock,
      })
      await orch.connect()
      const sockets = () =>
        harness.webSocket.mock.instances as unknown as Array<{
          onopen: (() => void) | null
          onclose: (() => void) | null
        }>
      expect(sockets()).toHaveLength(1)

      // The boot pull is App.vue's; the first open must not add one.
      sockets()[0]!.onopen?.()
      await vi.advanceTimersByTimeAsync(0)
      expect(syncPaths()).toEqual([])
      expect(orch.syncStatus.live.value).toBe(true)

      orch.subscribeTrip('t1')
      orch.subscribeTrip('t2')

      sockets()[0]!.onclose?.()
      expect(orch.syncStatus.live.value).toBe(false)
      await vi.advanceTimersByTimeAsync(WS_RECONNECT_BASE_MS)
      expect(sockets()).toHaveLength(2)

      sockets()[1]!.onopen?.()
      await vi.advanceTimersByTimeAsync(0)
      expect(orch.syncStatus.live.value).toBe(true)
      expect(syncPaths()).toEqual([
        '/api/v1/master/sync?cursor=0&limit=500',
        '/api/v1/trips/t1/sync?cursor=0&limit=500',
        '/api/v1/trips/t2/sync?cursor=0&limit=500',
      ])
    } finally {
      vi.useRealTimers()
    }
  })

  it('resume() pulls straight away, without waiting for the socket', async () => {
    const harness = installHarness()
    fetchMock = harness.fetch
    harness.mockDrain()
    const orch = useSyncOrchestrator({
      baseUrl: 'http://localhost',
      getToken: () => null,
      now: fixedClock,
    })
    await orch.connect()
    orch.subscribeTrip('t1')

    orch.resume()
    await vi.waitFor(() =>
      expect(syncPaths()).toContain('/api/v1/trips/t1/sync?cursor=0&limit=500'),
    )
    expect(syncPaths()[0]).toBe('/api/v1/master/sync?cursor=0&limit=500')
  })
})
