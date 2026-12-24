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
  const values = () =>
    wrapper.findAllComponents({ name: 'IonSelectOption' }).map((o) => o.props('value'))
  return { select, values }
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

  it('lists every series above "New series" again once the list is closed', async () => {
    const { select, values } = mountPicker()
    await select().trigger('click')
    series('samedan', 'Samedan')

    await select().trigger('ionDismiss')

    expect(values()).toEqual(['', 'elba', 'samedan', NEW_SERIES])
  })
})
