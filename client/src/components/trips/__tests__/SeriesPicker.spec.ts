// @vitest-environment jsdom
/**
 * FR-13.1 — the series select keeps its open list still. Ionic mirrors the
 * select's options into the open popover by position, so an option that moves
 * is a different choice under the finger already on its way to it.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'

import { TABLE } from '@/api/tables'
import { useMasterStore } from '@/stores/masterStore'
import SeriesPicker, { NEW_SERIES } from '../SeriesPicker.vue'

function series(id: string, name: string, deleted = false) {
  useMasterStore().applyChange({ seq: 0, table: TABLE.tripSeries, id, deleted, row: { name } })
}

function mountPicker() {
  const wrapper = mount(SeriesPicker, {
    props: { choice: '', newName: '', taken: null, testid: 'series' },
  })
  const select = () => wrapper.get('[data-testid="series"]')
  const options = () => wrapper.findAllComponents({ name: 'IonSelectOption' })
  const values = () => options().map((o) => o.props('value'))
  const disabled = () =>
    options()
      .filter((o) => o.props('disabled') === true)
      .map((o) => o.props('value'))
  const pick = (value: string) => select().trigger('ionChange', { detail: { value } })
  return { wrapper, select, options, values, disabled, pick }
}

describe('SeriesPicker — the open list stands still (FR-13.1)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    series('elba', 'Elba')
  })

  it('adds a series that arrives while the list is open below every option on show', async () => {
    const { select, values } = mountPicker()
    await select().trigger('click')

    series('samedan', 'Samedan')
    await nextTick()

    expect(values()).toEqual(['', 'elba', NEW_SERIES, 'samedan'])
  })

  it('keeps the place of a series that is removed while the list is open', async () => {
    const { select, values } = mountPicker()
    await select().trigger('click')

    series('elba', 'Elba', true)
    await nextTick()

    expect(values()).toEqual(['', 'elba', NEW_SERIES])
  })

  it('keeps the place of a series that arrived and is removed again while the list is open', async () => {
    const { select, values, disabled } = mountPicker()
    await select().trigger('click')
    series('carl', 'Carl')
    series('dora', 'Dora')
    await nextTick()

    series('carl', 'Carl', true)
    await nextTick()

    expect(values()).toEqual(['', 'elba', NEW_SERIES, 'carl', 'dora'])
    expect(disabled()).toEqual(['carl'])
  })

  it('offers only the series that exists when a removed one had the same name', async () => {
    const { wrapper, select, values, disabled, pick } = mountPicker()
    await select().trigger('click')
    series('elba', 'Elba', true)
    series('elba-2', 'Elba')
    await nextTick()

    expect(values()).toEqual(['', 'elba', NEW_SERIES, 'elba-2'])
    expect(disabled()).toEqual(['elba'])
    await pick('elba-2')
    expect(wrapper.emitted('pick')).toEqual([['elba-2']])
  })

  it('refuses a pick of a removed series and shows the standing choice again', async () => {
    const { wrapper, select, pick } = mountPicker()
    await select().trigger('click')
    series('elba', 'Elba', true)

    // What Ionic does on a tap: the select takes the value, then says so.
    const element = select().element as HTMLIonSelectElement
    element.value = 'elba'
    await pick('elba')

    expect(wrapper.emitted('pick')).toBeUndefined()
    expect(element.value).toBe('')
  })

  it('replaces the option of a series that changed, which is all Ionic hears of', async () => {
    const { select, options } = mountPicker()
    await select().trigger('click')
    const before = options()[1]!.element

    series('elba', 'Elba 2027')
    await nextTick()

    expect(options()[1]!.element).not.toBe(before)
    expect(options()[1]!.text()).toBe('Elba 2027')
  })

  it('lists every series above "New series" again once the list is closed', async () => {
    const { select, values } = mountPicker()
    await select().trigger('click')
    series('samedan', 'Samedan')

    await select().trigger('ionDismiss')

    expect(values()).toEqual(['', 'elba', 'samedan', NEW_SERIES])
  })
})
