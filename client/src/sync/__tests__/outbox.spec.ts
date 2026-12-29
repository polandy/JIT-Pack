import { describe, it, expect, vi, beforeEach } from 'vitest'
import { SyncOutbox } from '../outbox'
import type { SyncOutboxOptions } from '../outboxOptions'
import { fixedClock } from '@/__tests__/fixedClock'
import type {
  APIErrorBody,
  Mutation,
  PushResponse,
  MutationResult,
  PullResponse,
  PullChange,
} from '@/api/types'
import { APIRequestError } from '@/sync/apiClient'
import { fakeApiClient, type FakeApiClient } from '@/__tests__/fakes'
import { HLCGenerator, parseHLC } from '@/sync/hlc'
import { REJECTION_REASON } from '@/sync/rejectionReasons'
import type { OutboxOwner, OutboxStore, ParkedMutation, PendingMutation } from '@/sync/outboxStore'
import { PARK_REASON } from '@/sync/parkReasons'

function mockHLC(): HLCGenerator {
  let counter = 0
  return {
    next: vi.fn(() => `0000000001000-${String(counter++).padStart(4, '0')}-abcd1234`),
    observe: vi.fn(),
    resetToWallClock: vi.fn(),
    deviceId: 'abcd1234',
  } as unknown as HLCGenerator
}

function makeMutation(overrides: Partial<Mutation> = {}): Mutation {
  return {
    mutation_id: crypto.randomUUID(),
    op: 'upsert',
    table: 'trip_items',
    id: 'i1',
    fields: { quantity: 3 },
    hlc: '0000000001000-0000-abcd1234',
    ...overrides,
  }
}

describe('SyncOutbox', () => {
  // The paths carry the scope first (NFR-4.14, ADR-027), so a trip partition
  // with no id cannot interpolate as the literal "null" — a path the
  // server answers 404 and the outbox would retry forever. The positive half
  // is asserted beside it, or a builder returning nothing would pass too.
  describe('the partition a push is addressed to', () => {
    it('names the trip', async () => {
      const outbox = new SyncOutbox(client, hlc, onChanges, {
        now: fixedClock,
      })
      outbox.enqueue('trip', 'trip-1', makeMutation())
      await outbox.drain('trip', 'trip-1')
      expect(client.post).toHaveBeenCalledWith(
        '/api/v1/trips/trip-1/sync',
        expect.anything(),
        expect.any(Function),
      )
    })

    it('names the master partition', async () => {
      const outbox = new SyncOutbox(client, hlc, onChanges, {
        now: fixedClock,
      })
      outbox.enqueue('master', null, makeMutation({ table: 'items' }))
      await outbox.drain('master', null)
      expect(client.post).toHaveBeenCalledWith(
        '/api/v1/master/sync',
        expect.anything(),
        expect.any(Function),
      )
    })

    it('refuses a trip partition without a trip id instead of pushing to "null"', async () => {
      const outbox = new SyncOutbox(client, hlc, onChanges, {
        now: fixedClock,
      })
      outbox.enqueue('trip', null, makeMutation())
      await expect(outbox.drain('trip', null)).rejects.toThrow(/trip id/)
      expect(client.post).not.toHaveBeenCalled()
    })
  })
  let client: FakeApiClient
  let hlc: HLCGenerator
  let onChanges: (changes: PullChange[]) => void
  let onConflicts: SyncOutboxOptions['onConflicts'] & ReturnType<typeof vi.fn>

  beforeEach(() => {
    client = fakeApiClient()
    client.get.mockResolvedValue({
      changes: [],
      next_cursor: 0,
      has_more: false,
    } satisfies PullResponse)
    client.post.mockResolvedValue({
      results: [],
      pull_hint: { next_cursor: 0 },
    } satisfies PushResponse)
    hlc = mockHLC()
    onChanges = vi.fn()
    onConflicts = vi.fn() as typeof onConflicts
  })

  describe('a merged push (NFR-4.2a)', () => {
    it('reports the fields the server merged away, with the partition they came from', async () => {
      const outbox = new SyncOutbox(client, hlc, onChanges, {
        now: fixedClock,
        onConflicts,
      })
      const mutation = makeMutation()
      outbox.enqueue('trip', 'trip-1', mutation)
      client.post.mockResolvedValueOnce({
        results: [
          {
            mutation_id: mutation.mutation_id,
            outcome: 'merged',
            conflicts: [
              { field: 'quantity', losing_value: 9, winning_value: 3 },
              { field: 'state', losing_value: 'open', winning_value: 'packed' },
            ],
          },
        ],
        pull_hint: { next_cursor: 7 },
      } satisfies PushResponse)

      await outbox.drain('trip', 'trip-1')

      // The partition travels with the count because it decides which of
      // the two conflict logs the user is being pointed at.
      expect(onConflicts).toHaveBeenCalledWith({ count: 2, type: 'trip', id: 'trip-1' })
    })

    it('says nothing when the server merged nothing', async () => {
      const outbox = new SyncOutbox(client, hlc, onChanges, {
        now: fixedClock,
        onConflicts,
      })
      const mutation = makeMutation()
      outbox.enqueue('trip', 'trip-1', mutation)
      client.post.mockResolvedValueOnce({
        results: [{ mutation_id: mutation.mutation_id, outcome: 'applied' }],
        pull_hint: { next_cursor: 7 },
      } satisfies PushResponse)

      await outbox.drain('trip', 'trip-1')

      // The positive signal that the drain ran at all, so the silence
      // above is a decision rather than a push that never happened.
      expect(client.post).toHaveBeenCalledTimes(1)
      expect(onConflicts).not.toHaveBeenCalled()
    })

    it('still forgets the mutation — a merge applied, it was not refused', async () => {
      const outbox = new SyncOutbox(client, hlc, onChanges, {
        now: fixedClock,
        onConflicts,
      })
      const mutation = makeMutation()
      outbox.enqueue('trip', 'trip-1', mutation)
      client.post.mockResolvedValueOnce({
        results: [
          {
            mutation_id: mutation.mutation_id,
            outcome: 'merged',
            conflicts: [{ field: 'quantity', losing_value: 9, winning_value: 3 }],
          },
        ],
        pull_hint: { next_cursor: 7 },
      } satisfies PushResponse)

      await outbox.drain('trip', 'trip-1')

      expect(outbox.totalPending()).toBe(0)
      expect(outbox.parkedCount()).toBe(0)
    })
  })

  describe('the clock after a refusal (§3, C3)', () => {
    const T = 1783862400000
    const AHEAD = 48 * 60 * 60 * 1000

    function refusing(error: string) {
      client.post.mockImplementation(async (_path, body) => ({
        results: (body as { mutations: Mutation[] }).mutations.map((m) => ({
          mutation_id: m.mutation_id,
          outcome: 'rejected',
          error,
        })),
        pull_hint: { next_cursor: 0 },
      }))
    }

    /** A device whose date was ahead while it queued, and is right by the time the answer comes. */
    async function refusedWithDateSetAhead(error: string, queued = 1) {
      let now = T + AHEAD
      const real = new HLCGenerator(() => now, 'abcd1234')
      const outbox = new SyncOutbox(client, real, onChanges, { now: fixedClock })
      for (let i = 0; i < queued; i++) {
        outbox.enqueue('trip', 'trip-1', makeMutation({ hlc: real.next() }))
      }
      now = T
      refusing(error)
      const reset = vi.spyOn(real, 'resetToWallClock')
      await outbox.drain('trip', 'trip-1')
      return { real, reset }
    }

    it('a clock_ahead refusal resets the generator once', async () => {
      // More than one push batch, so the drain sees the refusal twice.
      const { real, reset } = await refusedWithDateSetAhead(REJECTION_REASON.clockAhead, 201)

      expect(client.post).toHaveBeenCalledTimes(2)
      expect(reset).toHaveBeenCalledTimes(1)
      expect(parseHLC(real.next()).millis).toBe(T)
    })

    it('another refusal does not reset the generator', async () => {
      const { real, reset } = await refusedWithDateSetAhead(REJECTION_REASON.malformedHlc)

      expect(reset).not.toHaveBeenCalled()
      expect(parseHLC(real.next()).millis).toBe(T + AHEAD)
    })
  })

  it('queues mutations and reports pending count', () => {
    const outbox = new SyncOutbox(client, hlc, onChanges, {
      now: fixedClock,
    })
    expect(outbox.pendingCount('trip', 'trip-1')).toBe(0)

    outbox.enqueue('trip', 'trip-1', makeMutation())
    expect(outbox.pendingCount('trip', 'trip-1')).toBe(1)

    outbox.enqueue('trip', 'trip-1', makeMutation())
    expect(outbox.pendingCount('trip', 'trip-1')).toBe(2)
  })

  it('drains trip outbox: push then pull', async () => {
    const result: MutationResult = { mutation_id: 'u1', outcome: 'applied' }
    client.post.mockResolvedValueOnce({
      results: [result],
      pull_hint: { next_cursor: 5 },
    } satisfies PushResponse)

    client.get.mockResolvedValueOnce({
      changes: [{ seq: 5, table: 'trip_items', id: 'i1', deleted: false, row: { name: 'X' } }],
      next_cursor: 5,
      has_more: false,
    } satisfies PullResponse)

    const outbox = new SyncOutbox(client, hlc, onChanges, {
      now: fixedClock,
    })
    outbox.enqueue('trip', 'trip-1', makeMutation({ mutation_id: 'u1' }))

    await outbox.drain('trip', 'trip-1')

    expect(client.post).toHaveBeenCalledTimes(1)
    expect(client.get).toHaveBeenCalledTimes(1)
    expect(outbox.pendingCount('trip', 'trip-1')).toBe(0)
    expect(onChanges).toHaveBeenCalled()
  })

  it('drains master outbox', async () => {
    client.post.mockResolvedValueOnce({
      results: [{ mutation_id: 'u2', outcome: 'applied' }],
      pull_hint: { next_cursor: 10 },
    } satisfies PushResponse)

    client.get.mockResolvedValueOnce({
      changes: [],
      next_cursor: 10,
      has_more: false,
    } satisfies PullResponse)

    const outbox = new SyncOutbox(client, hlc, onChanges, {
      now: fixedClock,
    })
    outbox.enqueue('master', null, makeMutation({ mutation_id: 'u2', table: 'items' }))

    await outbox.drain('master', null)

    expect(client.post).toHaveBeenCalledWith(
      '/api/v1/master/sync',
      expect.any(Object),
      expect.any(Function),
    )
    expect(outbox.pendingCount('master', null)).toBe(0)
  })

  it('skips push when outbox is empty but still pulls', async () => {
    client.get.mockResolvedValueOnce({
      changes: [{ seq: 3, table: 'trip_items', id: 'i1', deleted: false, row: { name: 'Y' } }],
      next_cursor: 3,
      has_more: false,
    } satisfies PullResponse)

    const outbox = new SyncOutbox(client, hlc, onChanges, {
      now: fixedClock,
    })
    await outbox.drain('trip', 'trip-1')

    expect(client.post).not.toHaveBeenCalled()
    expect(client.get).toHaveBeenCalledTimes(1)
    expect(onChanges).toHaveBeenCalled()
  })

  it('total pending count across all partitions', () => {
    const outbox = new SyncOutbox(client, hlc, onChanges, {
      now: fixedClock,
    })
    outbox.enqueue('trip', 'trip-1', makeMutation())
    outbox.enqueue('trip', 'trip-2', makeMutation())
    outbox.enqueue('master', null, makeMutation())
    expect(outbox.totalPending()).toBe(3)
  })
})

/**
 * Durability (B2, NFR-4.1): the queue lives on the device, replays on boot,
 * and a mutation the server will never accept is parked rather than pushed
 * forever. The store is a hand-written fake behind the consumer-side
 * `OutboxStore` interface — the real IndexedDB one has its own unit.
 */
describe('SyncOutbox durability', () => {
  let client: FakeApiClient
  let hlc: HLCGenerator
  let onChanges: (changes: PullChange[]) => void

  /** In-memory OutboxStore, with a switch for the write the browser refuses. */
  class FakeStore implements OutboxStore {
    pending: PendingMutation[] = []
    parked: ParkedMutation[] = []
    /** When set, the next append rejects with it (quota, aborted tx, …). */
    failAppendWith: Error | null = null
    /** When set, the next park rejects with it. */
    failParkWith: Error | null = null
    /** Every write in the order it ran — the positive signal for ordering. */
    calls: string[] = []

    loadPending() {
      return Promise.resolve([...this.pending])
    }
    append(partition: string, mutation: Mutation, owner?: OutboxOwner) {
      if (this.failAppendWith) {
        const err = this.failAppendWith
        this.failAppendWith = null
        return Promise.reject(err)
      }
      this.pending.push(owner ? { partition, mutation, owner } : { partition, mutation })
      return Promise.resolve()
    }
    remove(ids: string[]) {
      this.calls.push(`remove:${ids.join(',')}`)
      this.pending = this.pending.filter((p) => !ids.includes(p.mutation.mutation_id))
      return Promise.resolve()
    }
    park(entry: ParkedMutation) {
      if (this.failParkWith) {
        const err = this.failParkWith
        this.failParkWith = null
        return Promise.reject(err)
      }
      const id = entry.mutation.mutation_id
      this.calls.push(`park:${id}`)
      this.pending = this.pending.filter((p) => p.mutation.mutation_id !== id)
      this.parked.push(entry)
      return Promise.resolve()
    }
    loadParked() {
      return Promise.resolve([...this.parked])
    }
    requeue() {
      return Promise.resolve()
    }
    replace() {
      return Promise.resolve()
    }
    discard() {
      return Promise.resolve()
    }
    whenSettled() {
      return Promise.resolve()
    }
  }

  function makeOutbox(store: OutboxStore, opts: Partial<SyncOutboxOptions> = {}) {
    return new SyncOutbox(client, hlc, onChanges, {
      store,
      now: fixedClock,
      ...opts,
    })
  }

  beforeEach(() => {
    client = fakeApiClient()
    client.get.mockResolvedValue({
      changes: [],
      next_cursor: 0,
      has_more: false,
    } satisfies PullResponse)
    client.post.mockResolvedValue({
      results: [],
      pull_hint: { next_cursor: 0 },
    } satisfies PushResponse)
    hlc = mockHLC()
    onChanges = vi.fn()
  })

  it('replays a queue an earlier session left behind, before anything is pulled', async () => {
    const store = new FakeStore()
    const first = makeOutbox(store)
    first.enqueue('trip', 'trip-1', makeMutation({ mutation_id: 'u1' }))
    first.enqueue('master', null, makeMutation({ mutation_id: 'u2', table: 'items' }))
    await first.whenPersisted()

    // A new process: nothing in memory, everything still on the device.
    const second = makeOutbox(store)
    expect(second.totalPending()).toBe(0)
    const partitions = await second.restore()

    expect(second.totalPending()).toBe(2)
    expect(second.pendingCount('trip', 'trip-1')).toBe(1)
    expect(second.pendingCount('master', null)).toBe(1)
    expect(partitions).toEqual([
      { type: 'trip', id: 'trip-1' },
      { type: 'master', id: null },
    ])
    // Restoring must not talk to the server — the drain does that.
    expect(client.post).not.toHaveBeenCalled()
    expect(client.get).not.toHaveBeenCalled()
  })

  describe('whose changes a queue holds (C2)', () => {
    const ORIGIN = 'https://jitpack.example.com'
    const alice: OutboxOwner = { origin: ORIGIN, subject: 'user-alice' }
    const bob: OutboxOwner = { origin: ORIGIN, subject: 'user-bob' }

    /** A store holding one change Alice made in an earlier session. */
    async function leftBehindBy(owner: OutboxOwner): Promise<FakeStore> {
      const store = new FakeStore()
      const first = makeOutbox(store, { owner: () => owner })
      first.enqueue('master', null, makeMutation({ mutation_id: 'u1', table: 'items' }))
      await first.whenPersisted()
      return store
    }

    it('stamps each queued change with the instance and account it was made under', async () => {
      const store = await leftBehindBy(alice)
      expect(store.pending.map((p) => p.owner)).toEqual([alice])
    })

    it('sends the queue on when the same account comes back', async () => {
      const store = await leftBehindBy(alice)
      const second = makeOutbox(store, { owner: () => alice })

      expect(await second.restore()).toEqual([{ type: 'master', id: null }])
      expect(second.pendingCount('master', null)).toBe(1)
      expect(second.parkedCount()).toBe(0)
    })

    it("parks another account's changes instead of sending them under this one", async () => {
      const store = await leftBehindBy(alice)
      const parked: ParkedMutation[] = []
      const second = makeOutbox(store, { owner: () => bob, onParked: (e) => parked.push(e) })

      expect(await second.restore()).toEqual([])
      expect(second.totalPending()).toBe(0)
      expect(second.parkedCount()).toBe(1)
      expect(second.lastParkedReason()).toBe(PARK_REASON.otherAccount)
      await second.whenPersisted()
      expect(store.pending).toEqual([])
      expect(store.parked.map((p) => [p.mutation.mutation_id, p.reason])).toEqual([
        ['u1', PARK_REASON.otherAccount],
      ])
      // Stamped with whose it is, not with who parked it.
      expect(store.parked[0]!.owner).toEqual(alice)
      expect(parked).toHaveLength(1)
    })

    it('parks changes made against another instance, whoever is logged in', async () => {
      const store = await leftBehindBy({
        origin: 'https://other.example.com',
        subject: 'user-alice',
      })
      const second = makeOutbox(store, { owner: () => alice })

      expect(await second.restore()).toEqual([])
      expect(second.parkedCount()).toBe(1)
    })

    it('leaves the queue untouched while nobody is logged in yet', async () => {
      const store = await leftBehindBy(alice)
      const loggedOut = makeOutbox(store, { owner: () => ({ origin: ORIGIN, subject: null }) })

      expect(await loggedOut.restore()).toEqual([])
      expect(loggedOut.parkedCount()).toBe(0)
      await loggedOut.whenPersisted()
      expect(store.pending).toHaveLength(1)
      expect(store.parked).toEqual([])
    })

    it('parks a change made without a session once an account logs in', async () => {
      const store = await leftBehindBy({ origin: ORIGIN, subject: null })
      const second = makeOutbox(store, { owner: () => alice })

      expect(await second.restore()).toEqual([])
      expect(second.totalPending()).toBe(0)
      expect(second.lastParkedReason()).toBe(PARK_REASON.otherAccount)
      await second.whenPersisted()
      expect(store.parked.map((p) => p.mutation.mutation_id)).toEqual(['u1'])
    })

    it('reports lost durability when parking a foreign change is refused, and still never sends it', async () => {
      const store = await leftBehindBy(alice)
      store.failParkWith = new Error('QuotaExceededError')
      const second = makeOutbox(store, { owner: () => bob })

      expect(await second.restore()).toEqual([])
      await second.whenPersisted()
      expect(second.isDurable()).toBe(false)
      expect(store.pending.map((p) => p.mutation.mutation_id)).toEqual(['u1'])

      await second.drain('master', null)
      expect(client.post).not.toHaveBeenCalled()
    })

    it('sends an unstamped change on, as every queue before stamping held one', async () => {
      const store = new FakeStore()
      store.pending.push({ partition: 'master', mutation: makeMutation({ mutation_id: 'old' }) })
      const second = makeOutbox(store, { owner: () => bob })

      expect(await second.restore()).toEqual([{ type: 'master', id: null }])
    })
  })

  it('forgets a mutation on the device only once the server has acknowledged it', async () => {
    const store = new FakeStore()
    const outbox = makeOutbox(store)
    outbox.enqueue('trip', 'trip-1', makeMutation({ mutation_id: 'u1' }))
    await outbox.whenPersisted()
    expect(store.pending).toHaveLength(1)

    await outbox.drain('trip', 'trip-1')
    await outbox.whenPersisted()

    expect(store.pending).toEqual([])
    expect(await makeOutbox(store).restore()).toEqual([])
  })

  it('parks a mutation the server rejects and pushes the rest of the batch', async () => {
    const store = new FakeStore()
    const parked: ParkedMutation[] = []
    const outbox = makeOutbox(store, { onParked: (e) => parked.push(e), now: () => 1234 })
    client.post.mockResolvedValueOnce({
      results: [
        { mutation_id: 'bad', outcome: 'rejected', error: 'unknown column: trip_items.nope' },
        { mutation_id: 'good', outcome: 'applied' },
      ],
      pull_hint: { next_cursor: 7 },
    } satisfies PushResponse)

    outbox.enqueue('trip', 'trip-1', makeMutation({ mutation_id: 'bad' }))
    outbox.enqueue('trip', 'trip-1', makeMutation({ mutation_id: 'good' }))
    await outbox.drain('trip', 'trip-1')
    await outbox.whenPersisted()

    expect(outbox.pendingCount('trip', 'trip-1')).toBe(0)
    expect(store.pending).toEqual([])
    expect(store.parked).toEqual([
      {
        partition: 'trip:trip-1',
        mutation: expect.objectContaining({ mutation_id: 'bad' }),
        reason: 'unknown column: trip_items.nope',
        at: 1234,
        wholeBatch: false,
      },
    ])
    expect(parked).toHaveLength(1)
    expect(outbox.parkedCount()).toBe(1)
  })

  it('writes the park before the removal, so a crash between them loses nothing', async () => {
    const store = new FakeStore()
    const outbox = makeOutbox(store)
    client.post.mockResolvedValueOnce({
      results: [
        { mutation_id: 'bad', outcome: 'rejected', error: 'unknown column' },
        { mutation_id: 'good', outcome: 'applied' },
      ],
      pull_hint: { next_cursor: 1 },
    } satisfies PushResponse)

    outbox.enqueue('trip', 'trip-1', makeMutation({ mutation_id: 'bad' }))
    outbox.enqueue('trip', 'trip-1', makeMutation({ mutation_id: 'good' }))
    await outbox.drain('trip', 'trip-1')
    await outbox.whenPersisted()

    // The park moves the row between stores in one transaction, so the
    // removal must neither precede it nor name the same id afterwards.
    expect(store.calls).toEqual(['park:bad', 'remove:good'])
  })

  it('parks a batch the server permanently refuses instead of wedging the queue', async () => {
    const store = new FakeStore()
    const outbox = makeOutbox(store)
    client.post.mockRejectedValueOnce(
      new APIRequestError(422, { code: 'validation', message: 'malformed push envelope' }),
    )

    outbox.enqueue('trip', 'trip-1', makeMutation({ mutation_id: 'u1' }))
    await outbox.drain('trip', 'trip-1')
    await outbox.whenPersisted()

    expect(outbox.pendingCount('trip', 'trip-1')).toBe(0)
    expect(store.parked.map((p) => p.reason)).toEqual(['malformed push envelope'])
    // The positive signal that the queue is not wedged: the pull still ran
    // this cycle, and the next cycle has nothing left to push.
    expect(client.get).toHaveBeenCalledTimes(1)
    client.post.mockClear()
    await outbox.drain('trip', 'trip-1')
    expect(client.post).not.toHaveBeenCalled()
  })

  it('keeps a batch queued when the push failed for a reason a retry can fix', async () => {
    const store = new FakeStore()
    const outbox = makeOutbox(store)
    client.post.mockRejectedValueOnce(new TypeError('Failed to fetch'))

    outbox.enqueue('trip', 'trip-1', makeMutation({ mutation_id: 'u1' }))
    await expect(outbox.drain('trip', 'trip-1')).rejects.toThrow('Failed to fetch')
    await outbox.whenPersisted()

    expect(outbox.pendingCount('trip', 'trip-1')).toBe(1)
    expect(store.parked).toEqual([])
    // It is still a queue, not a graveyard: the next drain re-pushes it.
    await outbox.drain('trip', 'trip-1')
    expect(client.post).toHaveBeenCalledTimes(2)
    expect(outbox.pendingCount('trip', 'trip-1')).toBe(0)
  })

  it.each([
    [401, 'the token is refreshed and the same envelope is sent again'],
    [429, 'the rate limit passes'],
  ])('a %i keeps the batch queued — %s', async (status) => {
    const store = new FakeStore()
    const outbox = makeOutbox(store)
    client.post.mockRejectedValueOnce(new APIRequestError(status, null))

    outbox.enqueue('master', null, makeMutation({ mutation_id: 'u1', table: 'items' }))
    await expect(outbox.drain('master', null)).rejects.toBeDefined()

    expect(outbox.pendingCount('master', null)).toBe(1)
    expect(store.parked).toEqual([])
  })

  it('a 5xx keeps the batch queued — the server is not refusing it, it is failing', async () => {
    const store = new FakeStore()
    const outbox = makeOutbox(store)
    client.post.mockRejectedValueOnce(new APIRequestError(500, null))

    outbox.enqueue('master', null, makeMutation({ mutation_id: 'u1', table: 'items' }))
    await expect(outbox.drain('master', null)).rejects.toBeDefined()

    expect(outbox.pendingCount('master', null)).toBe(1)
    expect(store.parked).toEqual([])
  })

  // ADR-059: something in front of the instance (a proxy whose backend is
  // stopped, a WAF, a captive portal) answers a 4xx of its own.
  it.each([
    [403, null],
    [404, null],
    [404, {} as APIErrorBody],
  ])(
    'a %i without a JIT-Pack error body keeps the batch queued and fails the drain (body %j)',
    async (status, body) => {
      const store = new FakeStore()
      const outbox = makeOutbox(store)
      client.post.mockRejectedValueOnce(new APIRequestError(status, body))

      outbox.enqueue('trip', 'trip-1', makeMutation({ mutation_id: 'u1' }))
      await expect(outbox.drain('trip', 'trip-1')).rejects.toThrow(APIRequestError)
      await outbox.whenPersisted()

      expect(store.parked).toEqual([])
      expect(outbox.pendingCount('trip', 'trip-1')).toBe(1)
      await outbox.drain('trip', 'trip-1')
      expect(client.post).toHaveBeenCalledTimes(2)
      expect(outbox.pendingCount('trip', 'trip-1')).toBe(0)
    },
  )

  it('boots without a durable queue when the device has no usable storage', async () => {
    const store = new FakeStore()
    // A browser with IndexedDB switched off (some private-browsing modes)
    // fails at the *read*, on the boot path — which must degrade to "no
    // durability" rather than take `connect()`, and with it the app, down.
    store.loadPending = () => Promise.reject(new Error('indexedDB is not defined'))
    const durability: boolean[] = []
    const outbox = makeOutbox(store, { onDurabilityChanged: (d) => durability.push(d) })

    await expect(outbox.restore()).resolves.toEqual([])

    expect(durability).toEqual([false])
    expect(outbox.isDurable()).toBe(false)
    // Still a working outbox: it queues and pushes as it always did.
    outbox.enqueue('trip', 'trip-1', makeMutation({ mutation_id: 'u1' }))
    await outbox.drain('trip', 'trip-1')
    expect(client.post).toHaveBeenCalledTimes(1)
  })

  it('still queues and pushes when the device has no room to store the mutation', async () => {
    const store = new FakeStore()
    const durability: boolean[] = []
    const outbox = makeOutbox(store, { onDurabilityChanged: (d) => durability.push(d) })
    store.failAppendWith = new DOMException('quota exceeded', 'QuotaExceededError')

    outbox.enqueue('trip', 'trip-1', makeMutation({ mutation_id: 'u1' }))
    await outbox.whenPersisted()

    // Losing durability must never lose the mutation: it is still queued,
    // still pushed, and the loss is announced so G-2 stops promising it.
    expect(outbox.pendingCount('trip', 'trip-1')).toBe(1)
    expect(durability).toEqual([false])
    expect(outbox.isDurable()).toBe(false)

    await outbox.drain('trip', 'trip-1')
    expect(client.post).toHaveBeenCalledTimes(1)

    // And it recovers: a write that lands again restores the promise.
    outbox.enqueue('trip', 'trip-1', makeMutation({ mutation_id: 'u2' }))
    await outbox.whenPersisted()
    expect(durability).toEqual([false, true])
    expect(outbox.isDurable()).toBe(true)
  })

  it('does not call the queue saved while a change the device refused still waits, whatever is stored after it (G-2)', async () => {
    const store = new FakeStore()
    const durability: boolean[] = []
    const outbox = makeOutbox(store, { onDurabilityChanged: (d) => durability.push(d) })
    store.failAppendWith = new DOMException('quota exceeded', 'QuotaExceededError')

    outbox.enqueue('trip', 'trip-1', makeMutation({ mutation_id: 'u1' }))
    outbox.enqueue('master', null, makeMutation({ mutation_id: 'u2', table: 'items' }))
    await outbox.whenPersisted()

    expect(store.pending.map((p) => p.mutation.mutation_id)).toEqual(['u2'])
    expect(outbox.isDurable()).toBe(false)

    await outbox.drain('master', null)
    await outbox.whenPersisted()
    expect(store.pending).toEqual([])
    expect(outbox.isDurable()).toBe(false)

    await outbox.drain('trip', 'trip-1')
    await outbox.whenPersisted()
    expect(outbox.isDurable()).toBe(true)
    expect(durability).toEqual([false, true])
  })

  it('stamps a change made after a reload later than the queued ones, though the clock was set back (Sync-API §3)', async () => {
    const store = new FakeStore()
    const queued = new HLCGenerator(() => 2_000_000, 'abcd1234').next()
    await store.append('trip:trip-1', makeMutation({ mutation_id: 'u1', hlc: queued }))
    hlc = new HLCGenerator(() => 1_000_000, 'abcd1234')

    await makeOutbox(store).restore()

    expect(hlc.next() > queued).toBe(true)
  })

  it('sends what was queued during a push in queue order (Sync-API §5)', async () => {
    const outbox = makeOutbox(new FakeStore())
    const ids = Array.from({ length: 202 }, (_, i) => `u${i}`)
    const enqueue = (id: string) =>
      outbox.enqueue('trip', 'trip-1', makeMutation({ mutation_id: id, id }))
    let answer = () => {}
    client.post.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = () => resolve({ results: [], pull_hint: { next_cursor: 0 } })
      }),
    )

    enqueue(ids[0]!)
    const first = outbox.drain('trip', 'trip-1')
    ids.slice(1).forEach(enqueue)
    const second = outbox.drain('trip', 'trip-1')
    answer()
    await Promise.all([first, second])

    const sent = client.post.mock.calls.flatMap(([, body]) =>
      (body as { mutations: Mutation[] }).mutations.map((m) => m.mutation_id),
    )
    expect(sent).toEqual(ids)
  })
  /**
   * `pull_hint.next_cursor` is the highest `change_log.seq` *this push* just
   * wrote (server.go: `if res.Seq > out.PullHint.NextCursor`). Taking it as
   * the pull cursor asks the server for `seq > my-own-latest-write`, which
   * silently skips every row between what this device had applied and what it
   * just wrote — another device's whole session — and the cursor moves past
   * them for good, so they are never offered again (Sync-API §4: the cursor
   * is an exclusive lower bound). The hint says *a pull is worth making*, not
   * *where to start*.
   */
  it('pulls from the cursor it has applied, not from the seq its own push landed at', async () => {
    const outbox = new SyncOutbox(client, hlc, onChanges, {
      now: fixedClock,
    })

    // This device is caught up to seq 100.
    client.get.mockResolvedValueOnce({
      changes: [],
      next_cursor: 100,
      has_more: false,
    } satisfies PullResponse)
    await outbox.drain('trip', 'trip-1')

    // Meanwhile another device wrote seq 101-110; this one now pushes, and
    // its own row lands at 111.
    client.post.mockResolvedValueOnce({
      results: [{ mutation_id: 'u1', outcome: 'applied' }],
      pull_hint: { next_cursor: 111 },
    } satisfies PushResponse)
    client.get.mockResolvedValueOnce({
      changes: [{ seq: 105, table: 'trip_items', id: 'i9', deleted: false, row: { name: 'X' } }],
      next_cursor: 111,
      has_more: false,
    } satisfies PullResponse)

    outbox.enqueue('trip', 'trip-1', makeMutation({ mutation_id: 'u1' }))
    await outbox.drain('trip', 'trip-1')

    expect(client.get).toHaveBeenLastCalledWith('/api/v1/trips/trip-1/sync', {
      cursor: '100',
      limit: '500',
      device: 'abcd1234',
    })
  })

  /**
   * The same line the other way round: a push whose mutations all replayed
   * changes nothing, so the server hints 0. Adopting that hint rewinds the
   * cursor to the beginning and re-pulls the entire partition on every drain.
   */
  it('does not rewind its cursor when a push changed nothing', async () => {
    const outbox = new SyncOutbox(client, hlc, onChanges, {
      now: fixedClock,
    })

    client.get.mockResolvedValueOnce({
      changes: [],
      next_cursor: 100,
      has_more: false,
    } satisfies PullResponse)
    await outbox.drain('trip', 'trip-1')

    client.post.mockResolvedValueOnce({
      results: [{ mutation_id: 'u1', outcome: 'duplicate' }],
      pull_hint: { next_cursor: 0 },
    } satisfies PushResponse)

    outbox.enqueue('trip', 'trip-1', makeMutation({ mutation_id: 'u1' }))
    await outbox.drain('trip', 'trip-1')

    expect(client.get).toHaveBeenLastCalledWith('/api/v1/trips/trip-1/sync', {
      cursor: '100',
      limit: '500',
      device: 'abcd1234',
    })
  })
  describe('one drain at a time per partition', () => {
    /**
     * A promise the test resolves by hand, so "while a drain is running" is a
     * state the test puts the outbox in rather than a moment it hopes to hit.
     */
    function deferred<T>() {
      let settle!: (value: T) => void
      const promise = new Promise<T>((resolve) => {
        settle = resolve
      })
      return { promise, settle }
    }

    const emptyPage: PullResponse = { changes: [], next_cursor: 0, has_more: false }

    it('does not push the same mutation twice when a second drain arrives mid-flight', async () => {
      // Every unawaited `drainMaster()` — the WebSocket `master.changed`
      // handler is one — can land on top of a drain already running.
      const held = deferred<PullResponse>()
      client.get.mockReturnValueOnce(held.promise).mockResolvedValue(emptyPage)
      const outbox = new SyncOutbox(client, hlc, onChanges, {
        now: fixedClock,
      })
      outbox.enqueue('master', null, makeMutation({ table: 'items' }))

      const first = outbox.drain('master', null)
      const second = outbox.drain('master', null)
      expect(client.post).toHaveBeenCalledTimes(1)

      held.settle(emptyPage)
      await Promise.all([first, second])

      // The queue was emptied by the first drain, so the follow-up has
      // nothing left to send — one push, not two of the same chunk.
      expect(client.post).toHaveBeenCalledTimes(1)
    })

    it('does not pull the same page twice when a second drain arrives mid-flight', async () => {
      const held = deferred<PullResponse>()
      client.get.mockReturnValueOnce(held.promise).mockResolvedValue({
        changes: [],
        next_cursor: 500,
        has_more: false,
      } satisfies PullResponse)
      const outbox = new SyncOutbox(client, hlc, onChanges, {
        now: fixedClock,
      })

      const first = outbox.drain('master', null)
      const second = outbox.drain('master', null)
      // The second drain has not asked for anything while the first is open.
      expect(client.get).toHaveBeenCalledTimes(1)

      held.settle({
        changes: [{ seq: 500, table: 'items', id: 'i500', deleted: false, row: {} }],
        next_cursor: 500,
        has_more: false,
      })
      await Promise.all([first, second])

      // Two calls, not three: the first drain's page, then the follow-up's
      // own pull from the cursor that page left behind.
      expect(client.get).toHaveBeenCalledTimes(2)
      expect(client.get).toHaveBeenLastCalledWith('/api/v1/master/sync', {
        cursor: '500',
        limit: '500',
        device: 'abcd1234',
      })
    })

    /*
     * Why the second caller waits for a *further* drain instead of simply
     * being handed the running one: a drain works through the snapshot of
     * the queue it took when it started, so a mutation enqueued after that
     * moment is not in it. Handing the running promise back would report
     * that mutation as sent while it had never left the device.
     */
    it('still sends a mutation that was enqueued while a drain was running', async () => {
      const held = deferred<PullResponse>()
      client.get.mockReturnValueOnce(held.promise).mockResolvedValue(emptyPage)
      const outbox = new SyncOutbox(client, hlc, onChanges, {
        now: fixedClock,
      })

      const first = outbox.drain('master', null)
      const late = makeMutation({ table: 'items', id: 'late' })
      outbox.enqueue('master', null, late)
      const second = outbox.drain('master', null)

      held.settle(emptyPage)
      await Promise.all([first, second])

      expect(client.post).toHaveBeenCalledTimes(1)
      expect(client.post).toHaveBeenCalledWith(
        '/api/v1/master/sync',
        expect.objectContaining({ mutations: [late] }),
        expect.any(Function),
      )
      expect(outbox.pendingCount('master', null)).toBe(0)
    })

    it('coalesces every caller that arrives during one drain into a single follow-up', async () => {
      const held = deferred<PullResponse>()
      client.get.mockReturnValueOnce(held.promise).mockResolvedValue(emptyPage)
      const outbox = new SyncOutbox(client, hlc, onChanges, {
        now: fixedClock,
      })

      const drains = [
        outbox.drain('master', null),
        outbox.drain('master', null),
        outbox.drain('master', null),
        outbox.drain('master', null),
      ]

      held.settle(emptyPage)
      await Promise.all(drains)

      expect(client.get).toHaveBeenCalledTimes(2)
    })

    it('lets a different partition drain beside a running one', async () => {
      // The guard is per partition: a trip must not wait behind the master
      // feed, which on a real instance is the long one.
      const held = deferred<PullResponse>()
      client.get.mockReturnValueOnce(held.promise).mockResolvedValue(emptyPage)
      const outbox = new SyncOutbox(client, hlc, onChanges, {
        now: fixedClock,
      })

      const master = outbox.drain('master', null)
      await outbox.drain('trip', 'trip-1')

      expect(client.get).toHaveBeenCalledTimes(2)
      held.settle(emptyPage)
      await master
    })

    it('lets the next drain run after one has failed', async () => {
      // A guard that is not released by a rejection would take the partition
      // out of sync for the rest of the session — the failure mode of the
      // fix would be worse than the double work it prevents.
      client.get.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(emptyPage)
      const outbox = new SyncOutbox(client, hlc, onChanges, {
        now: fixedClock,
      })

      await expect(outbox.drain('master', null)).rejects.toThrow(/offline/)
      await outbox.drain('master', null)

      expect(client.get).toHaveBeenCalledTimes(2)
    })

    it("reports the follow-up drain's own failure to the caller that waited for it", async () => {
      const held = deferred<PullResponse>()
      client.get.mockReturnValueOnce(held.promise).mockRejectedValue(new Error('offline'))
      const outbox = new SyncOutbox(client, hlc, onChanges, {
        now: fixedClock,
      })

      const first = outbox.drain('master', null)
      const second = outbox.drain('master', null)

      held.settle(emptyPage)
      await first
      await expect(second).rejects.toThrow(/offline/)
    })
  })

  describe('a partition that does not fit in one page (Sync-API §4)', () => {
    /** A server holding `total` changes, answering `limit` of them per request. */
    function pagedServer(total: number, limit = 500) {
      const asked: number[] = []
      const get = vi.fn((_path: string, params: Record<string, string>) => {
        const cursor = Number(params['cursor'])
        asked.push(cursor)
        const changes: PullChange[] = []
        for (let seq = cursor + 1; seq <= Math.min(cursor + limit, total); seq++) {
          changes.push({ seq, table: 'items', id: `i${seq}`, deleted: false, row: {} })
        }
        const next = cursor + changes.length
        return Promise.resolve({
          changes,
          next_cursor: next,
          has_more: next < total,
        } satisfies PullResponse)
      })
      return { get, asked }
    }

    it('keeps asking until the server says there is no more', async () => {
      const server = pagedServer(717)
      client.get.mockImplementation(server.get)
      const outbox = new SyncOutbox(client, hlc, onChanges, {
        now: fixedClock,
      })

      await outbox.drain('master', null)

      expect(server.asked).toEqual([0, 500])
      const delivered: PullChange[] = (onChanges as ReturnType<typeof vi.fn>).mock.calls.flatMap(
        (c) => c[0] as PullChange[],
      )
      expect(delivered).toHaveLength(717)
      // The last row of the feed is the point: it is the one the trips sat in.
      expect(delivered[delivered.length - 1]).toMatchObject({ seq: 717 })
      expect(outbox.getCursor('master', null)).toBe(717)
    })

    /*
     * Sync-API §3: a pull snapshot is the only place a device meets the clock
     * of a write it did not make, and advancing to it is what keeps a device
     * whose wall clock lags from minting HLCs older than writes it has already
     * seen. The rule was asserted only on the command line's copy
     * — while the drain every browser actually runs had no case at all, which
     * is how the step managed to be dead code for a year (the server was not
     * sending the field) without a single red test.
     */
    it('advances the clock to the clocks the pulled rows carry', async () => {
      const seen = '0000000005000-0001-deadbeef'
      client.get.mockResolvedValue({
        changes: [{ seq: 1, table: 'items', id: 'i1', deleted: false, row: { updated_hlc: seen } }],
        next_cursor: 1,
        has_more: false,
      } satisfies PullResponse)
      const outbox = new SyncOutbox(client, hlc, onChanges, {
        now: fixedClock,
      })

      await outbox.drain('master', null)

      expect(hlc.observe).toHaveBeenCalledWith(seen)
    })

    it('keeps the rest of a page whose one clock cannot be parsed', async () => {
      const good = '0000000005000-0001-deadbeef'
      client.get.mockResolvedValue({
        changes: [
          { seq: 1, table: 'items', id: 'i1', deleted: false, row: { updated_hlc: 'not-a-clock' } },
          { seq: 2, table: 'items', id: 'i2', deleted: false, row: { updated_hlc: good } },
        ],
        next_cursor: 2,
        has_more: false,
      } satisfies PullResponse)
      const outbox = new SyncOutbox(client, hlc, onChanges, {
        now: fixedClock,
      })

      await outbox.drain('master', null)

      // The unusable value costs its own row and nothing else: the second row
      // is still observed, and the page still reached the stores.
      expect(hlc.observe).toHaveBeenCalledWith(good)
      expect(onChanges).toHaveBeenCalled()
    })

    it('stops rather than spinning when the server does not advance the cursor', async () => {
      // A server that claims more and hands back nothing would otherwise be an
      // infinite loop on the boot path — a hung tab, not a failed request.
      client.get.mockResolvedValue({
        changes: [],
        next_cursor: 0,
        has_more: true,
      } satisfies PullResponse)
      const outbox = new SyncOutbox(client, hlc, onChanges, {
        now: fixedClock,
      })

      await outbox.drain('master', null)

      expect(client.get).toHaveBeenCalledTimes(1)
    })

    /*
     * The cursor is deliberately *not* kept on the device, and this is the
     * case that says why: outside Local Mode the pulled rows are not kept
     * either — they live in the Pinia stores and go with the tab. A device
     * that remembered how far it had read and not what it had read would ask
     * for the changes after that point, receive none, and render an empty
     * app. Measured while building this fix: persisting the cursor turned
     * "the first 500 rows" into "no rows at all".
     */
    it('reads the feed from the start again in a new session, because the rows do not persist', async () => {
      const server = pagedServer(717)
      client.get.mockImplementation(server.get)

      const first = new SyncOutbox(client, hlc, onChanges, {
        now: fixedClock,
      })
      await first.drain('master', null)
      expect(server.asked).toEqual([0, 500])

      server.asked.length = 0
      const second = new SyncOutbox(client, hlc, onChanges, {
        now: fixedClock,
      })
      await second.drain('master', null)

      expect(server.asked).toEqual([0, 500])
    })

    it('keeps a partly-pulled feed rather than losing the pages already taken', async () => {
      // A phone that loses the network mid-feed: the pages that arrived are
      // applied, and the next drain in the same session continues from the
      // last one instead of asking for the whole thing again.
      const TOTAL = 3
      let calls = 0
      const asked: number[] = []
      client.get.mockImplementation((_path: string, params: Record<string, string>) => {
        calls++
        const cursor = Number(params['cursor'])
        asked.push(cursor)
        if (calls === 2) return Promise.reject(new Error('offline'))
        const seq = cursor + 1
        return Promise.resolve({
          changes:
            seq <= TOTAL ? [{ seq, table: 'items', id: `i${seq}`, deleted: false, row: {} }] : [],
          next_cursor: Math.min(seq, TOTAL),
          has_more: seq < TOTAL,
        } satisfies PullResponse)
      })
      const outbox = new SyncOutbox(client, hlc, onChanges, {
        now: fixedClock,
      })

      await expect(outbox.drain('master', null)).rejects.toThrow(/offline/)
      expect(outbox.getCursor('master', null)).toBe(1)

      await outbox.drain('master', null)

      // It resumed at 1 rather than starting over at 0.
      expect(asked).toEqual([0, 1, 1, 2])
      expect(outbox.getCursor('master', null)).toBe(TOTAL)
    })

    it('pages a trip partition by the same rule', async () => {
      const server = pagedServer(1200)
      client.get.mockImplementation(server.get)
      const outbox = new SyncOutbox(client, hlc, onChanges, {
        now: fixedClock,
      })

      await outbox.drain('trip', 'trip-1')

      expect(server.asked).toEqual([0, 500, 1000])
      expect(outbox.getCursor('trip', 'trip-1')).toBe(1200)
    })
  })
})

/**
 * A partition bigger than one page (Sync-API §4).
 *
 * A pull that asks once, ignores `has_more`, and keeps its cursor in a plain
 * `Map` that a reload throws away serves an instance of 717 master rows the
 * same first 500 for ever, and never delivers the trips (which sit behind
 * them in `change_log`) at all — with the sync indicator green throughout.
 */

// ADR-110: a 410 cursor_expired replays the feed from 0 and drops the rows it no longer carries.
describe('SyncOutbox with an expired cursor (ADR-110)', () => {
  let client: FakeApiClient
  let onChanges: ReturnType<typeof vi.fn<(changes: PullChange[]) => void>>
  let outbox: SyncOutbox

  const expired = () => new APIRequestError(410, { code: 'cursor_expired', message: 'pull from 0' })
  const page = (changes: PullChange[], next: number): PullResponse => ({
    changes,
    next_cursor: next,
    has_more: false,
  })
  const delivered = () => onChanges.mock.calls.flatMap((c) => c[0])

  beforeEach(() => {
    client = fakeApiClient()
    onChanges = vi.fn<(changes: PullChange[]) => void>()
    outbox = new SyncOutbox(client, mockHLC(), onChanges, {
      now: fixedClock,
    })
  })

  it('pulls the feed again from 0 and drops the rows it no longer holds', async () => {
    client.get.mockResolvedValueOnce(
      page(
        [
          { seq: 1, table: 'trip_items', id: 'kept', deleted: false, row: {} },
          { seq: 2, table: 'trip_items', id: 'gone', deleted: false, row: {} },
        ],
        2,
      ),
    )
    await outbox.drain('trip', 'trip-1')
    onChanges.mockClear()

    client.get
      .mockRejectedValueOnce(expired())
      .mockResolvedValueOnce(
        page([{ seq: 9, table: 'trip_items', id: 'kept', deleted: false, row: {} }], 9),
      )
    await outbox.drain('trip', 'trip-1')

    expect(client.get.mock.calls.map((c) => c[1].cursor)).toEqual(['0', '2', '0'])
    expect(delivered()).toContainEqual(expect.objectContaining({ id: 'kept', deleted: false }))
    expect(delivered()).toContainEqual(
      expect.objectContaining({ table: 'trip_items', id: 'gone', deleted: true }),
    )
    expect(delivered()).not.toContainEqual(expect.objectContaining({ id: 'kept', deleted: true }))
    expect(outbox.getCursor('trip', 'trip-1')).toBe(9)
  })

  it('leaves the rows of another partition alone', async () => {
    client.get.mockResolvedValueOnce(
      page([{ seq: 1, table: 'items', id: 'master-row', deleted: false, row: {} }], 1),
    )
    await outbox.drain('master', null)
    client.get.mockResolvedValueOnce(
      page([{ seq: 1, table: 'trip_items', id: 'trip-row', deleted: false, row: {} }], 1),
    )
    await outbox.drain('trip', 'trip-1')
    onChanges.mockClear()

    client.get.mockRejectedValueOnce(expired()).mockResolvedValueOnce(page([], 1))
    await outbox.drain('trip', 'trip-1')

    expect(delivered()).toEqual([
      expect.objectContaining({ table: 'trip_items', id: 'trip-row', deleted: true }),
    ])
  })

  it('does not bring back a row a later page deleted', async () => {
    client.get.mockResolvedValueOnce(
      page([{ seq: 1, table: 'trip_items', id: 'brief', deleted: false, row: {} }], 1),
    )
    await outbox.drain('trip', 'trip-1')
    client.get.mockResolvedValueOnce(
      page([{ seq: 2, table: 'trip_items', id: 'brief', deleted: true, row: null }], 2),
    )
    await outbox.drain('trip', 'trip-1')
    onChanges.mockClear()

    client.get.mockRejectedValueOnce(expired()).mockResolvedValueOnce(page([], 2))
    await outbox.drain('trip', 'trip-1')

    expect(delivered()).toEqual([])
  })

  it('finishes a replay a network error interrupted on the next drain', async () => {
    client.get.mockResolvedValueOnce(
      page([{ seq: 1, table: 'trip_items', id: 'gone', deleted: false, row: {} }], 1),
    )
    await outbox.drain('trip', 'trip-1')
    onChanges.mockClear()

    client.get
      .mockRejectedValueOnce(expired())
      .mockResolvedValueOnce({
        ...page([{ seq: 4, table: 'trip_items', id: 'kept', deleted: false, row: {} }], 4),
        has_more: true,
      })
      .mockRejectedValueOnce(new TypeError('network down'))
    await expect(outbox.drain('trip', 'trip-1')).rejects.toBeInstanceOf(TypeError)
    expect(delivered()).not.toContainEqual(expect.objectContaining({ id: 'gone', deleted: true }))

    client.get.mockResolvedValueOnce(page([], 4))
    await outbox.drain('trip', 'trip-1')

    expect(delivered()).toContainEqual(expect.objectContaining({ id: 'gone', deleted: true }))
    expect(delivered()).not.toContainEqual(expect.objectContaining({ id: 'kept', deleted: true }))
  })

  it('still fails on any other refusal', async () => {
    client.get.mockRejectedValueOnce(new APIRequestError(500, null))

    await expect(outbox.drain('trip', 'trip-1')).rejects.toBeInstanceOf(APIRequestError)
    expect(client.get).toHaveBeenCalledTimes(1)
  })
})

// ADR-112: the row cache hands a partition's cursor and held rows back on start, and keeps them in step per page.
describe('SyncOutbox partition state for the row cache (ADR-112)', () => {
  let client: FakeApiClient
  let onChanges: ReturnType<typeof vi.fn<(changes: PullChange[]) => void>>
  let onPulled: ReturnType<typeof vi.fn<NonNullable<SyncOutboxOptions['onPulled']>>>
  let outbox: SyncOutbox

  const row = (seq: number, id: string, deleted = false): PullChange => ({
    seq,
    table: 'trip_items',
    id,
    deleted,
    row: deleted ? null : {},
  })
  const page = (changes: PullChange[], next: number, more = false): PullResponse => ({
    changes,
    next_cursor: next,
    has_more: more,
  })

  beforeEach(() => {
    client = fakeApiClient()
    onChanges = vi.fn<(changes: PullChange[]) => void>()
    onPulled = vi.fn<NonNullable<SyncOutboxOptions['onPulled']>>()
    outbox = new SyncOutbox(client, mockHLC(), onChanges, {
      now: fixedClock,
      onPulled,
    })
  })

  it('pulls a seeded partition from its cached cursor, not from 0', async () => {
    outbox.seed({ type: 'trip', id: 'trip-1' }, { cursor: 7, held: ['trip_items/a'] })
    client.get.mockResolvedValueOnce(page([], 7))
    await outbox.drain('trip', 'trip-1')

    expect(client.get.mock.calls.map((c) => c[1].cursor)).toEqual(['7'])
    expect(outbox.getCursor('trip', 'trip-1')).toBe(7)
  })

  it('drops a seeded row a replay from 0 no longer carries (ADR-110)', async () => {
    outbox.seed(
      { type: 'trip', id: 'trip-1' },
      { cursor: 7, held: ['trip_items/kept', 'trip_items/gone'] },
    )
    client.get
      .mockRejectedValueOnce(
        new APIRequestError(410, { code: 'cursor_expired', message: 'pull from 0' }),
      )
      .mockResolvedValueOnce(page([row(9, 'kept')], 9))
    await outbox.drain('trip', 'trip-1')

    expect(onChanges.mock.calls.flatMap((c) => c[0])).toContainEqual(
      expect.objectContaining({ id: 'gone', deleted: true }),
    )
  })

  it('reports the cursor and held rows after every page, so a feed interrupted halfway keeps its place', async () => {
    client.get
      .mockResolvedValueOnce(page([row(1, 'a'), row(2, 'b')], 2, true))
      .mockResolvedValueOnce(page([row(3, 'a', true)], 3))
    await outbox.drain('master', null)

    expect(onPulled.mock.calls).toEqual([
      [
        { type: 'master', id: null },
        { cursor: 2, held: ['trip_items/a', 'trip_items/b'] },
      ],
      [
        { type: 'master', id: null },
        { cursor: 3, held: ['trip_items/b'] },
      ],
    ])
  })

  it('reports the held rows again once a replay dropped what it no longer carries', async () => {
    outbox.seed(
      { type: 'trip', id: 'trip-1' },
      { cursor: 7, held: ['trip_items/kept', 'trip_items/gone'] },
    )
    client.get
      .mockRejectedValueOnce(
        new APIRequestError(410, { code: 'cursor_expired', message: 'pull from 0' }),
      )
      .mockResolvedValueOnce(page([row(9, 'kept')], 9))
    await outbox.drain('trip', 'trip-1')

    expect(onPulled.mock.calls.at(-1)).toEqual([
      { type: 'trip', id: 'trip-1' },
      { cursor: 9, held: ['trip_items/kept'] },
    ])
  })
})

// ADR-110/112: a replay is one unit. Nothing of it is kept until it ends, and a 410 inside it starts it again.
describe('SyncOutbox with an interrupted replay (ADR-110, ADR-112)', () => {
  /** The first cursor the feed still serves; a lower one above 0 answers 410. */
  const HORIZON = 8

  const expired = () => new APIRequestError(410, { code: 'cursor_expired', message: 'pull from 0' })
  const page = (ids: string[], next: number, more = false): PullResponse => ({
    changes: ids.map((id, i) => ({
      seq: next - ids.length + 1 + i,
      table: 'trip_items',
      id,
      deleted: false,
      row: {},
    })),
    next_cursor: next,
    has_more: more,
  })
  const seeded = { cursor: 7, held: ['trip_items/kept', 'trip_items/gone'] }
  const trip = { type: 'trip', id: 'trip-1' } as const

  let client: FakeApiClient
  let onChanges: ReturnType<typeof vi.fn<(changes: PullChange[]) => void>>
  let onPulled: ReturnType<typeof vi.fn<NonNullable<SyncOutboxOptions['onPulled']>>>

  const makeOutbox = () =>
    new SyncOutbox(client, mockHLC(), onChanges, { now: fixedClock, onPulled })
  const delivered = () => onChanges.mock.calls.flatMap((c) => c[0])
  const dropped = () =>
    delivered()
      .filter((c) => c.deleted)
      .map((c) => c.id)
  const asked = () => client.get.mock.calls.map((c) => Number(c[1].cursor))

  /** Answers by cursor, as the server does: `pages` is keyed by the cursor asked from. */
  const feed = (pages: Record<number, PullResponse>) => async (_path: string, query?: unknown) => {
    const cursor = Number((query as { cursor: string }).cursor)
    const found = pages[cursor]
    if (found) return found
    if (cursor > 0 && cursor < HORIZON) throw expired()
    throw new Error(`no page at ${cursor}`)
  }

  beforeEach(() => {
    client = fakeApiClient()
    onChanges = vi.fn<(changes: PullChange[]) => void>()
    onPulled = vi.fn<NonNullable<SyncOutboxOptions['onPulled']>>()
  })

  it('a replay cut off after page 1 is replayed by a new outbox seeded with the last persisted state, and the row the feed no longer carries is dropped', async () => {
    const pages = { 0: page(['kept'], 9, true), 9: page(['later'], 10) }
    const first = makeOutbox()
    first.seed(trip, seeded)
    client.get.mockImplementation(feed({ 0: pages[0] }))
    await expect(first.drain('trip', 'trip-1')).rejects.toThrow('no page at 9')
    const persisted = onPulled.mock.calls.at(-1)?.[1] ?? seeded

    client.get.mockImplementation(feed(pages))
    const next = makeOutbox()
    next.seed(trip, persisted)
    await next.drain('trip', 'trip-1')

    expect(dropped()).toEqual(['gone'])
    expect(onPulled.mock.calls.at(-1)?.[1]).toEqual({
      cursor: 10,
      held: ['trip_items/kept', 'trip_items/later'],
    })
  })

  it('pages through a master-feed replay, dropping and persisting only after the last page', async () => {
    const outbox = makeOutbox()
    outbox.seed(
      { type: 'master', id: null },
      { cursor: 7, held: ['trip_items/a', 'trip_items/b', 'trip_items/c', 'trip_items/gone'] },
    )
    client.get.mockImplementation(
      feed({
        0: page(['a'], 9, true),
        9: page(['b'], 10, true),
        10: page(['c'], 11),
      }),
    )

    await outbox.drain('master', null)

    expect(asked()).toEqual([7, 0, 9, 10])
    expect(dropped()).toEqual(['gone'])
    expect(onPulled.mock.calls).toEqual([
      [
        { type: 'master', id: null },
        { cursor: 11, held: ['trip_items/a', 'trip_items/b', 'trip_items/c'] },
      ],
    ])
  })

  it('starts a replay again when its own cursor is refused, without a restart of the app', async () => {
    const outbox = makeOutbox()
    outbox.seed(trip, seeded)
    // A server that refuses page 2 of a replay: the device keeps a replay it cannot finish.
    client.get
      .mockRejectedValueOnce(expired())
      .mockResolvedValueOnce(page(['kept'], 4, true))
      .mockRejectedValueOnce(expired())
    await expect(outbox.drain('trip', 'trip-1')).rejects.toBeInstanceOf(APIRequestError)
    client.get.mockClear()

    client.get.mockImplementation(feed({ 0: page(['kept'], 9) }))
    await outbox.drain('trip', 'trip-1')

    expect(asked()).toEqual([4, 0])
    expect(dropped()).toEqual(['gone'])
  })

  it('starts at most one replay per drain against a server that keeps answering 410', async () => {
    const outbox = makeOutbox()
    outbox.seed(trip, seeded)
    client.get.mockImplementation(async (_path, query) => {
      if ((query as { cursor: string }).cursor === '0') return page(['kept'], 4, true)
      throw expired()
    })

    await expect(outbox.drain('trip', 'trip-1')).rejects.toBeInstanceOf(APIRequestError)
    expect(asked()).toEqual([7, 0, 4])
    client.get.mockClear()

    await expect(outbox.drain('trip', 'trip-1')).rejects.toBeInstanceOf(APIRequestError)
    expect(asked()).toEqual([4, 0, 4])
    expect(dropped()).toEqual([])
    expect(onPulled).not.toHaveBeenCalled()
  })
})
