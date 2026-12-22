/** A master push that something in front of the instance keeps refusing: what a trip still does meanwhile (ADR-059). */
import { beforeEach, describe, expect, it } from 'vitest'

import { useSyncOrchestrator } from '../useSyncOrchestrator'
import { TABLE } from '@/api/tables'
import type { Mutation, PullChange } from '@/api/types'
import { MemoryOutboxStore } from '@/__tests__/fakes'
import { fixedClock } from '@/__tests__/fixedClock'
import { installHarness } from '@/__tests__/harness'
import { useTripStore } from '@/stores/tripStore'

const TRIP = 'trip-1'
const ROW = 'ti-1'
const MASTER_PUSH = 'POST /api/v1/master/sync'
const TRIP_PUSH = `POST /api/v1/trips/${TRIP}/sync`
const TRIP_PULL = `GET /api/v1/trips/${TRIP}/sync`

/** Every sync request that left the device, in order. */
let requests: string[]
/** Whether the proxy still answers a master push itself. */
let proxyRefuses: boolean
/** The mutation ids the server took. */
let received: string[]

const queued = (id: string, table: Mutation['table'], row: string, fields: object): Mutation => ({
  mutation_id: id,
  op: 'upsert',
  table,
  id: row,
  fields: { ...fields },
  hlc: '0000000001000-0000-abcd1234',
})

/** The trip row as a whole snapshot, which is what a pull carries. */
const tripRow = (name: string, quantity: number): PullChange => ({
  seq: 5,
  table: TABLE.tripItems,
  id: ROW,
  deleted: false,
  row: { trip_id: TRIP, name, quantity, packed_count: 0, state: 'open', mode: 'pack' },
})

/** The instance behind the proxy, where somebody else raised the row's quantity to 3. */
function answer(url: string, init?: RequestInit): Response {
  const path = new URL(url).pathname
  if (!path.endsWith('/sync')) return new Response('{}', { status: 200 })
  const request = `${init?.method ?? 'GET'} ${path}`
  requests.push(request)
  if (request === MASTER_PUSH && proxyRefuses) return new Response('<html></html>', { status: 413 })
  if (init?.method === 'POST') {
    const { mutations } = JSON.parse(String(init.body)) as { mutations: Mutation[] }
    received.push(...mutations.map((m) => m.mutation_id))
    const results = mutations.map((m) => ({ mutation_id: m.mutation_id, outcome: 'applied' }))
    return new Response(JSON.stringify({ results, pull_hint: { next_cursor: 5 } }))
  }
  const changes =
    request === TRIP_PULL
      ? [tripRow(received.includes('trip-edit') ? 'Wool socks' : 'Socks', 3)]
      : []
  return new Response(JSON.stringify({ changes, next_cursor: 5, has_more: false }))
}

beforeEach(() => {
  requests = []
  received = []
  proxyRefuses = true
  installHarness().fetch.mockImplementation((url: string, init?: RequestInit) =>
    Promise.resolve(answer(url, init)),
  )
})

describe('a trip behind a stalled master push (ADR-059)', () => {
  it('neither pushes nor pulls, since the pulled row would replace the unsent edit, and sends each edit once afterwards', async () => {
    const store = new MemoryOutboxStore([
      { partition: 'master', mutation: queued('master-edit', TABLE.items, 'i-1', { name: 'Hat' }) },
      {
        partition: `trip:${TRIP}`,
        mutation: queued('trip-edit', TABLE.tripItems, ROW, { trip_id: TRIP, name: 'Wool socks' }),
      },
    ])
    const orch = useSyncOrchestrator({
      baseUrl: 'http://localhost',
      getToken: () => null,
      outboxStore: store,
      now: fixedClock,
    })
    const trips = useTripStore()
    trips.applyChanges([tripRow('Wool socks', 1)])

    await orch.connect()
    await orch.drainTrip(TRIP)

    expect(trips.getItems(TRIP).map((i) => i.name)).toEqual(['Wool socks'])
    expect(new Set(requests)).toEqual(new Set([MASTER_PUSH]))
    expect(store.pending.map((p) => p.mutation.mutation_id)).toEqual(['master-edit', 'trip-edit'])
    expect(store.parked).toEqual([])

    proxyRefuses = false
    requests = []
    await orch.drainAll([TRIP])

    expect(received).toEqual(['master-edit', 'trip-edit'])
    expect(requests.filter((r) => r.startsWith('POST'))).toEqual([MASTER_PUSH, TRIP_PUSH])
    expect(trips.getItems(TRIP).map((i) => [i.name, i.quantity])).toEqual([['Wool socks', 3]])
    expect(store.pending).toEqual([])
  })
})
