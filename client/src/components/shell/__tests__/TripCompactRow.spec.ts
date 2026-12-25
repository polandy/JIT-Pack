// @vitest-environment jsdom
/** The app bar's compact row on a scrolled trip view (ADR-116). */
import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

import TripCompactRow from '../TripCompactRow.vue'
import { newTripFrame, type TripFrame } from '@/composables/shared/useTripFrame'
import type { TripViewEntry } from '@/lib/tripViews'

const switched: string[] = []
vi.mock('@/composables/shared/useTripViewSwitch', () => ({
  useTripViewSwitch: () => (view: TripViewEntry) => switched.push(view.id),
}))

beforeEach(() => switched.splice(0))

const SheetModal = {
  name: 'SheetModal',
  props: ['isOpen'],
  emits: ['dismiss'],
  template: '<div v-if="isOpen"><slot /></div>',
}
const TripViewNav = { name: 'TripViewNav', emits: ['choose'], template: '<nav />' }

function mountRow(over: Partial<TripFrame> = {}) {
  const frame = Object.assign(newTripFrame(), { compact: true }, over)
  const wrapper = mount(TripCompactRow, {
    props: { frame, name: 'Tasks', tripId: 't1', current: 'tasks' },
    global: { stubs: { SheetModal, TripViewNav, SheetHead: true } },
  })
  return { frame, wrapper }
}
const NAME = '[data-testid="trip-compact-name"]'
const FIGURE = '[data-testid="trip-compact-figure"]'

describe('TripCompactRow', () => {
  it('says the view’s name and its figure, and what the name does', () => {
    const { wrapper } = mountRow({ figure: '7 open' })

    expect(wrapper.get(NAME).text()).toContain('Tasks')
    expect(wrapper.get(FIGURE).text()).toBe('7 open')
    expect(wrapper.get(NAME).attributes('aria-label')).toBe('Tasks, 7 open, Switch view')
    expect(wrapper.get(NAME).attributes('aria-haspopup')).toBe('dialog')
  })

  it('stands for the head only once that has gone', async () => {
    const { frame, wrapper } = mountRow({ compact: false })
    expect(wrapper.get(NAME).classes()).not.toContain('shown')

    frame.compact = true
    await nextTick()
    expect(wrapper.get(NAME).classes()).toContain('shown')
  })

  it('draws no second line for a view without a figure, and keeps it for one still loading', () => {
    expect(mountRow().wrapper.find(FIGURE).exists()).toBe(false)
    expect(mountRow({ figure: '' }).wrapper.find(FIGURE).exists()).toBe(true)
  })

  it('draws the progress line only where the view has one', () => {
    const LINE = '[data-testid="trip-compact-progress"]'
    expect(mountRow().wrapper.find(LINE).exists()).toBe(false)
    expect(mountRow({ progress: 38 }).wrapper.get(LINE).attributes('style')).toContain('38%')
  })

  it('gives the name’s place to an open search field', async () => {
    const update = vi.fn()
    const close = vi.fn()
    const search = {
      action: 'm4-search',
      testid: 'field',
      placeholder: '',
      term: 'Ze',
      update,
      close,
    }
    const { wrapper } = mountRow({ search })

    expect(wrapper.find(NAME).exists()).toBe(false)
    const field = wrapper.get<HTMLInputElement>('[data-testid="field"]')
    expect(field.element.value).toBe('Ze')
    await field.setValue('Zelt')
    expect(update).toHaveBeenCalledWith('Zelt')
    await wrapper.get('[data-testid="search-close"]').trigger('click')
    expect(close).toHaveBeenCalledOnce()
  })

  it('switches the view once the sheet is gone, and not before', async () => {
    const { wrapper } = mountRow()
    await wrapper.get(NAME).trigger('click')

    wrapper.getComponent(TripViewNav).vm.$emit('choose', { id: 'notes' })
    await nextTick()
    expect(switched).toEqual([])

    wrapper.getComponent(SheetModal).vm.$emit('dismiss')
    expect(switched).toEqual(['notes'])
  })

  it('stays where it is when the sheet is closed without a choice', async () => {
    const { wrapper } = mountRow()
    await wrapper.get(NAME).trigger('click')
    wrapper.getComponent(SheetModal).vm.$emit('dismiss')

    expect(switched).toEqual([])
  })
})
