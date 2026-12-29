/** The server-mode row cache (ADR-112): rows and cursors kept for one owner, cleared for another (C2). */
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createRowCache, SERVER_CACHE_DB } from '../rowCache'
import { IndexedDBPersistence } from '@/local/persistence'
import { FakeLocks } from '@/__tests__/fakeLocks'
import { MASTER_PARTITION, tripPartition } from '@/sync/partition'
import type { PullChange } from '@/api/types'

const ORIGIN = 'https://pack.example'
const alice = { origin: ORIGIN, subject: 'alice' }
const trip: PullChange = {
  seq: 4,
  table: 'trips',
  id: 't1',
  deleted: false,
  row: { name: 'Engadin' },
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
})

const store = () => new IndexedDBPersistence({ name: SERVER_CACHE_DB })

/** A cache that alice filled in an earlier session. */
async function filledByAlice() {
  const cache = createRowCache(store())
  await cache.open(alice)
  cache.saveRows([trip])
  cache.savePartition(MASTER_PARTITION, { cursor: 4, held: ['trips/t1'] })
  cache.savePartition(tripPartition('t1'), { cursor: 9, held: [] })
  await cache.whenSaved()
}

describe('server-mode row cache (ADR-112)', () => {
  it('gives the same owner back its rows and every partition’s cursor', async () => {
    await filledByAlice()

    const loaded = await createRowCache(store()).open(alice)

    expect(loaded?.changes.map((c) => c.id)).toEqual(['t1'])
    expect(loaded?.partitions).toEqual([
      [MASTER_PARTITION, { cursor: 4, held: ['trips/t1'] }],
      [tripPartition('t1'), { cursor: 9, held: [] }],
    ])
  })

  it('clears what another account left, so its rows are never shown to this one (C2)', async () => {
    await filledByAlice()

    const loaded = await createRowCache(store()).open({ origin: ORIGIN, subject: 'bob' })

    expect(loaded).toEqual({ changes: [], partitions: [] })
    expect(await store().load()).toEqual([])
    expect(await createRowCache(store()).open(alice)).toEqual({ changes: [], partitions: [] })
  })

  it('clears what another instance left, even for the same subject (C2)', async () => {
    await filledByAlice()

    const loaded = await createRowCache(store()).open({
      origin: 'https://other.example',
      subject: 'alice',
    })

    expect(loaded).toEqual({ changes: [], partitions: [] })
    expect(await store().load()).toEqual([])
  })

  it('neither shows nor clears an account’s cache while nobody is signed in, and writes nothing into it', async () => {
    await filledByAlice()

    const cache = createRowCache(store())
    expect(await cache.open({ origin: ORIGIN, subject: null })).toBeNull()
    cache.saveRows([{ ...trip, id: 't2' }])
    cache.savePartition(MASTER_PARTITION, { cursor: 99, held: [] })
    await cache.whenSaved()

    const loaded = await createRowCache(store()).open(alice)
    expect(loaded?.changes.map((c) => c.id)).toEqual(['t1'])
    expect(loaded?.partitions[0]).toEqual([MASTER_PARTITION, { cursor: 4, held: ['trips/t1'] }])
  })

  it('refuses a write of a page whose account another login has since claimed the cache for, leaving it as claimed (C2)', async () => {
    const alicePage = createRowCache(store())
    await alicePage.open(alice)
    const bob = { origin: ORIGIN, subject: 'bob' }
    const bobPage = createRowCache(store())
    await bobPage.open(bob)
    bobPage.saveRows([{ ...trip, id: 'b1' }])
    bobPage.savePartition(MASTER_PARTITION, { cursor: 2, held: ['trips/b1'] })
    await bobPage.whenSaved()

    await alicePage.saveRows([{ ...trip, id: 'a1' }])
    const kept = await alicePage.savePartition(MASTER_PARTITION, { cursor: 4, held: ['trips/a1'] })
    await alicePage.whenSaved()

    expect(kept).toBe(false)
    const loaded = await createRowCache(store()).open(bob)
    expect(loaded?.changes.map((c) => c.id)).toEqual(['b1'])
    expect(loaded?.partitions).toEqual([[MASTER_PARTITION, { cursor: 2, held: ['trips/b1'] }]])
  })

  it('refuses a cursor of that page too where no row came before it, so the new account’s cursor stands (C2)', async () => {
    const alicePage = createRowCache(store())
    await alicePage.open(alice)
    const bob = { origin: ORIGIN, subject: 'bob' }
    const bobPage = createRowCache(store())
    await bobPage.open(bob)
    await bobPage.savePartition(MASTER_PARTITION, { cursor: 2, held: [] })

    const kept = await alicePage.savePartition(MASTER_PARTITION, { cursor: 40, held: [] })
    await alicePage.whenSaved()

    expect(kept).toBe(false)
    const loaded = await createRowCache(store()).open(bob)
    expect(loaded?.partitions).toEqual([[MASTER_PARTITION, { cursor: 2, held: [] }]])
  })

  it('keeps writing for the same account signing in again on another page', async () => {
    const first = createRowCache(store())
    await first.open(alice)
    await createRowCache(store()).open(alice)

    await first.saveRows([trip])
    expect(await first.savePartition(MASTER_PARTITION, { cursor: 4, held: ['trips/t1'] })).toBe(
      true,
    )
    expect((await createRowCache(store()).open(alice))?.changes.map((c) => c.id)).toEqual(['t1'])
  })

  it('keeps a Single-User instance’s rows, whose owner never has a subject', async () => {
    const single = { origin: ORIGIN, subject: null }
    const first = createRowCache(store())
    await first.open(single)
    first.saveRows([trip])
    await first.whenSaved()

    expect((await createRowCache(store()).open(single))?.changes.map((c) => c.id)).toEqual(['t1'])
  })

  it('writes nothing before it was opened', async () => {
    const persistence = store()
    const save = vi.spyOn(persistence, 'save')
    createRowCache(persistence).saveRows([trip])
    expect(save).not.toHaveBeenCalled()
  })

  it('starts without a cache when the device refuses to open it, rather than failing the start', async () => {
    const persistence = store()
    vi.spyOn(persistence, 'getMeta').mockRejectedValue(new Error('blocked'))
    const cache = createRowCache(persistence)

    expect(await cache.open(alice)).toBeNull()
    const save = vi.spyOn(persistence, 'save')
    cache.saveRows([trip])
    expect(save).not.toHaveBeenCalled()
  })

  it('swallows a refused write, since the server still holds the row', async () => {
    const persistence = store()
    const cache = createRowCache(persistence)
    await cache.open(alice)
    vi.spyOn(persistence, 'save').mockRejectedValueOnce(new Error('QuotaExceededError'))
    vi.spyOn(persistence, 'updateMeta').mockRejectedValueOnce(new Error('QuotaExceededError'))

    cache.saveRows([trip])
    cache.savePartition(MASTER_PARTITION, { cursor: 1, held: [] })
    await expect(cache.whenSaved()).resolves.toBeUndefined()
  })

  it('says whether a partition’s state was kept, so a caller can wait for it', async () => {
    const persistence = store()
    const cache = createRowCache(persistence)
    const state = { cursor: 0, held: [] }
    // Unopened, as for a signed-out start: an earlier session's state stays as it was.
    expect(await cache.savePartition(MASTER_PARTITION, state)).toBe(false)

    await cache.open(alice)
    expect(await cache.savePartition(MASTER_PARTITION, state)).toBe(true)

    vi.spyOn(persistence, 'updateMeta').mockRejectedValueOnce(new Error('QuotaExceededError'))
    expect(await cache.savePartition(MASTER_PARTITION, state)).toBe(false)

    vi.spyOn(persistence, 'save').mockRejectedValueOnce(new Error('QuotaExceededError'))
    void cache.saveRows([trip])
    expect(await cache.savePartition(MASTER_PARTITION, state)).toBe(false)
  })

  it('keeps no cursor past a row write that failed, so the next start pulls those rows again', async () => {
    await filledByAlice()
    const persistence = store()
    const cache = createRowCache(persistence)
    await cache.open(alice)
    vi.spyOn(persistence, 'save').mockRejectedValueOnce(new Error('QuotaExceededError'))

    void cache.saveRows([{ ...trip, id: 't2' }])
    void cache.savePartition(MASTER_PARTITION, { cursor: 7, held: ['trips/t1', 'trips/t2'] })
    await cache.whenSaved()

    const loaded = await createRowCache(store()).open(alice)
    expect(loaded?.partitions).toContainEqual([MASTER_PARTITION, { cursor: 4, held: ['trips/t1'] }])
  })

  it('waits for every earlier row write, not only the last, before it keeps a cursor', async () => {
    await filledByAlice()
    const persistence = store()
    const cache = createRowCache(persistence)
    await cache.open(alice)
    let refuse = () => {}
    const slow = new Promise<void>(
      (_, reject) => (refuse = () => reject(new Error('QuotaExceededError'))),
    )
    vi.spyOn(persistence, 'save').mockReturnValueOnce(slow)

    void cache.saveRows([{ ...trip, id: 't2' }])
    await cache.saveRows([{ ...trip, id: 't3' }])
    const cursor = cache.savePartition(MASTER_PARTITION, { cursor: 7, held: ['trips/t1'] })
    refuse()
    await cursor
    await cache.whenSaved()

    const loaded = await createRowCache(store()).open(alice)
    expect(loaded?.partitions).toContainEqual([MASTER_PARTITION, { cursor: 4, held: ['trips/t1'] }])
  })

  describe('with a second tab open', () => {
    const tripIn = (name: string, seq: number): PullChange => ({ ...trip, seq, row: { name } })

    it('keeps the reset of a discard over the later cursor of a tab that never saw it', async () => {
      await filledByAlice()
      const discarding = createRowCache(store())
      const other = createRowCache(store())
      await discarding.open(alice)
      await other.open(alice)

      expect(
        await discarding.savePartition(MASTER_PARTITION, { cursor: 0, held: ['trips/t1'] }),
      ).toBe(true)
      expect(await other.savePartition(MASTER_PARTITION, { cursor: 9, held: ['trips/t1'] })).toBe(
        false,
      )

      const loaded = await createRowCache(store()).open(alice)
      expect(loaded?.partitions).toContainEqual([
        MASTER_PARTITION,
        { cursor: 0, held: ['trips/t1'] },
      ])
    })

    it('goes on from a cursor it wrote itself, the reset of its own discard included', async () => {
      await filledByAlice()
      const cache = createRowCache(store())
      await cache.open(alice)

      for (const cursor of [7, 0, 9]) {
        expect(await cache.savePartition(MASTER_PARTITION, { cursor, held: [] })).toBe(true)
      }
    })

    it('leaves the pulled rows to the first tab, so a slower answer never replaces a newer row', async () => {
      const locks = new FakeLocks()
      const first = createRowCache(store(), locks)
      const second = createRowCache(store(), locks)
      await first.open(alice)
      await second.open(alice)

      await first.saveRows([tripIn('newer', 12)])
      await first.savePartition(MASTER_PARTITION, { cursor: 12, held: ['trips/t1'] })
      await second.saveRows([tripIn('older', 11)])
      expect(await second.savePartition(MASTER_PARTITION, { cursor: 11, held: ['trips/t1'] })).toBe(
        false,
      )

      const loaded = await createRowCache(store()).open(alice)
      expect(loaded?.changes.map((c) => c.row)).toEqual([{ name: 'newer' }])
      expect(loaded?.partitions).toEqual([[MASTER_PARTITION, { cursor: 12, held: ['trips/t1'] }]])
    })

    it('still keeps the second tab’s own change, which waits unsent, and the reset of its discard', async () => {
      await filledByAlice()
      const locks = new FakeLocks()
      await createRowCache(store(), locks).open(alice)
      const second = createRowCache(store(), locks)
      await second.open(alice)

      await second.saveRows([tripIn('edited here', 0)])
      expect(await second.savePartition(MASTER_PARTITION, { cursor: 0, held: ['trips/t1'] })).toBe(
        true,
      )

      const loaded = await createRowCache(store()).open(alice)
      expect(loaded?.changes.map((c) => c.row)).toEqual([{ name: 'edited here' }])
      expect(loaded?.partitions[0]).toEqual([MASTER_PARTITION, { cursor: 0, held: ['trips/t1'] }])
    })

    it('keeps no cursor over rows the second tab left out, though it knew the stored one', async () => {
      await filledByAlice()
      const locks = new FakeLocks()
      await createRowCache(store(), locks).open(alice)
      const second = createRowCache(store(), locks)
      await second.open(alice)

      await second.saveRows([tripIn('pulled here', 7)])
      expect(await second.savePartition(MASTER_PARTITION, { cursor: 7, held: ['trips/t1'] })).toBe(
        false,
      )

      const loaded = await createRowCache(store()).open(alice)
      expect(loaded?.changes.map((c) => c.row)).toEqual([{ name: 'Engadin' }])
      expect(loaded?.partitions[0]).toEqual([MASTER_PARTITION, { cursor: 4, held: ['trips/t1'] }])
    })

    it.each([
      ['first', 0],
      ['second', 1],
    ])(
      'keeps the rows both tabs’ discards have to check, when the %s tab discards last',
      async (_, last) => {
        await filledByAlice()
        const locks = new FakeLocks()
        const tabs = [createRowCache(store(), locks), createRowCache(store(), locks)]
        for (const tab of tabs) await tab.open(alice)
        const discard = (tab: number) =>
          tabs[tab]!.savePartition(MASTER_PARTITION, {
            cursor: 0,
            held: ['trips/t1', `trips/discarded-${tab}`],
          })

        await discard(1 - last)
        await discard(last)
        // The first tab's replay brings the partition to its end, and checked only its own rows.
        expect(
          await tabs[0]!.savePartition(MASTER_PARTITION, { cursor: 9, held: ['trips/t1'] }),
        ).toBe(false)

        const loaded = await createRowCache(store()).open(alice)
        const [, state] = loaded!.partitions[0]!
        expect(state.cursor).toBe(0)
        expect([...state.held].sort()).toEqual([
          'trips/discarded-0',
          'trips/discarded-1',
          'trips/t1',
        ])
      },
    )

    it('keeps another tab’s reset though both hold the same rows, so a discarded edit is read again', async () => {
      await filledByAlice()
      const locks = new FakeLocks()
      const first = createRowCache(store(), locks)
      const second = createRowCache(store(), locks)
      await first.open(alice)
      await second.open(alice)
      const reset = { cursor: 0, held: ['trips/t1'] }

      await first.savePartition(MASTER_PARTITION, reset)
      await second.savePartition(MASTER_PARTITION, reset)

      expect(await first.savePartition(MASTER_PARTITION, { cursor: 9, held: ['trips/t1'] })).toBe(
        false,
      )
      const loaded = await createRowCache(store()).open(alice)
      expect(loaded?.partitions[0]).toEqual([MASTER_PARTITION, reset])
    })

    it('has a partition read again at the next start once a second tab edited it, since only the first hears what became of the row', async () => {
      await filledByAlice()
      const locks = new FakeLocks()
      const first = createRowCache(store(), locks)
      const second = createRowCache(store(), locks)
      await first.open(alice)
      await second.open(alice)

      await second.markEdited(MASTER_PARTITION, ['trips/t1'])
      expect(await first.savePartition(MASTER_PARTITION, { cursor: 9, held: ['trips/t1'] })).toBe(
        false,
      )

      const loaded = await createRowCache(store()).open(alice)
      expect(loaded?.partitions).toEqual([
        [MASTER_PARTITION, { cursor: 0, held: ['trips/t1'] }],
        [tripPartition('t1'), { cursor: 9, held: [] }],
      ])
    })

    it('says a trip is only partly cached where all of it comes from a second tab’s edit', async () => {
      const locks = new FakeLocks()
      await createRowCache(store(), locks).open(alice)
      const second = createRowCache(store(), locks)
      await second.open(alice)

      await second.markEdited(tripPartition('t1'), ['trip_items/r1'])

      expect((await createRowCache(store()).open(alice))?.partitions).toEqual([
        [tripPartition('t1'), { cursor: 0, held: ['trip_items/r1'], partial: true }],
      ])
    })

    it('has the reread check every row cached since the edit, so one deleted meanwhile does not stay (ADR-110)', async () => {
      await filledByAlice()
      const locks = new FakeLocks()
      const first = createRowCache(store(), locks)
      const second = createRowCache(store(), locks)
      await first.open(alice)
      await second.open(alice)

      await second.markEdited(MASTER_PARTITION, ['trips/added-by-second'])
      expect(
        await first.savePartition(MASTER_PARTITION, {
          cursor: 9,
          held: ['trips/t1', 'trips/pulled-by-first'],
        }),
      ).toBe(false)

      const [, state] = (await createRowCache(store()).open(alice))!.partitions[0]!
      expect(state.cursor).toBe(0)
      expect([...state.held].sort()).toEqual([
        'trips/added-by-second',
        'trips/pulled-by-first',
        'trips/t1',
      ])
    })

    it('has the next read check the rows of a tab whose cursor was refused where every tab writes (ADR-110)', async () => {
      await filledByAlice()
      const first = createRowCache(store())
      const second = createRowCache(store())
      await first.open(alice)
      await second.open(alice)

      await first.savePartition(MASTER_PARTITION, { cursor: 7, held: ['trips/t1'] })
      expect(
        await second.savePartition(MASTER_PARTITION, { cursor: 9, held: ['trips/t1', 'trips/t2'] }),
      ).toBe(false)

      const [, state] = (await createRowCache(store()).open(alice))!.partitions[0]!
      expect(state.cursor).toBe(7)
      expect([...state.held].sort()).toEqual(['trips/t1', 'trips/t2'])
    })

    it('counts such a trip as cached once the first tab pulled it', async () => {
      const locks = new FakeLocks()
      const first = createRowCache(store(), locks)
      const second = createRowCache(store(), locks)
      await first.open(alice)
      await second.open(alice)

      await second.markEdited(tripPartition('t1'), ['trip_items/r1'])
      await first.savePartition(tripPartition('t1'), { cursor: 5, held: ['trip_items/r1'] })

      expect((await createRowCache(store()).open(alice))?.partitions).toEqual([
        [tripPartition('t1'), { cursor: 0, held: ['trip_items/r1'] }],
      ])
    })

    it('goes on from its cursor after an edit in the first tab', async () => {
      await filledByAlice()
      const first = createRowCache(store(), new FakeLocks())
      await first.open(alice)

      await first.markEdited(MASTER_PARTITION, ['trips/t1'])

      const loaded = await createRowCache(store()).open(alice)
      expect(loaded?.partitions[0]).toEqual([MASTER_PARTITION, { cursor: 4, held: ['trips/t1'] }])
    })

    it('keeps its cursor after a second discard, though a page had dropped a row since the stored state', async () => {
      await filledByAlice()
      const cache = createRowCache(store())
      await cache.open(alice)

      expect(await cache.savePartition(MASTER_PARTITION, { cursor: 0, held: [] })).toBe(true)
      expect(await cache.savePartition(MASTER_PARTITION, { cursor: 9, held: [] })).toBe(true)
    })

    it('does not keep a signed-in tab from writing while a signed-out one is open', async () => {
      await filledByAlice()
      const locks = new FakeLocks()
      expect(
        await createRowCache(store(), locks).open({ origin: ORIGIN, subject: null }),
      ).toBeNull()
      const signedIn = createRowCache(store(), locks)
      await signedIn.open(alice)

      expect(await signedIn.savePartition(MASTER_PARTITION, { cursor: 7, held: [] })).toBe(true)
    })

    it('goes on writing when it is opened again', async () => {
      const cache = createRowCache(store(), new FakeLocks())
      await cache.open(alice)
      await cache.open(alice)

      expect(await cache.savePartition(MASTER_PARTITION, { cursor: 7, held: [] })).toBe(true)
    })
  })
})
