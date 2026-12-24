/** The parked records the device would not move (Sync-API §5.1), as a queued change is replaced. */
import { describe, expect, it, vi } from 'vitest'

import type { Mutation } from '@/api/types'
import { MemoryOutboxStore } from '@/__tests__/fakes'
import { UnmovedRecords } from '../unmovedRecords'

const change = (id: string): Mutation => ({
  mutation_id: id,
  op: 'insert',
  table: 'trips',
  id: 'trip-1',
  fields: {},
  hlc: '0000000001000-0000-abcd1234',
})

describe('UnmovedRecords', () => {
  it('keeps hiding the record when its change is replaced, and drops it with the new one', async () => {
    const parked = { partition: 'master', mutation: change('m1'), reason: 'refused', at: 1 }
    const store = new MemoryOutboxStore([], [parked])
    const unmoved = new UnmovedRecords()
    vi.spyOn(store, 'requeue').mockRejectedValueOnce(new Error('quota'))
    await expect(unmoved.move(store, 'm1', 'master', change('m2'))).rejects.toThrow('quota')

    await unmoved.replace(store, 'm2', 'master', change('m3'))
    expect(unmoved.current(store.parked)).toEqual([])

    await unmoved.forget(store, ['m3'])
    expect(store.parked).toEqual([])
  })
})
