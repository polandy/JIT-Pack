/**
 * A refused row never costs the rows that only point at it (Sync-API §5.1, ADR-031, FR-13.1).
 *
 * The server here is a small stand-in that keeps the three rules the defect needs: a foreign
 * key refuses the row that names a missing parent, a refusal is remembered under its mutation
 * id, and it leaves a tombstone a re-sent insert has to outrank.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Mutation, MutationResult, PullChange } from '@/api/types'
import { TABLE } from '@/api/tables'
import { fakeApiClient, MemoryOutboxStore, type FakeApiClient } from '@/__tests__/fakes'
import { fixedClock } from '@/__tests__/fixedClock'
import { HLCGenerator } from '@/sync/hlc'
import { MAX_PUSH_BATCH } from '@/sync/partition'
import type { RejectionReport } from '@/sync/pushReports'
import { REJECTION_REASON } from '@/sync/rejectionReasons'
import { SyncOutbox } from '../outbox'

const SERIES = 'series-1'
const TRIP = 'trip-1'

class FakeServer {
  readonly rows = new Map<string, Record<string, unknown>>()
  readonly takenNames = new Set<string>()
  /** Rows refused whatever they name. */
  readonly refusedIds = new Set<string>()
  pushes = 0
  private readonly memo = new Set<string>()
  private readonly clocks = new Map<string, string>()
  private readonly tombstones = new Map<string, string>()
  private readonly feeds = new Map<string, PullChange[]>()

  private feed(path: string): PullChange[] {
    const key = path.includes('/master') ? 'master' : 'trip'
    if (!this.feeds.has(key)) this.feeds.set(key, [])
    return this.feeds.get(key)!
  }

  push(path: string, mutations: Mutation[]) {
    this.pushes++
    const results = mutations.map((m) => this.apply(this.feed(path), m))
    return { results, pull_hint: { next_cursor: 0 } }
  }

  private apply(feed: PullChange[], m: Mutation): MutationResult {
    if (this.memo.has(m.mutation_id)) return { mutation_id: m.mutation_id, outcome: 'duplicate' }
    this.memo.add(m.mutation_id)
    const reason = this.refusalOf(m)
    const seq = feed.length + 1
    if (reason) {
      const row = this.rows.get(m.id) ?? null
      if (!row) this.tombstones.set(m.id, m.hlc)
      feed.push({ seq, table: m.table, id: m.id, deleted: !row, row })
      return { mutation_id: m.mutation_id, outcome: 'rejected', error: reason }
    }
    // Last writer wins per row is enough here: a stale clock loses.
    if (m.hlc >= (this.clocks.get(m.id) ?? '')) {
      this.rows.set(m.id, { ...this.rows.get(m.id), ...m.fields, id: m.id, updated_hlc: m.hlc })
      this.clocks.set(m.id, m.hlc)
    }
    feed.push({ seq, table: m.table, id: m.id, deleted: false, row: this.rows.get(m.id)! })
    return { mutation_id: m.mutation_id, outcome: 'applied' }
  }

  private refusalOf(m: Mutation): string | null {
    if (m.table === TABLE.tripMembers && !this.rows.has(String(m.fields?.trip_id))) {
      return REJECTION_REASON.notAuthorized
    }
    if (!this.rows.has(m.id)) {
      if (m.op !== 'insert') return REJECTION_REASON.constraintViolated
      if (m.hlc <= (this.tombstones.get(m.id) ?? '')) return REJECTION_REASON.rowDeleted
      if (this.takenNames.has(String(m.fields?.name))) return REJECTION_REASON.constraintViolated
    }
    const missing = Object.entries(m.fields ?? {}).some(
      ([column, value]) =>
        column.endsWith('_id') && value !== null && !this.rows.has(String(value)),
    )
    return missing || this.refusedIds.has(m.id) ? REJECTION_REASON.constraintViolated : null
  }

  /** Lets a row be created again under the clock it was refused with. */
  forgetTombstone(id: string) {
    this.tombstones.delete(id)
  }

  pull(path: string) {
    const cursor = Number(/cursor=(\d+)/.exec(path)?.[1] ?? 0)
    const feed = this.feed(path)
    const latest = new Map(feed.slice(cursor).map((c) => [c.id, c]))
    return { changes: [...latest.values()], next_cursor: feed.length, has_more: false }
  }
}

describe('a refused parent and the rows that name it', () => {
  let client: FakeApiClient
  let server: FakeServer
  let store: MemoryOutboxStore
  let hlc: HLCGenerator
  let reports: RejectionReport[]
  let delivered: PullChange[]
  let minted: number

  function session(): SyncOutbox {
    return new SyncOutbox(client, hlc, (changes) => delivered.push(...changes), {
      store,
      now: fixedClock,
      onRejections: (report) => reports.push(report),
    })
  }

  function connect() {
    client.post.mockImplementation((path: string, body: { mutations: Mutation[] }) =>
      Promise.resolve(server.push(path, body.mutations)),
    )
    client.get.mockImplementation((path: string) => Promise.resolve(server.pull(path)))
  }

  beforeEach(() => {
    client = fakeApiClient()
    server = new FakeServer()
    store = new MemoryOutboxStore()
    hlc = new HLCGenerator(fixedClock, 'abcd1234')
    reports = []
    delivered = []
    minted = 0
    connect()
  })

  function row(
    table: string,
    id: string,
    fields: Record<string, unknown>,
    op: Mutation['op'] = 'insert',
  ): Mutation {
    return { mutation_id: `m${++minted}`, op, table, id, fields, hlc: hlc.next() }
  }
  const series = () => row(TABLE.tripSeries, SERIES, { name: 'Bergün' })
  const trip = (fields: Record<string, unknown> = {}) =>
    row(TABLE.trips, TRIP, { name: 'Bergün 2026', series_id: SERIES, ...fields })
  const parked = () => store.parked.map((p) => [p.mutation.table, p.reason])

  function queueMaster(outbox: SyncOutbox, ...mutations: Mutation[]) {
    for (const m of mutations) outbox.enqueue('master', null, m)
  }

  it('sends the trip again without the series the server refused (FR-13.1)', async () => {
    server.takenNames.add('Bergün')
    const outbox = session()
    queueMaster(outbox, series(), trip())

    await outbox.drain('master', null)
    await outbox.whenPersisted()

    expect(server.rows.get(TRIP)).toMatchObject({ name: 'Bergün 2026', series_id: null })
    expect(parked()).toEqual([[TABLE.tripSeries, REJECTION_REASON.constraintViolated]])
    expect(outbox.totalPending()).toBe(0)
    expect(store.pending).toEqual([])
  })

  it('never takes the trip off the device on the way', async () => {
    server.takenNames.add('Bergün')
    const outbox = session()
    queueMaster(outbox, series(), trip())

    await outbox.drain('master', null)

    expect(delivered.filter((c) => c.id === TRIP)).toEqual([
      expect.objectContaining({ deleted: false }),
    ])
  })

  it('says one change was refused and one was kept without it', async () => {
    server.takenNames.add('Bergün')
    const outbox = session()
    queueMaster(outbox, series(), trip())

    await outbox.drain('master', null)

    expect(reports).toEqual([expect.objectContaining({ count: 1, kept: 1 })])
  })

  it('sends what depends on the trip again too: a member, a later edit', async () => {
    server.takenNames.add('Bergün')
    const outbox = session()
    queueMaster(
      outbox,
      series(),
      trip(),
      row(TABLE.tripMembers, 'member-1', { trip_id: TRIP, role: 'editor' }),
      row(TABLE.trips, TRIP, { name: 'Bergün im Schnee' }, 'upsert'),
    )

    await outbox.drain('master', null)
    await outbox.whenPersisted()

    expect(server.rows.get(TRIP)).toMatchObject({ name: 'Bergün im Schnee', series_id: null })
    expect(server.rows.has('member-1')).toBe(true)
    expect(parked()).toHaveLength(1)
  })

  it('holds when the series and the trip go out in separate batches', async () => {
    server.takenNames.add('Bergün')
    const outbox = session()
    const filler = Array.from({ length: MAX_PUSH_BATCH - 1 }, (_, i) =>
      row(TABLE.tags, `tag-${i}`, { name: `Tag ${i}` }),
    )
    const more = Array.from({ length: MAX_PUSH_BATCH - 1 }, (_, i) =>
      row(TABLE.taskTags, `task-tag-${i}`, { name: `Task tag ${i}` }),
    )
    // Batch 1 ends with the series, batch 2 with the trip, and batch 3 is an edit of it.
    queueMaster(outbox, ...filler, series(), ...more, trip())
    queueMaster(outbox, row(TABLE.trips, TRIP, { name: 'Bergün im Schnee' }, 'upsert'))

    await outbox.drain('master', null)
    await outbox.whenPersisted()

    expect(server.rows.get(TRIP)).toMatchObject({ name: 'Bergün im Schnee', series_id: null })
    expect(parked()).toHaveLength(1)
    expect(reports).toEqual([expect.objectContaining({ count: 1, kept: 1 })])
  })

  it('holds when the series was refused in an earlier session', async () => {
    server.takenNames.add('Bergün')
    const before = session()
    queueMaster(before, series())
    await before.drain('master', null)
    await before.whenPersisted()
    store.pending.push({ partition: 'master', mutation: trip() })

    const after = session()
    await after.restore()
    await after.drain('master', null)
    await after.whenPersisted()

    expect(server.rows.get(TRIP)).toMatchObject({ series_id: null })
    expect(parked()).toHaveLength(1)
    expect(reports.at(-1)).toMatchObject({ count: 0, reason: null, kept: 1 })
  })

  it('holds when the app closed before the refusal was heard', async () => {
    server.takenNames.add('Bergün')
    client.post.mockImplementationOnce((path: string, body: { mutations: Mutation[] }) => {
      server.push(path, body.mutations)
      return Promise.reject(new Error('answer lost'))
    })
    const before = session()
    queueMaster(
      before,
      series(),
      trip(),
      row(TABLE.tripMembers, 'member-1', { trip_id: TRIP, role: 'editor' }),
    )
    await expect(before.drain('master', null)).rejects.toThrow('answer lost')
    await before.whenPersisted()

    const after = session()
    await after.restore()
    await after.drain('master', null)
    await after.whenPersisted()

    expect(server.rows.get(TRIP)).toMatchObject({ name: 'Bergün 2026', series_id: null })
    expect(server.rows.has('member-1')).toBe(true)
    expect(store.parked.map((p) => p.mutation.table)).toEqual([TABLE.tripSeries])
    expect(reports).toEqual([expect.objectContaining({ count: 0, reason: null, kept: 1 })])
    expect(store.pending).toEqual([])
    expect(delivered.filter((c) => c.id === TRIP).at(-1)).toMatchObject({ deleted: false })
  })

  it('keeps the changed trip in its place on the device while its push is out', async () => {
    server.takenNames.add('Bergün')
    const outbox = session()
    queueMaster(outbox, series(), trip(), row(TABLE.tags, 'tag-1', { name: 'Ski' }))
    client.post
      .mockImplementationOnce((path: string, body: { mutations: Mutation[] }) =>
        // The tag stays unanswered, so its place behind the trip can be read.
        Promise.resolve(server.push(path, body.mutations.slice(0, 2))),
      )
      .mockRejectedValueOnce(new Error('offline'))
    vi.spyOn(store, 'remove').mockResolvedValue()

    await expect(outbox.drain('master', null)).rejects.toThrow('offline')
    await outbox.whenPersisted()

    expect(store.pending.map((p) => p.mutation.id)).toEqual([TRIP, 'tag-1'])
    expect(store.pending[0]!.mutation.fields).toMatchObject({ series_id: null })
  })

  it('keeps a trip row whose item, and a task whose series task, the server refused', async () => {
    server.takenNames.add('Stirnlampe')
    server.refusedIds.add('series-task')
    const outbox = session()
    queueMaster(
      outbox,
      row(TABLE.items, 'item-1', { name: 'Stirnlampe' }),
      row(TABLE.destinationTasks, 'series-task', { body: 'Vignette kaufen' }),
      trip({ series_id: null }),
    )
    await outbox.drain('master', null)
    outbox.enqueue(
      'trip',
      TRIP,
      row(TABLE.tripItems, 'row-1', {
        trip_id: TRIP,
        source_item_id: 'item-1',
        name_snapshot: 'Stirnlampe (rot)',
      }),
    )
    outbox.enqueue(
      'trip',
      TRIP,
      row(TABLE.comments, 'prep-1', { trip_id: TRIP, trip_item_id: 'row-1', body: 'Batterien' }),
    )
    outbox.enqueue(
      'trip',
      TRIP,
      row(TABLE.comments, 'task-1', {
        trip_id: TRIP,
        destination_task_id: 'series-task',
        body: 'Vignette kaufen',
      }),
    )

    await outbox.drain('trip', TRIP)
    await outbox.whenPersisted()

    expect(server.rows.get('row-1')).toMatchObject({ source_item_id: null })
    expect(server.rows.get('prep-1')).toMatchObject({ trip_item_id: 'row-1' })
    expect(server.rows.get('task-1')).toMatchObject({ destination_task_id: null })
    expect(parked().map(([table]) => table)).toEqual([TABLE.items, TABLE.destinationTasks])
    expect(reports).toEqual([
      expect.objectContaining({ type: 'master', count: 2, kept: 0 }),
      expect.objectContaining({ type: 'trip', count: 0, reason: null, kept: 2 }),
    ])
  })

  it('does not cut a row loose from a parent it cannot be without', async () => {
    server.takenNames.add('Bergün')
    const outbox = session()
    queueMaster(
      outbox,
      series(),
      row(TABLE.destinationProfiles, 'profile-1', { series_id: SERIES }),
    )

    await outbox.drain('master', null)
    await outbox.whenPersisted()

    expect(parked().map(([table]) => table)).toEqual([TABLE.tripSeries, TABLE.destinationProfiles])
    expect(server.pushes).toBe(1)
  })

  it('gives up on a trip that is refused for a reason of its own', async () => {
    server.takenNames.add('Bergün')
    server.refusedIds.add(TRIP)
    const outbox = session()
    queueMaster(
      outbox,
      series(),
      trip(),
      row(TABLE.tripMembers, 'member-1', { trip_id: TRIP, role: 'editor' }),
    )

    await outbox.drain('master', null)
    await outbox.whenPersisted()

    expect(server.pushes).toBe(2)
    expect(parked().map(([table]) => table)).toEqual([
      TABLE.tripSeries,
      TABLE.trips,
      TABLE.tripMembers,
    ])
    expect(outbox.totalPending()).toBe(0)
    expect(reports).toEqual([expect.objectContaining({ count: 3, kept: 0 })])
  })

  it('says the trip is saved only once the server took it, also when the app closed in between', async () => {
    server.takenNames.add('Bergün')
    const before = session()
    queueMaster(before, series(), trip())
    client.post
      .mockImplementationOnce((path: string, body: { mutations: Mutation[] }) =>
        Promise.resolve(server.push(path, body.mutations)),
      )
      .mockRejectedValueOnce(new Error('offline'))
    await expect(before.drain('master', null)).rejects.toThrow('offline')
    await before.whenPersisted()
    expect(reports).toEqual([expect.objectContaining({ count: 1, kept: 0 })])

    const after = session()
    await after.restore()
    await after.drain('master', null)

    expect(server.rows.get(TRIP)).toMatchObject({ series_id: null })
    expect(reports.slice(1)).toEqual([expect.objectContaining({ count: 0, kept: 1 })])
  })

  it('says it too when the answer to the trip sent again was lost', async () => {
    server.takenNames.add('Bergün')
    const outbox = session()
    queueMaster(outbox, series(), trip())
    const answer = (path: string, body: { mutations: Mutation[] }) =>
      Promise.resolve(server.push(path, body.mutations))
    client.post.mockImplementationOnce(answer).mockImplementationOnce((path, body) => {
      void answer(path, body as { mutations: Mutation[] })
      return Promise.reject(new Error('answer lost'))
    })
    await expect(outbox.drain('master', null)).rejects.toThrow('answer lost')

    await outbox.drain('master', null)

    expect(reports.map(({ count, kept }) => [count, kept])).toEqual([
      [1, 0],
      [0, 1],
    ])
  })

  it('still says it when the person sends a trip again that had failed for a reason of its own', async () => {
    server.takenNames.add('Bergün')
    server.refusedIds.add(TRIP)
    const before = session()
    queueMaster(before, series(), trip())
    await before.drain('master', null)
    await before.whenPersisted()
    server.refusedIds.delete(TRIP)
    server.forgetTombstone(TRIP)
    reports = []

    const outbox = session()
    await outbox.restore()
    const again = store.parked.find((p) => p.mutation.id === TRIP)!
    await outbox.requeue([again.mutation.mutation_id])
    await outbox.drain('master', null)

    expect(server.rows.get(TRIP)).toMatchObject({ series_id: null })
    expect(reports).toEqual([expect.objectContaining({ count: 0, kept: 1 })])
  })

  it('keeps what was changed on the trip after an answer was lost', async () => {
    server.takenNames.add('Bergün')
    client.post.mockImplementationOnce((path: string, body: { mutations: Mutation[] }) => {
      server.push(path, body.mutations)
      return Promise.reject(new Error('answer lost'))
    })
    const outbox = session()
    queueMaster(outbox, series(), trip())
    await expect(outbox.drain('master', null)).rejects.toThrow('answer lost')
    queueMaster(
      outbox,
      row(TABLE.trips, TRIP, { name: 'Bergün im Schnee' }, 'upsert'),
      row(TABLE.tripMembers, 'member-1', { trip_id: TRIP, role: 'editor' }),
    )

    await outbox.drain('master', null)
    await outbox.whenPersisted()

    expect(server.rows.get(TRIP)).toMatchObject({ name: 'Bergün im Schnee', series_id: null })
    expect(server.rows.has('member-1')).toBe(true)
    expect(parked().map(([table]) => table)).toEqual([TABLE.tripSeries])
    expect(outbox.totalPending()).toBe(0)
    expect(store.pending).toEqual([])
    expect(reports).toEqual([expect.objectContaining({ count: 0, kept: 1 })])
  })

  it('parks a change held back for a lost answer when the row turns out to be there', async () => {
    client.post.mockImplementationOnce((path: string, body: { mutations: Mutation[] }) => {
      server.push(path, body.mutations)
      return Promise.reject(new Error('answer lost'))
    })
    const outbox = session()
    queueMaster(outbox, trip({ series_id: null }))
    await expect(outbox.drain('master', null)).rejects.toThrow('answer lost')
    server.refusedIds.add('member-1')
    queueMaster(outbox, row(TABLE.tripMembers, 'member-1', { trip_id: TRIP, role: 'editor' }))

    await outbox.drain('master', null)
    await outbox.whenPersisted()

    expect(parked()).toEqual([[TABLE.tripMembers, REJECTION_REASON.constraintViolated]])
    expect(outbox.totalPending()).toBe(0)
    expect(reports).toEqual([expect.objectContaining({ count: 1, kept: 0 })])
  })

  it('does not bring back a trip that was deleted before it was ever sent', async () => {
    server.takenNames.add('Bergün')
    const outbox = session()
    queueMaster(outbox, series(), trip(), {
      ...row(TABLE.trips, TRIP, {}, 'delete'),
      fields: undefined,
    })

    await outbox.drain('master', null)

    expect(server.pushes).toBe(1)
    expect(outbox.totalPending()).toBe(0)
  })

  it('leaves a refused edit of an existing trip to the ordinary repair', async () => {
    const outbox = session()
    queueMaster(outbox, trip({ series_id: null }))
    await outbox.drain('master', null)
    server.takenNames.add('Bergün')
    queueMaster(outbox, series(), row(TABLE.trips, TRIP, { series_id: SERIES }, 'upsert'))

    await outbox.drain('master', null)
    await outbox.whenPersisted()

    expect(parked().map(([table]) => table)).toEqual([TABLE.tripSeries, TABLE.trips])
    expect(server.rows.get(TRIP)).toMatchObject({ series_id: null })
  })

  it('sends the other half of an edit that also named the refused series, under its own clock', async () => {
    const outbox = session()
    queueMaster(outbox, trip({ series_id: null }))
    await outbox.drain('master', null)
    server.takenNames.add('Bergün')
    const edit = row(TABLE.trips, TRIP, { name: 'Preda', series_id: SERIES }, 'upsert')
    queueMaster(outbox, series(), edit)

    await outbox.drain('master', null)

    expect(server.rows.get(TRIP)).toMatchObject({
      name: 'Preda',
      series_id: null,
      updated_hlc: edit.hlc,
    })
  })
})
