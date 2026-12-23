/**
 * G-2 — what the sync sheet says about each change that was not sent.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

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

  it('waits for the write of a change that was only just parked', async () => {
    let release = () => {}
    const written = new Promise<void>((resolve) => (release = resolve))
    class SlowStore extends MemoryOutboxStore {
      override async park(...args: Parameters<MemoryOutboxStore['park']>) {
        await written
        return super.park(...args)
      }
    }
    const account = { origin: 'https://jitpack.example.com', subject: 'alice' }
    const { mutation, partition } = parked()
    // Restoring another account's queued change parks it: counted at once, written afterwards.
    const outbox = new SyncOutbox(
      fakeApiClient(),
      new HLCGenerator(fixedClock, 'abcd1234'),
      () => {},
      {
        store: new SlowStore([{ partition, mutation, owner: { ...account, subject: 'bob' } }]),
        now: fixedClock,
        owner: () => account,
      },
    )
    await outbox.restore()
    const unsent = useUnsentChanges({ outbox })

    const refreshed = unsent.refresh()
    release()
    await refreshed

    expect(unsent.entries.value).toHaveLength(1)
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
      {
        store,
        now: fixedClock,
      },
    )
    const unsent = useUnsentChanges({ outbox })

    await expect(unsent.refresh()).resolves.toBeUndefined()
    expect(unsent.failed.value).toBe(true)
    expect(unsent.entries.value).toEqual([])

    store.broken = false
    await unsent.refresh()
    expect(unsent.failed.value).toBe(false)
    expect(unsent.entries.value).toHaveLength(1)
  })

  it('is empty where there is no outbox', async () => {
    const unsent = useUnsentChanges({ outbox: null })
    await unsent.refresh()

    expect(unsent.entries.value).toEqual([])
  })
})
