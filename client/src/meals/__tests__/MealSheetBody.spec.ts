// @vitest-environment jsdom
/**
 * The meal sheet saves against the ingredients it opened with (NFR-4.2a): one
 * another device adds while it is open is not taken for one the user removed.
 * Mounted over the real orchestrator, so the save is the write it pushes.
 */
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it } from 'vitest'

import { installHarness, type Harness } from '@/__tests__/harness'
import { fixedClock } from '@/__tests__/fixedClock'
import { TABLE } from '@/api/tables'
import { ORCHESTRATOR } from '@/composables/shared/useOrchestrator'
import { useSyncOrchestrator } from '@/composables/useSyncOrchestrator'
import MealSheetBody from '../MealSheetBody.vue'
import { createMealActions } from '../actions'
import { mealFeatureStore, useMealStore } from '../store'

let harness: Harness

beforeEach(() => {
  harness = installHarness()
  globalThis.indexedDB = new IDBFactory()
})

describe('MealSheetBody — the ingredients it opened with (NFR-4.2a)', () => {
  it('a save leaves an ingredient another device added while the sheet was open', async () => {
    const orch = useSyncOrchestrator({
      baseUrl: 'http://localhost',
      getToken: () => null,
      features: [mealFeatureStore()],
      now: fixedClock,
    })
    harness.mockDrain()
    const mealStore = useMealStore()
    const id = createMealActions(orch.moduleHost, mealStore).saveMeal(
      't1',
      null,
      {
        day: '2026-10-12',
        slot: 'dinner',
        title: 'Risotto',
        kind: 'cook',
        time: null,
        note: null,
        place: null,
        cookUserId: null,
        excursionId: null,
      },
      [{ id: null, name: 'Reis', amount: null, list: 'buy_local', bought: false, fresh: null }],
    )!
    await orch.drainTrip('t1')
    harness.mockDrain()
    const sheet = mount(MealSheetBody, {
      props: { request: { tripId: 't1', mealId: id } },
      global: { provide: { [ORCHESTRATOR]: orch }, stubs: { SheetHead: true } },
    })
    mealStore.applyChanges([
      {
        seq: 60,
        table: TABLE.mealIngredients,
        id: 'ing-parmesan',
        deleted: false,
        row: {
          trip_id: 't1',
          meal_id: id,
          name: 'Parmesan',
          amount: null,
          list: 'buy_local',
          position: 1,
          bought: 0,
          bought_at: null,
          bought_by_user_id: null,
          shopping_position: null,
          fresh: null,
        },
      },
    ] as never)

    await sheet.find('[data-testid="meal-save"]').trigger('click')
    await flushPromises()
    await orch.drainTrip('t1')

    expect(
      mealStore
        .ingredientsOf(id)
        .map((ing) => ing.name)
        .sort(),
    ).toEqual(['Parmesan', 'Reis'])
    expect(harness.pushedMutations().slice(2)).toEqual([])
  })
})
