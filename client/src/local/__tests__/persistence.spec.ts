/**
 * Local Mode persistence (FR-19.2/NFR-4.11): rows stored in IndexedDB
 * in sync-protocol shape, loaded on startup through the same
 * applyChanges path as a server pull.
 */
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { describe, it, expect, beforeEach, vi } from 'vitest'

import { IndexedDBPersistence } from '../persistence'
import { DatabaseUnavailableError } from '@/sync/idbOpen'
import type { PullChange } from '@/api/types'

function change(
  table: string,
  id: string,
  row: Record<string, unknown> | null,
  deleted = false,
): PullChange {
  return { seq: 0, table, id, deleted, row }
}

beforeEach(() => {
  // Fresh database per test.
  globalThis.indexedDB = new IDBFactory()
})

describe('IndexedDBPersistence', () => {
  it('round-trips rows across instances in pull-change shape', async () => {
    const first = new IndexedDBPersistence()
    await first.save([
      change('trips', 't1', { name: 'Engadin', end_date: '2026-08-10' }),
      change('items', 'i1', { name: 'Socken' }),
    ])

    const second = new IndexedDBPersistence()
    const loaded = await second.load()

    expect(loaded).toHaveLength(2)
    const trip = loaded.find((c) => c.table === 'trips')
    expect(trip).toMatchObject({ id: 't1', deleted: false, row: { name: 'Engadin' } })
  })

  /*
   * FR-7.8 added a syncable table (`task_tags`), and the obvious worry is the
   * one this case settles: does a Local Mode database written before it
   * existed still open, and do the new rows land?
   *
   * They do, and the reason is the shape rather than luck — this store keeps
   * **every** table in one object store keyed `table/id`, so a new table is
   * new *keys*, not a new store, and `DB_VERSION` has nothing to say about
   * it. The case is here because that is not obvious from the outside, and
   * the next person to add a table should find the answer rather than the
   * question.
   */
  it('takes a table that did not exist when the database was written', async () => {
    const before = new IndexedDBPersistence()
    await before.save([change('items', 'i1', { name: 'Socken' })])

    // The same database, opened by a build that knows one more table.
    const after = new IndexedDBPersistence()
    await after.save([change('task_tags', 'tt1', { name: 'Apotheke', sort_order: 0 })])

    const loaded = await new IndexedDBPersistence().load()
    expect(loaded.map((c) => `${c.table}/${c.id}`).sort()).toEqual(['items/i1', 'task_tags/tt1'])
    expect(loaded.find((c) => c.table === 'task_tags')?.row).toMatchObject({ name: 'Apotheke' })
  })

  it('latest write per row wins', async () => {
    const p = new IndexedDBPersistence()
    await p.save([change('items', 'i1', { name: 'Socken', weight_grams: 80 })])
    await p.save([change('items', 'i1', { name: 'Socken', weight_grams: 100 })])

    const loaded = await p.load()
    expect(loaded).toHaveLength(1)
    expect(loaded[0]!.row).toMatchObject({ weight_grams: 100 })
  })

  it('tombstones remove the stored row', async () => {
    const p = new IndexedDBPersistence()
    await p.save([change('items', 'i1', { name: 'Socken' })])
    await p.save([change('items', 'i1', null, true)])

    expect(await p.load()).toHaveLength(0)
  })

  it('keeps tables with identical ids apart', async () => {
    const p = new IndexedDBPersistence()
    await p.save([
      change('items', 'x', { name: 'Master' }),
      change('trip_items', 'x', { name: 'Trip' }),
    ])

    expect(await p.load()).toHaveLength(2)
  })

  it('stores, retrieves, and removes item image blobs (FR-22 Local Mode)', async () => {
    const p = new IndexedDBPersistence()
    const blob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/jpeg' })

    await p.putImage('item-1', blob)
    const got = await p.getImage('item-1')
    expect(got).not.toBeNull()
    expect(got!.size).toBe(blob.size)

    await p.deleteImage('item-1')
    expect(await p.getImage('item-1')).toBeNull()
  })

  it('returns null for an unknown image', async () => {
    const p = new IndexedDBPersistence()
    expect(await p.getImage('nope')).toBeNull()
  })
})

/**
 * FR-19.2 — a save the caller can wait for.
 *
 * The regression guarded: with a fire-and-forget `save()`, a row added and
 * followed straight away by a reload is written into a transaction the
 * navigation cancels. The row is gone and the app has already shown it as
 * stored, which reads as data loss rather than as a race.
 */
describe('durability (FR-19.2)', () => {
  it('whenSettled resolves only after the write is readable again', async () => {
    const store = new IndexedDBPersistence()

    store.save([{ seq: 0, table: 'trip_items', id: 'i1', deleted: false, row: { name: 'Zelt' } }])
    await store.whenSettled()

    const rows = await store.load()
    expect(rows.map((r) => r.id)).toEqual(['i1'])
  })

  it('serialises overlapping saves, so the last write of a key wins', async () => {
    const store = new IndexedDBPersistence()

    store.save([{ seq: 0, table: 'trip_items', id: 'i1', deleted: false, row: { name: 'first' } }])
    store.save([{ seq: 0, table: 'trip_items', id: 'i1', deleted: false, row: { name: 'second' } }])
    await store.whenSettled()

    const rows = await store.load()
    expect(rows[0]?.row).toEqual({ name: 'second' })
  })

  /**
   * The serialisation above is what makes these two necessary: the chain
   * that orders the writes must not become the thing that stops them. A
   * quota error or a transaction the browser aborts is a normal event on
   * a device, and FR-19.2 promises durability for every applied change,
   * not for every change up to the first failure.
   *
   * `write` is stubbed rather than provoked through IndexedDB because the
   * rule under test is the chaining, not the storage engine — and a real
   * quota exhaustion is exactly the kind of "probably holds" setup the
   * testing rules forbid.
   */
  interface WriteSeam {
    write(changes: PullChange[]): Promise<void>
  }

  it('stores what one run saves all or nothing (FR-18.4)', async () => {
    const p = new IndexedDBPersistence()
    const put = IDBObjectStore.prototype.put
    const refused = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
      this: IDBObjectStore,
      value: { id: string },
      key?: IDBValidKey,
    ) {
      if (value.id === 'i2') throw new DOMException('full', 'QuotaExceededError')
      return put.call(this, value, key)
    })

    const run = [
      p.save([change('trips', 't1', { name: 'Engadin' })]),
      p.save([change('trip_items', 'i2', { trip_id: 't1', name: 'Zelt' })]),
    ]
    const results = await Promise.allSettled(run)
    refused.mockRestore()

    expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected'])
    expect(await p.load()).toEqual([])
  })

  it('does not carry a save back before the work queued ahead of it', async () => {
    const p = new IndexedDBPersistence()
    void p.save([change('items', 'i1', { name: 'Socken' })])
    void p.clear()
    void p.save([change('items', 'i2', { name: 'Zelt' })])
    await p.whenSettled()

    expect((await p.load()).map((c) => c.id)).toEqual(['i2'])
  })

  it('keeps writing after a failed write — one rejection may not silence the session (FR-19.2)', async () => {
    const store = new IndexedDBPersistence()
    vi.spyOn(store as unknown as WriteSeam, 'write').mockRejectedValueOnce(
      new Error('QuotaExceededError'),
    )

    await expect(store.save([change('items', 'i1', { name: 'lost' })])).rejects.toThrow(
      'QuotaExceededError',
    )
    await store.save([change('items', 'i2', { name: 'kept' })])

    expect((await store.load()).map((r) => r.id)).toEqual(['i2'])
  })

  it('settles again after a failed write, so the G-2 glyph can leave the syncing state', async () => {
    const store = new IndexedDBPersistence()
    vi.spyOn(store as unknown as WriteSeam, 'write').mockRejectedValueOnce(
      new Error('QuotaExceededError'),
    )

    await expect(store.save([change('items', 'i1', { name: 'lost' })])).rejects.toThrow(
      'QuotaExceededError',
    )

    await expect(store.whenSettled()).resolves.toBeUndefined()
  })
})

// C7: the Local Mode store opens through the outbox's helper, so a blocked open ends instead of hanging the boot.
describe('opening the device store (FR-19.12, C7)', () => {
  /** An `indexedDB` whose open hands the test the request and fires nothing. */
  function silentOpen(): IDBOpenDBRequest[] {
    const requests: IDBOpenDBRequest[] = []
    globalThis.indexedDB = {
      open: () => {
        const req = { result: null, error: null } as unknown as IDBOpenDBRequest
        requests.push(req)
        return req
      },
    } as unknown as IDBFactory
    return requests
  }

  it('reports a blocked open instead of leaving the boot path waiting', async () => {
    const requests = silentOpen()
    const loading = new IndexedDBPersistence().load()
    requests[0]!.onblocked!(new Event('blocked') as IDBVersionChangeEvent)

    await expect(loading).rejects.toBeInstanceOf(DatabaseUnavailableError)
  })

  it('gives up on an open that never answers', async () => {
    silentOpen()
    const fired: (() => void)[] = []
    const store = new IndexedDBPersistence({
      startTimer: (_ms, fn) => {
        fired.push(fn)
        return () => {}
      },
    })

    const loading = store.load()
    fired[0]!()

    await expect(loading).rejects.toMatchObject({ failure: 'timeout' })
  })

  it('opens again on the next call rather than keeping the refusal', async () => {
    const requests = silentOpen()
    const store = new IndexedDBPersistence()
    const first = store.load()
    requests[0]!.onblocked!(new Event('blocked') as IDBVersionChangeEvent)
    await expect(first).rejects.toBeDefined()

    globalThis.indexedDB = new IDBFactory()
    await store.save([change('items', 'i1', { name: 'Helm' })])
    expect((await store.load()).map((r) => r.id)).toEqual(['i1'])
  })

  it('lets go of its connection when another tab replaces the database, and reopens for the next write', async () => {
    const store = new IndexedDBPersistence()
    await store.save([change('items', 'i1', { name: 'Helm' })])

    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.deleteDatabase('jitpack-local')
      req.onsuccess = () => resolve()
      req.onerror = () => reject(req.error)
      req.onblocked = () => reject(new Error('blocked by the old connection'))
    })

    await store.save([change('items', 'i2', { name: 'Zelt' })])
    expect((await store.load()).map((r) => r.id)).toEqual(['i2'])
  })
})

// A4: the full copy — every stored row and every stored file, and a restore that replaces the device's store.
describe('the full copy of the device (FR-19.10)', () => {
  it('holds every row of every table and every stored file', async () => {
    const store = new IndexedDBPersistence()
    await store.save([
      change('items', 'i1', { name: 'Helm' }),
      change('shopping_entries', 's1', { name: 'Brot' }),
    ])
    await store.putImage(
      'track-1',
      new Blob([new Uint8Array([7, 8])], { type: 'application/gpx+xml' }),
    )

    const dump = await store.dump()

    expect(dump.rows.map((r) => `${r.table}/${r.id}`).sort()).toEqual([
      'items/i1',
      'shopping_entries/s1',
    ])
    expect(dump.files.map((f) => [f.key, f.type, [...new Uint8Array(f.buffer)]])).toEqual([
      ['track-1', 'application/gpx+xml', [7, 8]],
    ])
  })

  it('replaces what the device holds, rows and files alike', async () => {
    const source = new IndexedDBPersistence()
    await source.save([change('items', 'i1', { name: 'Helm' })])
    await source.putImage('item-1', new Blob([new Uint8Array([1])], { type: 'image/jpeg' }))
    const dump = await source.dump()

    globalThis.indexedDB = new IDBFactory()
    const target = new IndexedDBPersistence()
    await target.save([change('items', 'stale', { name: 'Alt' })])
    await target.putImage('stale-photo', new Blob([new Uint8Array([9])]))

    await target.replaceAll(dump)

    expect((await target.load()).map((r) => r.id)).toEqual(['i1'])
    expect(await target.getImage('stale-photo')).toBeNull()
    expect((await target.getImage('item-1'))!.size).toBe(1)
  })

  async function deviceWithOldContents() {
    const store = new IndexedDBPersistence()
    await store.save([change('items', 'old', { name: 'Alt' })])
    await store.putImage('old-photo', new Blob([new Uint8Array([9])]))
    return store
  }

  async function expectOldContents(store: IndexedDBPersistence) {
    expect((await store.load()).map((r) => r.id)).toEqual(['old'])
    expect((await store.getImage('old-photo'))!.size).toBe(1)
  }

  it('leaves the device as it was when a row of the copy cannot be stored', async () => {
    const store = await deviceWithOldContents()
    const copy = {
      rows: [
        { table: 'items', id: 'i1', row: { name: 'Helm' } },
        { table: 'items', id: 'i2', row: { name: 'Seil', notCloneable: () => {} } },
      ],
      files: [],
    }

    await expect(store.replaceAll(copy)).rejects.toMatchObject({ name: 'DataCloneError' })

    await expectOldContents(store)
  })

  it('leaves the device as it was when the browser aborts the restore part way', async () => {
    const store = await deviceWithOldContents()
    const put = IDBObjectStore.prototype.put
    const spy = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
      this: IDBObjectStore,
      value: unknown,
      key?: IDBValidKey,
    ) {
      const request = put.call(this, value, key)
      if (key === 'items/i2') this.transaction.abort()
      return request
    })

    await expect(
      store.replaceAll({
        rows: [
          { table: 'items', id: 'i1', row: { name: 'Helm' } },
          { table: 'items', id: 'i2', row: { name: 'Seil' } },
          { table: 'items', id: 'i3', row: { name: 'Karte' } },
        ],
        files: [],
      }),
    ).rejects.toMatchObject({ name: 'TransactionInactiveError' })
    spy.mockRestore()

    await expectOldContents(store)
  })

  it('keeps saving after a failed restore', async () => {
    const store = await deviceWithOldContents()
    const bad = { rows: [{ table: 'items', id: 'x', row: { f: () => {} } }], files: [] }
    await expect(store.replaceAll(bad)).rejects.toMatchObject({ name: 'DataCloneError' })

    await store.save([change('items', 'after', { name: 'Neu' })])

    expect((await store.load()).map((r) => r.id).sort()).toEqual(['after', 'old'])
  })

  it('refuses every write once a restore has committed, so the old state cannot land on top', async () => {
    const store = await deviceWithOldContents()
    await store.replaceAll({
      rows: [{ table: 'items', id: 'i1', row: { name: 'Helm' } }],
      files: [{ key: 'kept-photo', type: 'image/jpeg', buffer: new Uint8Array([1]).buffer }],
    })

    await expect(store.save([change('items', 'late', { name: 'Spät' })])).rejects.toThrow(
      /replaced by a restore/,
    )
    await expect(store.putImage('late-photo', new Blob([new Uint8Array([1])]))).rejects.toThrow(
      /replaced by a restore/,
    )
    await expect(store.deleteImage('kept-photo')).rejects.toThrow(/replaced by a restore/)

    expect((await store.load()).map((r) => r.id)).toEqual(['i1'])
    expect(await store.getImage('late-photo')).toBeNull()
    expect(await store.getImage('kept-photo')).not.toBeNull()
  })

  it('refuses a photo whose bytes were still being read when the restore committed', async () => {
    const store = await deviceWithOldContents()

    const late = store.putImage('late-photo', new Blob([new Uint8Array([1])]))
    const restored = store.replaceAll({ rows: [], files: [] })

    await restored
    await expect(late).rejects.toThrow(/replaced by a restore/)
    expect(await store.getImage('late-photo')).toBeNull()
  })
})

// ADR-112: server mode opens the same adapter under its own name, with a few named values beside the rows.
describe('IndexedDBPersistence as the server-mode row cache (ADR-112)', () => {
  it('keeps a database opened under another name apart from Local Mode’s rows', async () => {
    await new IndexedDBPersistence().save([change('trips', 'local', { name: 'Local' })])
    const cache = new IndexedDBPersistence({ name: 'jitpack-server-cache' })
    await cache.save([change('trips', 'cached', { name: 'Cached' })])

    expect((await cache.load()).map((c) => c.id)).toEqual(['cached'])
    expect((await new IndexedDBPersistence().load()).map((c) => c.id)).toEqual(['local'])
  })

  it('round-trips a named value across instances, and answers undefined for one never written', async () => {
    const first = new IndexedDBPersistence({ name: 'jitpack-server-cache' })
    await first.putMeta('owner', { origin: 'https://a', subject: 'alice' })

    const second = new IndexedDBPersistence({ name: 'jitpack-server-cache' })
    expect(await second.getMeta('owner')).toEqual({ origin: 'https://a', subject: 'alice' })
    expect(await second.getMetaPrefixed('partition:')).toEqual([])
  })

  it('lists the named values under a prefix', async () => {
    const cache = new IndexedDBPersistence({ name: 'jitpack-server-cache' })
    await cache.putMeta('partition:master', 1)
    await cache.putMeta('partition:trip:t1', 2)
    await cache.putMeta('owner', 3)

    expect(await cache.getMetaPrefixed('partition:')).toEqual([
      ['partition:master', 1],
      ['partition:trip:t1', 2],
    ])
  })

  it('clears rows and named values together, after the writes queued before it', async () => {
    const cache = new IndexedDBPersistence({ name: 'jitpack-server-cache' })
    void cache.save([change('trips', 't1', { name: 'Engadin' })])
    void cache.putMeta('owner', 'alice')
    await cache.clear()

    expect(await cache.load()).toEqual([])
    expect(await cache.getMeta('owner')).toBeUndefined()
  })
})
