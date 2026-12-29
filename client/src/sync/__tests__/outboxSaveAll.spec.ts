/** A change the device refused is written again on demand, in the queue's order (C2, Sync-API §5.1). */
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { SyncOutbox } from '../outbox'
import { HLCGenerator } from '../hlc'
import { IndexedDBOutboxStore } from '../outboxStore'
import type { Mutation } from '@/api/types'
import { fakeApiClient } from '@/__tests__/fakes'
import { fixedClock } from '@/__tests__/fixedClock'

const ALICE = { origin: 'https://pack.example', subject: 'alice' }

const mutation = (id: string): Mutation => ({
  mutation_id: id,
  op: 'upsert',
  table: 'trip_items',
  id: `row-${id}`,
  fields: { quantity: 1 },
  hlc: '0000000001000-0000-abcd1234',
})

describe('saving the whole queue (C2)', () => {
  let store: IndexedDBOutboxStore
  let outbox: SyncOutbox

  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory()
    store = new IndexedDBOutboxStore()
    outbox = new SyncOutbox(fakeApiClient(), new HLCGenerator(fixedClock, 'abcd1234'), () => {}, {
      store,
      now: fixedClock,
      owner: () => ALICE,
    })
  })

  const refuse = () => Promise.reject(new DOMException('full', 'QuotaExceededError'))
  const stored = async () =>
    (await new IndexedDBOutboxStore().loadPending()).map((p) => [
      p.partition,
      p.mutation.mutation_id,
      p.owner?.subject,
    ])

  it('puts a refused change back before the later ones it was queued ahead of, each stored once', async () => {
    outbox.enqueue('trip', 't1', mutation('m1'))
    await outbox.whenPersisted()
    vi.spyOn(store, 'append').mockImplementationOnce(refuse)
    outbox.enqueue('trip', 't1', mutation('m2'))
    outbox.enqueue('trip', 't1', mutation('m3'))
    await outbox.whenPersisted()
    expect((await stored()).map(([, id]) => id)).toEqual(['m1', 'm3'])

    expect(await outbox.saveAll()).toBe(true)

    expect(await stored()).toEqual([
      ['trip:t1', 'm1', 'alice'],
      ['trip:t1', 'm2', 'alice'],
      ['trip:t1', 'm3', 'alice'],
    ])
    expect(outbox.isDurable()).toBe(true)
  })

  it('says so while the device goes on refusing, and keeps the change queued', async () => {
    vi.spyOn(store, 'append').mockImplementationOnce(refuse)
    vi.spyOn(store, 'replace').mockImplementationOnce(refuse)
    outbox.enqueue('trip', 't1', mutation('m1'))

    expect(await outbox.saveAll()).toBe(false)
    expect(outbox.pendingCount('trip', 't1')).toBe(1)

    expect(await outbox.saveAll()).toBe(true)
    expect(await stored()).toEqual([['trip:t1', 'm1', 'alice']])
  })

  it('waits for a change queued while it was writing, a refused one included', async () => {
    vi.spyOn(store, 'append').mockImplementation(refuse)
    outbox.enqueue('trip', 't1', mutation('m1'))
    vi.spyOn(store, 'replace').mockImplementationOnce(() => {
      outbox.enqueue('trip', 't1', mutation('m2'))
      return Promise.resolve()
    })

    expect(await outbox.saveAll()).toBe(false)
  })

  it('writes nothing where nothing was refused', async () => {
    outbox.enqueue('trip', 't1', mutation('m1'))
    const replace = vi.spyOn(store, 'replace')

    expect(await outbox.saveAll()).toBe(true)
    expect(replace).not.toHaveBeenCalled()
  })
})
