// @vitest-environment jsdom
/**
 * M16's task sheet renames a series task on leaving its text field only when
 * its user typed (FR-13.4, NFR-4.2a): a rename another device made while the
 * sheet was open is not written back by a tap in and out.
 */
import { IonInput } from '@ionic/vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import SeriesPage from '../SeriesPage.vue'
import { passedTo } from '@/__tests__/ionInput'
import { TABLE } from '@/api/tables'
import { tripScreenStub } from '@/composables/shared/__tests__/tripScreenStub'
import { ORCHESTRATOR } from '@/composables/shared/useOrchestrator'
import { useMasterStore } from '@/stores/masterStore'

vi.mock('vue-router', async () => ({
  ...(await vi.importActual<object>('vue-router')),
  useRoute: () => ({ path: '/series/s1' }),
}))

const orchestratorFake = {
  ...tripScreenStub(),
  identity: {
    fetchUsers: vi.fn(async () => []),
    fetchMe: vi.fn(async () => null),
  },
  names: { seriesNameCollision: vi.fn(() => null) },
  series: {
    updateDestinationTask: vi.fn(),
    addDestinationTask: vi.fn(),
    offerSeriesTasks: vi.fn(() => null),
  },
}

function seed(task: string) {
  useMasterStore().applyChanges([
    { seq: 1, table: TABLE.tripSeries, id: 's1', deleted: false, row: { name: 'Engadin' } },
    {
      seq: 2,
      table: TABLE.destinationProfiles,
      id: 'dp-1',
      deleted: false,
      row: { series_id: 's1', notes: null },
    },
    {
      seq: 3,
      table: TABLE.destinationTasks,
      id: 'dt-1',
      deleted: false,
      row: { profile_id: 'dp-1', task, lead_days: 14, assignee_user_id: null },
    },
  ] as never)
}

const taskText = (w: VueWrapper) =>
  w.findAllComponents(IonInput).find((c) => c.attributes('data-testid') === 'm16-task-sheet-text')!

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
})

describe('M16 — a series task’s text (FR-13.4, NFR-4.2a)', () => {
  it('a tap in and out of the text after a rename from elsewhere writes nothing and shows the new text', async () => {
    seed('Skipass bestellen')
    const page = mount(SeriesPage, {
      props: { seriesId: 's1' },
      global: {
        provide: { [ORCHESTRATOR]: orchestratorFake },
        stubs: { SheetModal: { template: '<div><slot /></div>' }, SheetHead: true },
      },
    })
    await flushPromises()
    await page.get('[data-testid="m16-task-row"]').trigger('click')

    seed('Skipass online bestellen')
    taskText(page).vm.$emit('ionBlur')
    await flushPromises()

    expect(orchestratorFake.series.updateDestinationTask).not.toHaveBeenCalled()
    expect(passedTo(taskText(page), 'value')).toBe('Skipass online bestellen')
  })

  it('a typed text renames the task on leaving the field', async () => {
    seed('Skipass bestellen')
    const page = mount(SeriesPage, {
      props: { seriesId: 's1' },
      global: {
        provide: { [ORCHESTRATOR]: orchestratorFake },
        stubs: { SheetModal: { template: '<div><slot /></div>' }, SheetHead: true },
      },
    })
    await flushPromises()
    await page.get('[data-testid="m16-task-row"]').trigger('click')

    taskText(page).vm.$emit('ionInput', { detail: { value: 'Skipass abholen' } })
    taskText(page).vm.$emit('ionBlur')

    expect(orchestratorFake.series.updateDestinationTask).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'dt-1' }),
      { task: 'Skipass abholen' },
    )
  })
})
