/**
 * M11 container CRUD (FR-10.1): full-row mutations on the trip
 * partition; deleting a container unassigns its items first — the DB
 * has a plain FK from trip_items.container_id, so a dangling reference
 * would reject the delete.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

import { useSyncOrchestrator } from '@/composables/useSyncOrchestrator'
import { useTripStore } from '@/stores/tripStore'
import { installHarness } from '@/__tests__/harness'
import { fixedMutations, fixedClock } from '@/__tests__/fixedClock'

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  const harness = installHarness()
  harness.mockDrain()
  fetchMock = harness.fetch
})

describe('container mutations', () => {
  const mutations = fixedMutations()

  it('addContainer builds a complete containers insert', () => {
    const { mutation } = mutations.addContainer('t1', 'Left Pannier', {
      carrierTravelerId: 'trav-1',
      maxWeightGrams: 12000,
    })

    expect(mutation.op).toBe('insert')
    expect(mutation.table).toBe('containers')
    expect(mutation.fields).toMatchObject({
      trip_id: 't1',
      name: 'Left Pannier',
      carrier_traveler_id: 'trav-1',
      max_weight_grams: 12000,
      paired_container_id: null,
    })
  })

  it('updateContainer carries only the changed fields', () => {
    const mutation = mutations.updateContainer('c1', { paired_container_id: 'c2' })

    expect(mutation.op).toBe('upsert')
    expect(mutation.fields).toEqual({ paired_container_id: 'c2' })
  })
})

describe('orchestrator container actions', () => {
  it('creates, updates, and pairs containers optimistically', () => {
    const orch = useSyncOrchestrator({
      baseUrl: 'http://localhost',
      getToken: () => null,
      now: fixedClock,
    })
    const tripStore = useTripStore()

    const id = orch.containers.addContainer('t1', 'Left Pannier', { maxWeightGrams: 12000 })
    const pairId = orch.containers.addContainer('t1', 'Right Pannier', {})
    expect(tripStore.getContainers('t1')).toHaveLength(2)

    orch.containers.updateContainer(tripStore.getContainers('t1')[0]!, {
      paired_container_id: pairId,
    })
    const updated = tripStore.getContainers('t1').find((c) => c.id === id)
    expect(updated?.paired_container_id).toBe(pairId)
    expect(updated?.max_weight_grams).toBe(12000)
  })

  it('deleteContainer unassigns its items before deleting (FK order)', async () => {
    const orch = useSyncOrchestrator({
      baseUrl: 'http://localhost',
      getToken: () => null,
      now: fixedClock,
    })
    const tripStore = useTripStore()
    const containerId = orch.containers.addContainer('t1', 'Roof Box', {})
    tripStore.applyChange({
      seq: 0,
      table: 'trip_items',
      id: 'ti1',
      deleted: false,
      row: {
        trip_id: 't1',
        name: 'Zelt',
        quantity: 1,
        packed_count: 0,
        state: 'open',
        mode: 'pack',
        container_id: containerId,
      },
    })

    orch.containers.deleteContainer('t1', containerId)

    expect(tripStore.getContainers('t1')).toHaveLength(0)
    expect(tripStore.getItems('t1')[0]!.container_id).toBeNull()

    // Both mutations land in one push batch: unassign before delete.
    interface WireMutation {
      table: string
      op: string
    }
    await vi.waitFor(() => {
      const batch = deleteBatch(fetchMock)
      expect(batch).not.toBeNull()
    })
    const batch = deleteBatch(fetchMock)!
    const unassignIdx = batch.findIndex((m) => m.table === 'trip_items' && m.op === 'upsert')
    const deleteIdx = batch.findIndex((m) => m.table === 'containers' && m.op === 'delete')
    expect(unassignIdx).toBeGreaterThanOrEqual(0)
    expect(deleteIdx).toBeGreaterThan(unassignIdx)

    function deleteBatch(mock: ReturnType<typeof vi.fn>): WireMutation[] | null {
      for (const call of mock.mock.calls) {
        const init = call[1] as RequestInit | undefined
        if (!init?.body) continue
        const parsed = JSON.parse(String(init.body)) as { mutations?: WireMutation[] }
        if (parsed.mutations?.some((m) => m.table === 'containers' && m.op === 'delete')) {
          return parsed.mutations
        }
      }
      return null
    }
  })
})
