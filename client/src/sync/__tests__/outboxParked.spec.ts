/**
 * The two acts on a change the outbox parked (G-2, Sync-API §5.1): send it
 * again, or discard it.
 */
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it } from 'vitest'

import { SyncOutbox } from '../outbox'
import type { PartitionState } from '../outboxOptions'
import { APIRequestError } from '@/sync/apiClient'
import { HLCGenerator } from '@/sync/hlc'
import type { OutboxOwner, ParkedMutation } from '@/sync/outboxStore'
import { PARK_REASON } from '@/sync/parkReasons'
import { REJECTION_REASON } from '@/sync/rejectionReasons'
import type { Mutation, PullChange, PullResponse, PushResponse } from '@/api/types'
import { fakeApiClient, MemoryOutboxStore, type FakeApiClient } from '@/__tests__/fakes'
import { fixedClock } from '@/__tests__/fixedClock'

const ALICE: OutboxOwner = { origin: 'https://jitpack.example.com', subject: 'alice' }
const BOB: OutboxOwner = { ...ALICE, subject: 'bob' }

function mutation(id: string, overrides: Partial<Mutation> = {}): Mutation {
  return {
    mutation_id: id,
    op: 'upsert',
    table: 'trip_items',
    id: 'i1',
    fields: { quantity: 3 },
    hlc: '0000000001000-0000-abcd1234',
    ...overrides,
  }
}

function parked(
  id: string,
  reason: string,
  overrides: Partial<ParkedMutation> = {},
): ParkedMutation {
  return { partition: 'trip:t1', mutation: mutation(id), reason, at: 1, owner: ALICE, ...overrides }
}

function page(changes: PullChange[], next = 9): PullResponse {
  return { changes, next_cursor: next, has_more: false }
}

function row(id: string): PullChange {
  return { seq: 1, table: 'trip_items', id, deleted: false, row: { id, trip_id: 't1' } }
}

describe('SyncOutbox parked changes', () => {
  let client: FakeApiClient
  let store: MemoryOutboxStore
  let delivered: PullChange[]
  let states: PartitionState[]
  let account: OutboxOwner

  /** Answers whether a partition's state was kept, as the row cache does. */
  let keep: () => Promise<boolean>

  function makeOutbox() {
    return new SyncOutbox(
      client,
      new HLCGenerator(fixedClock, 'abcd1234'),
      (changes) => delivered.push(...changes),
      {
        store,
        now: fixedClock,
        owner: () => account,
        onPulled: (_partition, state) => {
          states.push(state)
          return keep()
        },
      },
    )
  }

  async function restored(...entries: ParkedMutation[]) {
    store = new MemoryOutboxStore([], entries)
    const outbox = makeOutbox()
    await outbox.restore()
    return outbox
  }

  const sentIds = () =>
    client.post.mock.calls.flatMap(([, body]) =>
      (body as { mutations: Mutation[] }).mutations.map((m) => m.mutation_id),
    )

  beforeEach(() => {
    client = fakeApiClient()
    client.get.mockResolvedValue(page([], 0))
    client.post.mockResolvedValue({
      results: [],
      pull_hint: { next_cursor: 0 },
    } satisfies PushResponse)
    store = new MemoryOutboxStore()
    delivered = []
    states = []
    account = ALICE
    keep = () => Promise.resolve(true)
  })

  describe('send again', () => {
    it('moves a refused batch back to its queue and sends it', async () => {
      const outbox = makeOutbox()
      client.post.mockRejectedValueOnce(
        new APIRequestError(422, { code: 'validation', message: 'batch refused' }),
      )
      outbox.enqueue('trip', 't1', mutation('m1'))
      await outbox.drain('trip', 't1')
      expect(outbox.parkedCount()).toBe(1)

      const partitions = await outbox.requeue(['m1'])

      expect(partitions).toEqual([{ type: 'trip', id: 't1' }])
      expect(outbox.pendingCount('trip', 't1')).toBe(1)
      expect(outbox.parkedCount()).toBe(0)
      expect(outbox.lastParkedReason()).toBeNull()
      await outbox.whenPersisted()
      expect(store.parked).toEqual([])
      const [queued] = store.pending

      await outbox.drain('trip', 't1')
      expect(sentIds()).toEqual(['m1', queued!.mutation.mutation_id])
      expect(outbox.pendingCount('trip', 't1')).toBe(0)
    })

    // P-5: the server memoized the refusal, so the old id would be answered
    // `duplicate` and the change dropped without ever being applied.
    it('gives a change the server recorded as refused a new mutation id', async () => {
      const outbox = await restored(parked('m1', REJECTION_REASON.stillReferenced))

      await outbox.requeue(['m1'])
      await outbox.drain('trip', 't1')

      expect(sentIds()).toHaveLength(1)
      expect(sentIds()[0]).not.toBe('m1')
      expect(client.post.mock.calls[0]![1]).toMatchObject({
        mutations: [{ fields: { quantity: 3 }, hlc: mutation('m1').hlc }],
      })
    })

    it.each([REJECTION_REASON.clockAhead, REJECTION_REASON.malformedHlc])(
      'keeps the mutation id of a %s refusal, which the server never records',
      async (reason) => {
        const outbox = await restored(parked('m1', reason))

        await outbox.requeue(['m1'])
        await outbox.drain('trip', 't1')

        expect(sentIds()).toEqual(['m1'])
      },
    )

    // Records of 0.32.2 do not say whether the change or its whole batch was refused. Under the
    // old id nothing is applied twice, and a recorded refusal shows as a `duplicate`.
    it('sends a change with its old id where the record does not say what was refused', async () => {
      const outbox = await restored(parked('m1', 'batch refused'))
      client.post.mockResolvedValue({ results: [{ mutation_id: 'm1', outcome: 'duplicate' }] })

      await outbox.requeue(['m1'])
      await outbox.drain('trip', 't1')
      await outbox.whenPersisted()

      expect(sentIds()).toEqual(['m1'])
      expect(store.parked.map((p) => p.reason)).toEqual([PARK_REASON.unconfirmed])
    })

    it('records that the change itself was refused, and not its batch', async () => {
      const outbox = makeOutbox()
      client.post.mockResolvedValueOnce({
        results: [{ mutation_id: 'm1', outcome: 'rejected', error: 'quota_exceeded' }],
      })
      outbox.enqueue('trip', 't1', mutation('m1'))
      await outbox.drain('trip', 't1')
      await outbox.whenPersisted()

      expect(store.parked).toMatchObject([{ reason: 'quota_exceeded', wholeBatch: false }])
    })

    // A server newer than this build may have recorded it, and would answer `duplicate`.
    it('gives a change refused for a reason this build does not know a new id', async () => {
      const outbox = await restored(parked('m1', 'quota_exceeded', { wholeBatch: false }))

      await outbox.requeue(['m1'])
      await outbox.drain('trip', 't1')

      expect(sentIds()).toHaveLength(1)
      expect(sentIds()[0]).not.toBe('m1')
    })

    it('takes several at once in their order, the master feed first', async () => {
      const outbox = await restored(
        parked('m1', REJECTION_REASON.clockAhead),
        parked('m2', REJECTION_REASON.clockAhead, { partition: 'master' }),
        parked('m3', REJECTION_REASON.clockAhead),
      )

      const partitions = await outbox.requeue(['m1', 'm2', 'm3'])

      expect(partitions).toEqual([
        { type: 'master', id: null },
        { type: 'trip', id: 't1' },
      ])
      await outbox.drain('trip', 't1')
      expect(sentIds()).toEqual(['m1', 'm3'])
    })

    it('queues a change once when asked twice at the same time', async () => {
      const outbox = await restored(parked('m1', 'refused'))

      await Promise.all([outbox.requeue(['m1']), outbox.requeue(['m1'])])

      expect(outbox.pendingCount('trip', 't1')).toBe(1)
    })

    it("never sends one account's change under another (C2)", async () => {
      const outbox = await restored(
        parked('m1', PARK_REASON.otherAccount, { owner: BOB }),
        parked('m2', 'refused', { owner: BOB }),
      )
      const entries = await outbox.loadParked()

      expect(entries.map((e) => outbox.canRequeue(e))).toEqual([false, false])
      expect(await outbox.requeue(['m1', 'm2'])).toEqual([])
      expect(outbox.totalPending()).toBe(0)
      expect(outbox.parkedCount()).toBe(2)
    })

    it('lets the account that made a set-aside change send it again (C2)', async () => {
      const outbox = await restored(parked('m1', PARK_REASON.otherAccount))
      const [entry] = await outbox.loadParked()

      expect(outbox.canRequeue(entry!)).toBe(true)
      expect(await outbox.requeue(['m1'])).toEqual([{ type: 'trip', id: 't1' }])
      await outbox.drain('trip', 't1')

      expect(client.post).toHaveBeenCalledTimes(1)
      expect(sentIds()).toEqual(['m1'])
      expect(outbox.parkedCount()).toBe(0)
    })

    // The server may have applied the first push; only its id is recognised (P-5).
    it('keeps the id of a set-aside change whose first answer was lost (P-5)', async () => {
      const first = makeOutbox()
      client.post.mockRejectedValueOnce(new Error('answer lost'))
      first.enqueue('trip', 't1', mutation('m1'))
      await expect(first.drain('trip', 't1')).rejects.toThrow('answer lost')
      await first.whenPersisted()

      account = BOB
      const asBob = makeOutbox()
      await asBob.restore()
      await asBob.whenPersisted()
      expect(asBob.lastParkedReason()).toBe(PARK_REASON.otherAccount)

      account = ALICE
      const again = makeOutbox()
      await again.restore()
      await again.requeue(['m1'])
      await again.drain('trip', 't1')

      expect(sentIds()).toEqual(['m1', 'm1'])
    })

    it('never sends a set-aside change that carries no owner stamp', async () => {
      const outbox = await restored(parked('m1', PARK_REASON.otherAccount, { owner: undefined }))
      const [entry] = await outbox.loadParked()

      expect(outbox.canRequeue(entry!)).toBe(false)
      account = { ...ALICE, subject: null }
      expect(outbox.canRequeue(entry!)).toBe(false)
      expect(await outbox.requeue(['m1'])).toEqual([])
    })

    it('keeps a set-aside change parked while nobody is logged in', async () => {
      account = { ...ALICE, subject: null }
      const outbox = await restored(parked('m1', PARK_REASON.otherAccount))
      const [entry] = await outbox.loadParked()

      expect(outbox.canRequeue(entry!)).toBe(false)
      expect(outbox.parkedCount()).toBe(1)
    })

    // Parked before records carried their owner: nobody can say whose it is.
    it('keeps a change with no owner stamp parked while an account is known (C2)', async () => {
      const outbox = await restored(parked('m1', 'refused', { owner: undefined }))
      const [entry] = await outbox.loadParked()

      expect(outbox.canRequeue(entry!)).toBe(false)
      expect(await outbox.requeue(['m1'])).toEqual([])
      await outbox.drain('trip', 't1')

      expect(client.post).not.toHaveBeenCalled()
      expect(outbox.parkedCount()).toBe(1)
      expect((await outbox.loadParked()).map((e) => e.mutation.mutation_id)).toEqual(['m1'])
    })

    it('sends a change with no owner stamp where no account exists', async () => {
      account = { ...ALICE, subject: null }
      const outbox = await restored(parked('m1', 'refused', { owner: undefined }))

      await outbox.requeue(['m1'])

      expect(outbox.pendingCount('trip', 't1')).toBe(1)
    })

    describe('where the device refuses to move the parked record', () => {
      const refusedMove = async (reason: string) => {
        const outbox = await restored(parked('m1', reason))
        store.requeue = () => Promise.reject(new Error('quota'))
        await outbox.requeue(['m1'])
        return outbox
      }

      it('lists the change no longer, and drops the record once the change went', async () => {
        const outbox = await refusedMove(REJECTION_REASON.stillReferenced)

        expect(await outbox.loadParked()).toEqual([])
        expect(store.parked).toHaveLength(1)

        await outbox.drain('trip', 't1')
        await outbox.whenPersisted()

        expect(store.parked).toEqual([])
      })

      it.each([
        ['under a new id', REJECTION_REASON.stillReferenced],
        ['under its old id', PARK_REASON.otherAccount],
      ])('lists a change refused again %s once', async (_, reason) => {
        const outbox = await refusedMove(reason)
        client.post.mockImplementation((_path, body) =>
          Promise.resolve({
            results: (body as { mutations: Mutation[] }).mutations.map((m) => ({
              mutation_id: m.mutation_id,
              outcome: 'rejected',
              error: REJECTION_REASON.notAuthorized,
            })),
          }),
        )

        await outbox.drain('trip', 't1')
        await outbox.whenPersisted()

        const listed = await outbox.loadParked()
        expect(listed.at(-1)!.reason).toBe(REJECTION_REASON.notAuthorized)
        expect(listed).toHaveLength(outbox.parkedCount())
      })
    })

    it('remembers whose change it parked', async () => {
      const outbox = makeOutbox()
      client.post.mockRejectedValueOnce(
        new APIRequestError(422, { code: 'validation', message: 'batch refused' }),
      )
      outbox.enqueue('trip', 't1', mutation('m1'))
      await outbox.drain('trip', 't1')

      account = BOB

      expect(await outbox.requeue(['m1'])).toEqual([])
    })
  })

  describe('discard', () => {
    it('forgets the change without sending it', async () => {
      const outbox = await restored(
        parked('m1', REJECTION_REASON.rowDeleted),
        parked('m2', REJECTION_REASON.stillReferenced),
      )

      const partitions = await outbox.discard(['m2'])
      await outbox.drain('trip', 't1')

      expect(partitions).toEqual([{ type: 'trip', id: 't1' }])
      expect(store.parked.map((p) => p.mutation.mutation_id)).toEqual(['m1'])
      expect(outbox.parkedCount()).toBe(1)
      expect(outbox.lastParkedReason()).toBe(REJECTION_REASON.rowDeleted)
      expect(client.post).not.toHaveBeenCalled()
    })

    it('lets another account discard a change it may not send', async () => {
      const outbox = await restored(parked('m1', PARK_REASON.otherAccount, { owner: BOB }))

      expect(await outbox.discard(['m1'])).toEqual([{ type: 'trip', id: 't1' }])
      await outbox.whenPersisted()

      expect(store.parked).toEqual([])
      expect(client.post).not.toHaveBeenCalled()
    })

    async function syncedThenDiscarded(entry: ParkedMutation) {
      const outbox = await restored(entry)
      client.get.mockResolvedValueOnce(page([row('i1'), row('i2')]))
      await outbox.drain('trip', 't1')
      delivered = []
      return outbox
    }

    it('takes the row from the server again on the next pull', async () => {
      const outbox = await syncedThenDiscarded(parked('m1', 'refused'))

      await outbox.discard(['m1'])
      client.get.mockResolvedValueOnce(page([row('i1'), row('i2')]))
      await outbox.drain('trip', 't1')

      expect(client.get).toHaveBeenLastCalledWith(
        '/api/v1/trips/t1/sync',
        expect.objectContaining({ cursor: '0' }),
      )
      expect(delivered).toEqual([row('i1'), row('i2')])
    })

    it('drops a row only the discarded change had created', async () => {
      const outbox = await syncedThenDiscarded(
        parked('m1', 'refused', { mutation: mutation('m1', { op: 'insert', id: 'new' }) }),
      )

      await outbox.discard(['m1'])
      client.get.mockResolvedValueOnce(page([row('i1'), row('i2')]))
      await outbox.drain('trip', 't1')

      expect(delivered.filter((c) => c.deleted).map((c) => c.id)).toEqual(['new'])
    })

    it('still repairs after the app was closed before that pull', async () => {
      const outbox = await syncedThenDiscarded(
        parked('m1', 'refused', { mutation: mutation('m1', { op: 'insert', id: 'new' }) }),
      )
      await outbox.discard(['m1'])

      const next = makeOutbox()
      next.seed({ type: 'trip', id: 't1' }, states.at(-1)!)
      client.get.mockResolvedValueOnce(page([row('i1'), row('i2')]))
      await next.drain('trip', 't1')

      expect(delivered.filter((c) => c.deleted).map((c) => c.id)).toEqual(['new'])
    })

    it('keeps the reason of a change parked while the discard waited', async () => {
      const outbox = await restored(parked('m1', 'refused'))
      let refuse!: (err: unknown) => void
      const asked = new Promise<void>((resolve) => {
        client.post.mockImplementationOnce(() => {
          resolve()
          return new Promise<PushResponse>((_, reject) => (refuse = reject))
        })
      })
      outbox.enqueue('trip', 't1', mutation('m2'))
      const running = outbox.drain('trip', 't1')
      await asked

      const discarding = outbox.discard(['m1'])
      await flushPromises()
      refuse(new APIRequestError(422, { code: 'validation', message: 'second refusal' }))
      await Promise.all([running, discarding])

      expect(outbox.parkedCount()).toBe(1)
      expect(outbox.lastParkedReason()).toBe('second refusal')
    })

    it('starts over a replay that was interrupted before the discard', async () => {
      const outbox = await syncedThenDiscarded(parked('m1', 'refused'))
      client.get
        .mockRejectedValueOnce(
          new APIRequestError(410, { code: 'cursor_expired', message: 'gone' }),
        )
        .mockResolvedValueOnce({ changes: [row('i2')], next_cursor: 4, has_more: true })
        .mockRejectedValueOnce(new Error('offline'))
      await expect(outbox.drain('trip', 't1')).rejects.toThrow('offline')

      await outbox.discard(['m1'])
      client.get.mockResolvedValueOnce(page([row('i1')]))
      await outbox.drain('trip', 't1')

      // i2 was carried by the abandoned replay only, so the new one drops it.
      expect(delivered.filter((c) => c.deleted).map((c) => c.id)).toEqual(['i2'])
    })

    it('keeps the parked change until the reset cursor is saved', async () => {
      const outbox = await syncedThenDiscarded(parked('m1', 'refused'))
      let saved!: (kept: boolean) => void
      keep = () => new Promise<boolean>((resolve) => (saved = resolve))

      const discarding = outbox.discard(['m1'])
      await flushPromises()
      expect(states.at(-1)!.cursor).toBe(0)
      expect(store.parked).toHaveLength(1)

      saved(true)
      await discarding

      expect(store.parked).toEqual([])
    })

    it('keeps the parked change when the reset cursor cannot be saved', async () => {
      const outbox = await syncedThenDiscarded(parked('m1', 'refused'))
      keep = () => Promise.resolve(false)

      expect(await outbox.discard(['m1'])).toEqual([])
      await outbox.whenPersisted()

      expect(store.parked.map((p) => p.mutation.mutation_id)).toEqual(['m1'])
      expect(outbox.parkedCount()).toBe(1)
      expect(outbox.lastParkedReason()).toBe('refused')
    })

    it('waits out a running drain, whose cursor would undo the repair', async () => {
      const outbox = await syncedThenDiscarded(parked('m1', 'refused'))
      let answer!: (p: PullResponse) => void
      const asked = new Promise<void>((resolve) => {
        client.get.mockImplementationOnce(() => {
          resolve()
          return new Promise<PullResponse>((r) => (answer = r))
        })
      })
      const running = outbox.drain('trip', 't1')
      await asked

      const discarding = outbox.discard(['m1'])
      // Lets the discard get as far as it can while the pull is unanswered.
      await flushPromises()
      answer(page([], 12))
      await Promise.all([running, discarding])

      expect(outbox.getCursor('trip', 't1')).toBe(0)
    })
  })
})
