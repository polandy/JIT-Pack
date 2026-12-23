/**
 * G-2 — what the sync sheet says about each change that was not sent.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises } from '@vue/test-utils'
import { ref } from 'vue'

import { useUnsentChanges } from '../useUnsentChanges'
import { TABLE } from '@/api/tables'
import type { Mutation } from '@/api/types'
import { useTripStore } from '@/stores/tripStore'
import { SyncOutbox } from '@/sync/outbox'
import type { ParkedMutation } from '@/sync/outboxStore'
import { HLCGenerator } from '@/sync/hlc'
import { REJECTION_REASON } from '@/sync/rejectionReasons'
import { fakeApiClient, MemoryOutboxStore } from '@/__tests__/fakes'
import { fixedClock } from '@/__tests__/fixedClock'

function parked(
  mutation: Partial<Mutation> = {},
  overrides: Partial<ParkedMutation> = {},
): ParkedMutation {
  return {
    partition: 'trip:t1',
    mutation: {
      mutation_id: 'm1',
      op: 'upsert',
      table: TABLE.tripItems,
      id: 'i1',
      fields: { quantity: 3 },
      hlc: '0000000001000-0000-abcd1234',
      ...mutation,
    },
    reason: REJECTION_REASON.stillReferenced,
    at: 1,
    ...overrides,
  }
}

async function entriesOf(...entries: ParkedMutation[]) {
  const outbox = new SyncOutbox(
    fakeApiClient(),
    new HLCGenerator(fixedClock, 'abcd1234'),
    () => {},
    {
      store: new MemoryOutboxStore([], entries),
      now: fixedClock,
    },
  )
  const unsent = useUnsentChanges({ outbox })
  await unsent.refresh()
  return unsent.entries.value
}

describe('useUnsentChanges (G-2)', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('says what was done to which row', async () => {
    useTripStore().applyChange({
      seq: 1,
      table: TABLE.tripItems,
      id: 'i2',
      deleted: false,
      row: { trip_id: 't1', name: 'Schlafsack', quantity: 1, packed_count: 0, state: 'open' },
    })

    const entries = await entriesOf(
      parked({ op: 'insert', fields: { name: 'Regenjacke' } }),
      parked({ op: 'delete', id: 'i2', fields: undefined }),
      parked({ id: 'gone' }),
      parked({ table: 'nope' }),
    )

    expect(entries.map((e) => e.what)).toEqual([
      '“Regenjacke” added',
      '“Schlafsack” removed',
      'Item changed',
      'nope changed',
    ])
  })

  it('names the trip, the master feed, and a trip the device no longer holds', async () => {
    useTripStore().applyChange({
      seq: 1,
      table: TABLE.trips,
      id: 't1',
      deleted: false,
      row: { name: 'Sommer', status: 'planning' },
    })

    const [trip, master, gone] = await entriesOf(
      parked(),
      parked({}, { partition: 'master' }),
      parked({}, { partition: 'trip:t9' }),
    )

    expect(trip).toMatchObject({ where: 'Sommer', tripKnown: true })
    expect(master!.where).toBe('Not part of one trip')
    expect(gone).toMatchObject({ where: 'A trip this device no longer holds', tripKnown: false })
  })

  it('dates a change by its clock, and by its parking where the clock is unreadable', async () => {
    const [clocked, broken] = await entriesOf(parked(), parked({ hlc: 'broken' }, { at: 7 }))

    expect(clocked!.madeAt).toBe(1000)
    expect(broken!.madeAt).toBe(7)
  })

  it("says why in words, and never the server's raw text", async () => {
    const [known, unknown] = await entriesOf(
      parked(),
      parked({ mutation_id: 'm2' }, { reason: 'e2e: push refused' }),
    )

    expect(known!.reason).toContain('still refers to it')
    expect(unknown!.reason).toBe('The server refused it and gave no reason this app knows.')
    expect(unknown).toMatchObject({ rawReason: 'e2e: push refused', mutationId: 'm2' })
  })

  const ALICE = { origin: 'https://jitpack.example.com', subject: 'alice' }

  /** A change queued by another account: restoring it parks it, counted at once, written afterwards. */
  const foreignPending = () => {
    const { mutation, partition } = parked()
    return { partition, mutation, owner: { ...ALICE, subject: 'bob' } }
  }

  async function restored(store: MemoryOutboxStore) {
    const outbox = new SyncOutbox(
      fakeApiClient(),
      new HLCGenerator(fixedClock, 'abcd1234'),
      () => {},
      { store, now: fixedClock, owner: () => ALICE },
    )
    await outbox.restore()
    return {
      outbox,
      unsent: useUnsentChanges({ outbox, syncStatus: { parkedCount: ref(outbox.parkedCount()) } }),
    }
  }

  it('waits for the write of a change that was only just parked', async () => {
    let release = () => {}
    const written = new Promise<void>((resolve) => (release = resolve))
    class SlowStore extends MemoryOutboxStore {
      override async park(...args: Parameters<MemoryOutboxStore['park']>) {
        await written
        return super.park(...args)
      }
    }
    const { unsent } = await restored(new SlowStore([foreignPending()]))

    const refreshed = unsent.refresh()
    release()
    await refreshed

    expect(unsent.entries.value).toHaveLength(1)
    expect(unsent.reading.value).toBe('complete')
  })

  it('stays reading while a park write never settles', async () => {
    class HungStore extends MemoryOutboxStore {
      override park() {
        return new Promise<void>(() => {})
      }
    }
    const { unsent } = await restored(new HungStore([foreignPending()], [parked()]))

    void unsent.refresh()
    await flushPromises()

    expect(unsent.reading.value).toBe('reading')
    expect(unsent.entries.value).toEqual([])
  })

  it('stays reading while the read never settles', async () => {
    class HungStore extends MemoryOutboxStore {
      hung = false
      override loadParked() {
        return this.hung ? new Promise<ParkedMutation[]>(() => {}) : super.loadParked()
      }
    }
    const store = new HungStore()
    const { unsent } = await restored(store)
    store.hung = true

    void unsent.refresh()
    await flushPromises()

    expect(unsent.reading.value).toBe('reading')
  })

  class RefusingStore extends MemoryOutboxStore {
    override park() {
      return Promise.reject(new Error('quota'))
    }
  }

  it('calls the reading incomplete where the only park write was refused', async () => {
    const { unsent } = await restored(new RefusingStore([foreignPending()]))

    await unsent.refresh()

    expect(unsent.entries.value).toEqual([])
    expect(unsent.reading.value).toBe('incomplete')
  })

  it('calls the reading incomplete where a refused write leaves the list one short', async () => {
    const older = parked({ mutation_id: 'm0', id: 'i0' })
    const { unsent } = await restored(new RefusingStore([foreignPending()], [older]))

    await unsent.refresh()

    expect(unsent.entries.value).toHaveLength(1)
    expect(unsent.reading.value).toBe('incomplete')
  })

  it('lets no late answer of an older reading overwrite a newer one', async () => {
    const answers: Array<{
      resolve: (entries: ParkedMutation[]) => void
      reject: (error: Error) => void
    }> = []
    class HandStore extends MemoryOutboxStore {
      hand = false
      override loadParked() {
        if (!this.hand) return super.loadParked()
        return new Promise<ParkedMutation[]>((resolve, reject) => answers.push({ resolve, reject }))
      }
    }
    const store = new HandStore()
    const { unsent } = await restored(store)
    store.hand = true

    void unsent.refresh()
    void unsent.refresh()
    void unsent.refresh()
    await flushPromises()
    answers[2]!.resolve([parked({ mutation_id: 'new' })])
    await flushPromises()
    answers[0]!.resolve([parked({ mutation_id: 'old' })])
    answers[1]!.reject(new Error('late'))
    await flushPromises()

    expect(unsent.entries.value.map((e) => e.mutationId)).toEqual(['new'])
    expect(unsent.reading.value).toBe('complete')
  })

  it('resolves and says so where the store cannot be read, until a later read succeeds', async () => {
    class UnreadableStore extends MemoryOutboxStore {
      broken = true
      override loadParked() {
        return this.broken ? Promise.reject(new Error('unreadable')) : super.loadParked()
      }
    }
    const store = new UnreadableStore([], [parked()])
    const outbox = new SyncOutbox(
      fakeApiClient(),
      new HLCGenerator(fixedClock, 'abcd1234'),
      () => {},
      { store, now: fixedClock },
    )
    const unsent = useUnsentChanges({ outbox })

    await expect(unsent.refresh()).resolves.toBeUndefined()
    expect(unsent.reading.value).toBe('failed')
    expect(unsent.entries.value).toEqual([])

    store.broken = false
    await unsent.refresh()
    expect(unsent.reading.value).toBe('complete')
    expect(unsent.entries.value).toHaveLength(1)
  })

  it('is empty where there is no outbox', async () => {
    const unsent = useUnsentChanges({ outbox: null })
    await unsent.refresh()

    expect(unsent.entries.value).toEqual([])
  })
})
