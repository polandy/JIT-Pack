/**
 * G-2 — what the sync sheet says about each change that was not sent.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises } from '@vue/test-utils'
import { sendableInBulk, unsentWhen, useUnsentChanges } from '../useUnsentChanges'
import { copyText } from '@/lib/clipboard'
import { useSyncStatus } from '@/composables/useSyncStatus'
import { APIRequestError } from '@/sync/apiClient'
import { TABLE } from '@/api/tables'
import type { Mutation } from '@/api/types'
import { useTripStore } from '@/stores/tripStore'
import { SyncOutbox } from '@/sync/outbox'
import type { ParkedMutation } from '@/sync/outboxStore'
import { HLCGenerator, MAX_CLOCK_AHEAD_MS, parseHLC } from '@/sync/hlc'
import { PARK_REASON } from '@/sync/parkReasons'
import { REJECTION_REASON } from '@/sync/rejectionReasons'
import { fakeApiClient, MemoryOutboxStore } from '@/__tests__/fakes'
import { fixedClock } from '@/__tests__/fixedClock'

vi.mock('@/lib/clipboard', () => ({ copyText: vi.fn() }))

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

type Deps = Parameters<typeof useUnsentChanges>[0]

function deps(outbox: SyncOutbox | null, overrides: Partial<Deps> = {}): Deps {
  return {
    outbox,
    syncStatus: useSyncStatus(fixedClock),
    now: fixedClock,
    drainMaster: () => Promise.resolve(),
    drainTrip: () => Promise.resolve(),
    confirmDiscard: () => Promise.resolve(true),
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
  const unsent = useUnsentChanges(deps(outbox))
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
    const syncStatus = useSyncStatus(fixedClock)
    syncStatus.setParked(outbox.parkedCount(), null)
    return { outbox, syncStatus, unsent: useUnsentChanges(deps(outbox, { syncStatus })) }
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
    const unsent = useUnsentChanges(deps(outbox))

    await expect(unsent.refresh()).resolves.toBeUndefined()
    expect(unsent.reading.value).toBe('failed')
    expect(unsent.entries.value).toEqual([])

    store.broken = false
    await unsent.refresh()
    expect(unsent.reading.value).toBe('complete')
    expect(unsent.entries.value).toHaveLength(1)
  })

  it('is empty where there is no outbox', async () => {
    const unsent = useUnsentChanges(deps(null))
    await unsent.refresh()

    expect(unsent.entries.value).toEqual([])
  })
  describe('a change the server took again, or not', () => {
    const PAGE = { changes: [], next_cursor: 0, has_more: false }

    async function sending(entries: ParkedMutation[], overrides: Partial<Deps> = {}) {
      const client = fakeApiClient()
      client.get.mockResolvedValue(PAGE)
      client.post.mockResolvedValue({ results: [] })
      const store = new MemoryOutboxStore([], entries)
      const now = overrides.now ?? fixedClock
      const hlc = new HLCGenerator(now, 'abcd1234')
      const outbox = new SyncOutbox(client, hlc, () => {}, { store, now, owner: () => ALICE })
      await outbox.restore()
      const syncStatus = useSyncStatus(fixedClock)
      syncStatus.setParked(outbox.parkedCount(), outbox.lastParkedReason())
      const requeue = vi.spyOn(outbox, 'requeue')
      const setParked = vi.spyOn(syncStatus, 'setParked')
      const drainMaster = vi.fn(() => outbox.drain('master', null).catch(() => {}))
      const drainTrip = vi.fn((id: string) => outbox.drain('trip', id).catch(() => {}))
      const unsent = useUnsentChanges(
        deps(outbox, { syncStatus, drainMaster, drainTrip, ...overrides }),
      )
      await unsent.refresh()
      const keys = unsent.entries.value.map((e) => e.key)
      return {
        client,
        store,
        hlc,
        outbox,
        syncStatus,
        requeue,
        setParked,
        drainMaster,
        drainTrip,
        unsent,
        keys,
      }
    }

    const mine = (mutation: Partial<Mutation> = {}, over: Partial<ParkedMutation> = {}) =>
      parked(mutation, { owner: ALICE, ...over })

    describe('discard', () => {
      /** The toast, as a promise the case resolves. */
      async function toasting(entries = [mine()], overrides: Partial<Deps> = {}) {
        let answer: (goOn: boolean) => void = () => {}
        const confirmDiscard = () => new Promise<boolean>((resolve) => (answer = resolve))
        const made = await sending(entries, { confirmDiscard, ...overrides })
        const discard = vi.spyOn(made.outbox, 'discard')
        return { ...made, discard, answer: (goOn: boolean) => answer(goOn) }
      }

      const holdTrip = () =>
        useTripStore().applyChange({
          seq: 1,
          table: TABLE.trips,
          id: 't1',
          deleted: false,
          row: { name: 'Sommer', status: 'planning' },
        })

      it('hides a discarded change at once and calls the outbox only after the toast went', async () => {
        const { unsent, keys, discard, answer } = await toasting()

        const done = unsent.discard(keys[0]!)
        await flushPromises()

        expect(unsent.entries.value).toEqual([])
        expect(discard).not.toHaveBeenCalled()
        answer(true)
        await done
        expect(discard).toHaveBeenCalledWith(['m1'])
        expect(unsent.entries.value).toEqual([])
        expect(unsent.reading.value).toBe('complete')
      })

      it('puts the change back on undo and discards nothing', async () => {
        const { unsent, keys, discard, answer } = await toasting()

        const done = unsent.discard(keys[0]!)
        answer(false)
        await done

        expect(unsent.entries.value.map((e) => e.key)).toEqual(keys)
        expect(discard).not.toHaveBeenCalled()
      })

      it('keeps the change listed when the outbox could not save the reset', async () => {
        const { unsent, keys, discard, answer, drainTrip } = await toasting()
        discard.mockResolvedValue([])

        const done = unsent.discard(keys[0]!)
        answer(true)
        await done

        expect(unsent.entries.value.map((e) => e.key)).toEqual(keys)
        expect(drainTrip).not.toHaveBeenCalled()
      })

      it('lists the change again when the outbox fails', async () => {
        const { unsent, keys, discard, answer } = await toasting()
        discard.mockRejectedValue(new Error('unreadable'))

        const done = unsent.discard(keys[0]!)
        answer(true)

        await expect(done).rejects.toThrow('unreadable')
        expect(unsent.entries.value.map((e) => e.key)).toEqual(keys)
      })

      it('pulls the partition again after a discard', async () => {
        holdTrip()
        const { unsent, keys, answer, drainTrip, drainMaster } = await toasting([
          mine(),
          mine({ mutation_id: 'm2', id: 'i2' }, { partition: 'master' }),
        ])

        const trip = unsent.discard(keys[0]!)
        answer(true)
        await trip
        expect(drainTrip).toHaveBeenCalledWith('t1')
        expect(drainMaster).not.toHaveBeenCalled()

        const master = unsent.discard(keys[1]!)
        answer(true)
        await master
        expect(drainMaster).toHaveBeenCalledOnce()
      })

      it('does not pull a trip this device does not hold', async () => {
        const { unsent, keys, answer, drainTrip } = await toasting()

        const done = unsent.discard(keys[0]!)
        answer(true)
        await done

        expect(drainTrip).not.toHaveBeenCalled()
        expect(unsent.entries.value).toEqual([])
      })

      it('updates the parked count', async () => {
        const { unsent, keys, answer, setParked, outbox } = await toasting([
          mine(),
          mine({ mutation_id: 'm2', id: 'i2' }),
        ])

        const done = unsent.discard(keys[0]!)
        answer(true)
        await done

        expect(outbox.parkedCount()).toBe(1)
        expect(setParked).toHaveBeenLastCalledWith(1, outbox.lastParkedReason())
        expect(unsent.entries.value.map((e) => e.key)).toEqual([keys[1]])
      })
    })

    describe('all at once', () => {
      it("copies one block per entry, the server's own words last", async () => {
        vi.mocked(copyText).mockResolvedValue(true)
        const { unsent } = await sending([
          mine({ op: 'insert', fields: { name: 'Tent' } }),
          mine(
            { mutation_id: 'm2', id: 'i2', fields: { name: 'Map' } },
            { reason: 'e2e: refused' },
          ),
        ])
        const block = (what: string, at: number, reason: string, raw: string) =>
          [
            what,
            'Trip: A trip this device no longer holds',
            `When: ${unsentWhen(at, fixedClock())}`,
            `Reason: ${reason}`,
            `Server: ${raw}`,
          ].join('\n')
        const [first, second] = unsent.entries.value

        await expect(unsent.copyAll()).resolves.toEqual({ ok: true, count: 2 })

        expect(copyText).toHaveBeenLastCalledWith(
          [
            block('“Tent” added', first!.madeAt, first!.reason, REJECTION_REASON.stillReferenced),
            block('“Map” changed', second!.madeAt, second!.reason, 'e2e: refused'),
          ].join('\n\n'),
        )
      })

      it('answers not ok where the browser refuses the copy', async () => {
        vi.mocked(copyText).mockResolvedValue(false)
        const { unsent } = await sending([mine()])

        await expect(unsent.copyAll()).resolves.toEqual({ ok: false, count: 1 })
      })

      it('sends every sendable change in one requeue call', async () => {
        const { unsent, requeue } = await sending([
          mine(),
          mine({ mutation_id: 'm2', id: 'i2' }),
          mine({ mutation_id: 'm3', id: 'i3' }, { reason: REJECTION_REASON.malformedHlc }),
        ])

        await unsent.resend(unsent.entries.value.filter(sendableInBulk).map((e) => e.key))

        expect(requeue).toHaveBeenCalledExactlyOnceWith(['m1', 'm2'])
      })

      // The card asks to check first; an act on all of them would skip that.
      it('leaves an unconfirmed change out of send all, and copies it', async () => {
        vi.mocked(copyText).mockResolvedValue(true)
        const { unsent } = await sending([mine({}, { reason: PARK_REASON.unconfirmed })])

        expect(unsent.entries.value.filter(sendableInBulk)).toEqual([])
        await expect(unsent.copyAll()).resolves.toEqual({ ok: true, count: 1 })
      })

      it('leaves a change whose Undo stands out of copy and send all, and still counts it', async () => {
        vi.mocked(copyText).mockResolvedValue(true)
        const { unsent, keys, syncStatus } = await sending(
          [mine(), mine({ mutation_id: 'm2', id: 'i2' })],
          { confirmDiscard: () => new Promise<boolean>(() => {}) },
        )

        void unsent.discard(keys[0]!)

        expect(unsent.entries.value.filter(sendableInBulk).map((e) => e.key)).toEqual([keys[1]])
        await expect(unsent.copyAll()).resolves.toEqual({ ok: true, count: 1 })
        expect(syncStatus.parkedCount.value).toBe(2)
      })

      // C3, ADR-031: the refusal resets this device's clock and takes the refused rows back.
      it('counts and later sends changes dated ahead, though each refusal reset the clock and repaired the row', async () => {
        const today = fixedClock()
        const ahead = today + 2 * MAX_CLOCK_AHEAD_MS
        let now = ahead
        const madeAhead = new HLCGenerator(() => ahead, 'abcd1234').next()
        const { unsent, client, hlc, outbox, syncStatus } = await sending(
          [
            mine({ hlc: madeAhead }, { reason: REJECTION_REASON.clockAhead }),
            mine(
              { mutation_id: 'm2', table: TABLE.items, id: 'i2', hlc: madeAhead },
              { partition: 'master', reason: REJECTION_REASON.clockAhead },
            ),
            mine({ mutation_id: 'm3', id: 'i3' }),
          ],
          { now: () => now },
        )
        const sendAll = () =>
          unsent.resend(unsent.entries.value.filter(sendableInBulk).map((e) => e.key))
        const answer = (outcomeOf: (m: Mutation) => object) =>
          client.post.mockImplementation(async (_path, body) => ({
            results: (body as { mutations: Mutation[] }).mutations.map((m) => ({
              mutation_id: m.mutation_id,
              ...outcomeOf(m),
            })),
            pull_hint: { next_cursor: 0 },
          }))
        hlc.next()

        // The device's date is still wrong, so nothing on it says that these are too early.
        answer((m) =>
          m.hlc === madeAhead
            ? { outcome: 'rejected', error: REJECTION_REASON.clockAhead }
            : { outcome: 'applied' },
        )
        client.get.mockImplementation(async (path) => ({
          ...PAGE,
          changes: path.includes('master')
            ? [{ seq: 1, table: TABLE.items, id: 'i2', deleted: true, row: null }]
            : [{ seq: 1, table: TABLE.tripItems, id: 'i1', deleted: true, row: null }],
          next_cursor: 1,
        }))
        await expect(sendAll()).resolves.toEqual({ sent: 1, left: 2 })
        expect(syncStatus.parkedCount.value).toBe(2)

        // Corrected without a reload: new changes are dated today, the old ones wait for their day.
        now = today
        expect(parseHLC(hlc.next()).millis).toBe(today)
        await unsent.refresh()
        expect(unsent.entries.value.map((e) => e.outlook.kind)).toEqual(['notBefore', 'notBefore'])
        await expect(sendAll()).resolves.toEqual({ sent: 0, left: 0 })

        now = ahead - MAX_CLOCK_AHEAD_MS
        answer(() => ({ outcome: 'applied' }))
        await unsent.refresh()
        await expect(sendAll()).resolves.toEqual({ sent: 2, left: 0 })
        expect(syncStatus.parkedCount.value).toBe(0)
        expect(outbox.totalPending()).toBe(0)
      })
    })

    it('sends a change again and drains its partition', async () => {
      const { unsent, keys, requeue, drainTrip, setParked } = await sending([mine()])

      const result = await unsent.resend(keys)

      expect(requeue).toHaveBeenCalledWith(['m1'])
      expect(drainTrip).toHaveBeenCalledWith('t1')
      expect(unsent.entries.value).toEqual([])
      expect(setParked).toHaveBeenLastCalledWith(0, null)
      expect(result).toEqual({ sent: 1, left: 0 })
    })

    it('marks the entry as sending until the answer', async () => {
      let release = () => {}
      const answer = new Promise<void>((resolve) => (release = resolve))
      const { unsent, keys } = await sending([mine()], { drainTrip: () => answer })

      const result = unsent.resend(keys)

      expect(unsent.entries.value[0]!.sending).toBe(true)
      release()
      await result
      expect(unsent.entries.value).toEqual([])
    })

    it('drains the master feed before a trip', async () => {
      const calls: string[] = []
      const { unsent, keys } = await sending(
        [mine(), mine({ mutation_id: 'm2', id: 'i2' }, { partition: 'master' })],
        {
          drainMaster: async () => void calls.push('master'),
          drainTrip: async (id) => void calls.push(id),
        },
      )

      await unsent.resend(keys)

      expect(calls).toEqual(['master', 't1'])
    })

    it('keeps a change the server refused again and stamps the time', async () => {
      const { unsent, keys, client, syncStatus } = await sending([mine()])
      client.post.mockRejectedValue(
        new APIRequestError(422, { code: 'validation', message: 'refused' }),
      )

      const result = await unsent.resend(keys)

      expect(unsent.entries.value).toHaveLength(1)
      expect(unsent.entries.value[0]).toMatchObject({
        sending: false,
        refusedAgainAt: fixedClock(),
      })
      expect(syncStatus.parkedCount.value).toBe(1)
      expect(result).toEqual({ sent: 0, left: 1 })
    })

    it('calls a change the server only knows already neither sent nor refused again', async () => {
      const { unsent, keys, client } = await sending([mine({}, { wholeBatch: true })])
      client.post.mockResolvedValue({ results: [{ mutation_id: 'm1', outcome: 'duplicate' }] })

      const result = await unsent.resend(keys)

      expect(result).toEqual({ sent: 0, left: 1 })
      expect(unsent.entries.value).toMatchObject([
        { refusedAgainAt: null, reason: expect.stringContaining('does not say whether') },
      ])
    })

    it('leaves a change refused again where it stood', async () => {
      const { unsent, keys, client } = await sending([
        mine(),
        mine({ mutation_id: 'm2', id: 'i2' }),
      ])
      client.post.mockRejectedValue(
        new APIRequestError(422, { code: 'validation', message: 'refused' }),
      )

      await unsent.resend([keys[0]!])

      expect(unsent.entries.value.map((e) => e.key)).toEqual(keys)
    })

    it('counts a change that is still queued as neither sent nor left', async () => {
      const { unsent, keys, client } = await sending([mine()])
      client.post.mockRejectedValue(new Error('offline'))

      const result = await unsent.resend(keys)

      expect(unsent.entries.value).toEqual([])
      expect(result).toEqual({ sent: 0, left: 0 })
    })

    describe('two presses that overlap', () => {
      /** A trip's change and a master one, each drained only when the case says so. */
      async function twoInFlight() {
        const gates = { trip: () => {}, master: () => {} }
        const held = {
          trip: new Promise<void>((resolve) => (gates.trip = resolve)),
          master: new Promise<void>((resolve) => (gates.master = resolve)),
        }
        const made = await sending([
          mine(),
          mine({ mutation_id: 'm2', id: 'i2' }, { partition: 'master' }),
          mine({ mutation_id: 'm3', id: 'i3' }),
        ])
        made.drainTrip.mockImplementation(async (id) => {
          await held.trip
          await made.outbox.drain('trip', id).catch(() => {})
        })
        made.drainMaster.mockImplementation(async () => {
          await held.master
          await made.outbox.drain('master', null).catch(() => {})
        })
        const first = made.unsent.resend([made.keys[0]!])
        const second = made.unsent.resend([made.keys[1]!])
        await flushPromises()
        const shown = () => made.unsent.entries.value.map((e) => [e.key, e.sending])
        return { ...made, gates, first, second, shown }
      }

      it('keeps the second on its card while the first is answered, and counts each', async () => {
        const { gates, first, second, shown, keys, unsent } = await twoInFlight()

        gates.trip()
        expect(await first).toEqual({ sent: 1, left: 0 })
        expect(shown()).toEqual([
          [keys[1], true],
          [keys[2], false],
        ])

        gates.master()
        expect(await second).toEqual({ sent: 1, left: 0 })
        expect(shown()).toEqual([[keys[2], false]])
        expect(unsent.reading.value).toBe('complete')
      })

      it('keeps the first on its card while the second is answered, and counts each', async () => {
        const { gates, first, second, shown, keys } = await twoInFlight()

        gates.master()
        expect(await second).toEqual({ sent: 1, left: 0 })
        expect(shown()).toEqual([
          [keys[0], true],
          [keys[2], false],
        ])

        gates.trip()
        expect(await first).toEqual({ sent: 1, left: 0 })
        expect(shown()).toEqual([[keys[2], false]])
      })

      it('keeps both on their cards when the sheet is opened anew meanwhile', async () => {
        const { gates, first, second, shown, keys, unsent } = await twoInFlight()

        await unsent.refresh()

        expect(shown()).toEqual([
          [keys[0], true],
          [keys[1], true],
          [keys[2], false],
        ])
        gates.trip()
        gates.master()
        await Promise.all([first, second])
        expect(shown()).toEqual([[keys[2], false]])
      })

      it('returns the second to its own place when it is refused', async () => {
        const { gates, first, second, shown, keys, client, unsent } = await twoInFlight()

        gates.trip()
        await first
        client.post.mockRejectedValue(
          new APIRequestError(422, { code: 'validation', message: 'refused' }),
        )
        gates.master()

        expect(await second).toEqual({ sent: 0, left: 1 })
        expect(shown()).toEqual([
          [keys[1], false],
          [keys[2], false],
        ])
        expect(unsent.entries.value[0]!.refusedAgainAt).toBe(fixedClock())
      })

      it('counts a change that went although another of its trip is still queued', async () => {
        const { unsent, keys, client } = await sending([
          mine(),
          mine({ mutation_id: 'm2', id: 'i2' }),
        ])
        let answer = () => {}
        client.post.mockImplementationOnce(
          () => new Promise((resolve) => (answer = () => resolve({ results: [] }))),
        )
        const first = unsent.resend([keys[0]!])
        await flushPromises()
        client.post.mockRejectedValue(new Error('offline'))
        const second = unsent.resend([keys[1]!])
        await flushPromises()

        answer()

        expect(await first).toEqual({ sent: 1, left: 0 })
        expect(await second).toEqual({ sent: 0, left: 0 })
      })
    })

    it('does not call a change refused that went while its parked record stayed', async () => {
      const { unsent, keys, store } = await sending([mine()])
      vi.spyOn(store, 'requeue').mockRejectedValue(new Error('quota'))

      const result = await unsent.resend(keys)

      expect(result).toEqual({ sent: 1, left: 0 })
      expect(unsent.entries.value).toEqual([])
      expect(unsent.reading.value).toBe('complete')
      await unsent.refresh()
      expect(unsent.entries.value).toEqual([])
    })

    it('does not count a change the outbox did not take up', async () => {
      const { unsent, keys, requeue } = await sending([mine()])
      requeue.mockResolvedValue([])

      expect(await unsent.resend(keys)).toEqual({ sent: 0, left: 0 })

      expect(unsent.entries.value).toMatchObject([{ key: keys[0], refusedAgainAt: null }])
    })

    it('rejects and lists the change as before where the device cannot read it', async () => {
      const { unsent, keys, store } = await sending([mine()])
      vi.spyOn(store, 'loadParked').mockRejectedValueOnce(new Error('unreadable'))

      await expect(unsent.resend(keys)).rejects.toThrow('unreadable')

      expect(unsent.entries.value).toMatchObject([{ sending: false, refusedAgainAt: null }])
    })

    it('does not requeue an entry it may not send', async () => {
      const { unsent, keys, requeue } = await sending([
        mine({}, { owner: { ...ALICE, subject: 'bob' }, reason: PARK_REASON.otherAccount }),
      ])
      expect(unsent.entries.value[0]!.outlook).toEqual({ kind: 'otherAccount' })

      const result = await unsent.resend(keys)

      expect(requeue).not.toHaveBeenCalled()
      expect(result).toEqual({ sent: 0, left: 0 })
    })

    it('reads again when a change is parked while the list is open', async () => {
      const { unsent, outbox, syncStatus } = await sending([mine()])
      const later = mine({ mutation_id: 'm2', id: 'i2' })
      vi.spyOn(outbox, 'loadParked').mockResolvedValue([mine(), later])

      syncStatus.setParked(2, null)
      expect(unsent.reading.value).toBe('complete')
      await flushPromises()

      expect(unsent.entries.value.map((e) => e.mutationId)).toEqual(['m1', 'm2'])
      expect(unsent.reading.value).toBe('complete')
    })
  })
})
