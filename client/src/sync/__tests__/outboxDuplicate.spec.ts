/**
 * What the client makes of `duplicate` (Sync-API §5.1): the answer does not say
 * whether the first push was taken or refused, so only the pulled row can.
 */
import { beforeEach, describe, expect, it } from 'vitest'

import { SyncOutbox } from '../outbox'
import { HLCGenerator } from '@/sync/hlc'
import { PARK_REASON } from '@/sync/parkReasons'
import type { Mutation, MutationResult, PullChange } from '@/api/types'
import { fakeApiClient, MemoryOutboxStore, type FakeApiClient } from '@/__tests__/fakes'
import { fixedClock } from '@/__tests__/fixedClock'

const at = (n: number) => `000000000${n}000-0000-abcd1234`

function change(id: string, over: Partial<Mutation> = {}): Mutation {
  return {
    mutation_id: id,
    op: 'upsert',
    table: 'trip_items',
    id: 'i1',
    fields: { quantity: 3 },
    hlc: at(2),
    ...over,
  }
}

const row = (fields: Record<string, unknown>, id = 'i1'): PullChange => ({
  seq: 1,
  table: 'trip_items',
  id,
  deleted: false,
  row: { id, ...fields },
})
const gone = (): PullChange => ({ ...row({}), deleted: true, row: null })

describe('SyncOutbox answered `duplicate`', () => {
  let client: FakeApiClient
  let store: MemoryOutboxStore
  let outbox: SyncOutbox

  beforeEach(() => {
    client = fakeApiClient()
    store = new MemoryOutboxStore()
    outbox = new SyncOutbox(client, new HLCGenerator(fixedClock, 'abcd1234'), () => {}, {
      store,
      now: fixedClock,
    })
  })

  const page = (changes: PullChange[], next_cursor = 1, has_more = false) => ({
    changes,
    next_cursor,
    has_more,
  })

  /** The first push's answer is lost; the second is answered as given, `duplicate` by default. */
  async function sendTwice(
    mutations: Mutation[],
    pulled: PullChange[],
    answers: Record<string, Partial<MutationResult>> = {},
  ) {
    client.post.mockRejectedValueOnce(new Error('answer lost'))
    client.post.mockResolvedValue({
      results: mutations.map(({ mutation_id }) => ({
        mutation_id,
        outcome: 'duplicate',
        ...answers[mutation_id],
      })),
      pull_hint: { next_cursor: 0 },
    })
    client.get.mockResolvedValue(page(pulled))
    for (const m of mutations) outbox.enqueue('trip', 't1', m)
    await expect(outbox.drain('trip', 't1')).rejects.toThrow('answer lost')
    await outbox.drain('trip', 't1')
    await outbox.whenPersisted()
  }

  const setAside = () => store.parked.map((p) => [p.mutation.mutation_id, p.reason])

  it.each<[string, Partial<Mutation>, PullChange[]]>([
    ['an edit whose row came back as it was', {}, [row({ quantity: 1, updated_hlc: at(1) })]],
    ['an edit another device may have overwritten', {}, [row({ quantity: 1, updated_hlc: at(5) })]],
    ['a new row the server does not hold', { op: 'insert' }, [gone()]],
    ['a delete whose row came back', { op: 'delete', fields: undefined }, [row({})]],
    ['an edit whose row was not pulled', {}, []],
  ])('sets aside %s, instead of taking it as applied', async (_case, over, pulled) => {
    await sendTwice([change('m1', over)], pulled)

    expect(setAside()).toEqual([['m1', PARK_REASON.unconfirmed]])
    expect(outbox.parkedCount()).toBe(1)
    expect(outbox.totalPending()).toBe(0)
  })

  it.each<[string, Partial<Mutation>, PullChange[]]>([
    ['the row carries its clock', {}, [row({ quantity: 3, updated_hlc: at(2) })]],
    ['a newer row carries its values', {}, [row({ quantity: 3, updated_hlc: at(5) })]],
    [
      'the row carries its flag as a number',
      { fields: { is_task: true } },
      [row({ is_task: 1, updated_hlc: at(5) })],
    ],
    [
      'the new row is there, whatever another device has written to it since',
      { op: 'insert' },
      [row({ quantity: 1, updated_hlc: at(5) })],
    ],
    ['the deleted row is gone', { op: 'delete', fields: undefined }, [gone()]],
    ['the deleted row was not there to pull', { op: 'delete', fields: undefined }, []],
    [
      'the deleted item was retired (FR-24.3)',
      { op: 'delete', fields: undefined },
      [row({ retired_at: '2026-01-01T00:00:00Z' })],
    ],
  ])('takes a change as applied when %s', async (_case, over, pulled) => {
    await sendTwice([change('m1', over)], pulled)

    expect(setAside()).toEqual([])
    expect(outbox.totalPending()).toBe(0)
  })

  it('takes one as applied that the server recorded as merged', async () => {
    const conflicts = [{ field: 'quantity', losing_value: 3, winning_value: 5 }]
    await sendTwice([change('m1')], [row({ quantity: 5, updated_hlc: at(5) })], {
      m1: { conflicts },
    })

    expect(setAside()).toEqual([])
  })

  it('takes a new row as applied that an earlier pull had brought', async () => {
    client.get.mockResolvedValue(page([row({ quantity: 1, updated_hlc: at(5) })]))
    await outbox.drain('trip', 't1')

    await sendTwice([change('m1', { op: 'insert' })], [])

    expect(setAside()).toEqual([])
    expect(outbox.totalPending()).toBe(0)
  })

  it('does not miss a value that a later change of this device replaced', async () => {
    const later = change('m2', { fields: { quantity: 4 }, hlc: at(3) })
    await sendTwice([change('m1'), later], [row({ quantity: 4, updated_hlc: at(3) })])

    expect(setAside()).toEqual([])
  })

  it.each<[string, Partial<Mutation>, Partial<Mutation>, PullChange]>([
    ['an edit before a delete', {}, { op: 'delete', fields: undefined }, gone()],
    [
      'a delete before the row was made again',
      { op: 'delete', fields: undefined },
      { op: 'insert' },
      row({ quantity: 3, updated_hlc: at(3) }),
    ],
  ])('does not list %s', async (_case, first, second, pulled) => {
    await sendTwice([change('m1', first), change('m2', { ...second, hlc: at(3) })], [pulled])

    expect(setAside()).toEqual([])
    expect(outbox.totalPending()).toBe(0)
  })

  it('keeps the change queued until the pull has answered', async () => {
    outbox.enqueue('trip', 't1', change('m1'))
    client.post.mockResolvedValue({ results: [{ mutation_id: 'm1', outcome: 'duplicate' }] })
    client.get.mockRejectedValueOnce(new Error('offline'))

    await expect(outbox.drain('trip', 't1')).rejects.toThrow('offline')

    expect(outbox.pendingCount('trip', 't1')).toBe(1)
    client.get.mockResolvedValue(page([row({ quantity: 3, updated_hlc: at(2) })]))
    await outbox.drain('trip', 't1')
    expect(outbox.pendingCount('trip', 't1')).toBe(0)
    expect(outbox.parkedCount()).toBe(0)
  })

  it('judges a row on the page that brought it, though a later page fails', async () => {
    outbox.enqueue('trip', 't1', change('m1'))
    client.post.mockResolvedValue({ results: [{ mutation_id: 'm1', outcome: 'duplicate' }] })
    client.get
      .mockResolvedValueOnce(page([row({ quantity: 3, updated_hlc: at(2) })], 1, true))
      .mockRejectedValueOnce(new Error('offline'))

    await expect(outbox.drain('trip', 't1')).rejects.toThrow('offline')

    expect(outbox.pendingCount('trip', 't1')).toBe(0)
    expect(outbox.parkedCount()).toBe(0)
  })

  it('sends it under a new id when the person asks, since the old one is only a duplicate', async () => {
    await sendTwice([change('m1')], [row({ quantity: 1, updated_hlc: at(1) })])

    await outbox.requeue(['m1'])
    client.post.mockResolvedValue({ results: [] })
    await outbox.drain('trip', 't1')

    const { mutations } = client.post.mock.lastCall![1] as { mutations: Mutation[] }
    expect(mutations).toEqual([{ ...change('m1'), mutation_id: expect.not.stringMatching('^m1$') }])
  })
})
