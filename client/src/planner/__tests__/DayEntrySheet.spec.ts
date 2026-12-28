// @vitest-environment jsdom
/**
 * The day entry's sheet sends whom it is for only when the user changed it,
 * with the choice it opened with (FR-29.15, NFR-4.2a): a person another device
 * named while it was open is not taken off by a save of the note. Mounted
 * directly: Ionic never presents an overlay under jsdom (`BulkTagSheet.spec.ts`).
 */
import { IonInput } from '@ionic/vue'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'

import DayEntrySheet from '../DayEntrySheet.vue'
import type { DayEntryFields } from '../actions'
import type { DayEntry } from '../types'
import type { Traveler } from '@/types/domain'

const ENTRY = {
  id: 'de-1',
  trip_id: 't1',
  on_date: '2026-07-15',
  title: 'Coiffeur',
  note: null,
  at_time: '10:30',
  kind: 'note',
  legs: null,
  link: null,
  excursion_id: null,
} as unknown as DayEntry

const TRAVELERS = ['tr-sia', 'tr-leo', 'tr-mia'].map(
  (id) => ({ id, trip_id: 't1', name: id }) as unknown as Traveler,
)

function mountSheet() {
  return mount(DayEntrySheet, {
    props: {
      open: true,
      entry: ENTRY,
      day: '2026-07-15',
      dayText: 'Mi., 15. Juli',
      pool: [],
      travelers: TRAVELERS,
      travelerIds: ['tr-sia'],
      pageLinks: null,
    },
    global: {
      stubs: {
        SheetModal: { template: '<div><slot /></div>' },
        SheetHead: true,
        EntryPreparationList: true,
      },
    },
  })
}

const note = (sheet: ReturnType<typeof mountSheet>) =>
  sheet.findAllComponents(IonInput).find((c) => c.attributes('data-testid') === 'day-entry-note')!

beforeEach(() => setActivePinia(createPinia()))

describe('DayEntrySheet — whom it is for, as it opened (FR-29.15, NFR-4.2a)', () => {
  it('sends no choice of people when the user changed only the note', async () => {
    const sheet = mountSheet()
    await sheet.setProps({ travelerIds: ['tr-sia', 'tr-mia'] })
    note(sheet).vm.$emit('update:modelValue', 'Termin bestätigt')

    await sheet.find('[data-testid="day-entry-save"]').trigger('click')

    const [fields] = sheet.emitted('save')![0] as [DayEntryFields]
    expect(fields.note).toBe('Termin bestätigt')
    expect(fields).not.toHaveProperty('travelerIds')
  })

  it('sends a changed choice with the one it opened with', async () => {
    const sheet = mountSheet()
    await sheet.findComponent({ name: 'WhoChips' }).vm.$emit('update', ['tr-sia', 'tr-leo'])

    await sheet.find('[data-testid="day-entry-save"]').trigger('click')

    const [fields] = sheet.emitted('save')![0] as [DayEntryFields]
    expect(fields).toMatchObject({
      travelerIds: ['tr-sia', 'tr-leo'],
      openedTravelerIds: ['tr-sia'],
    })
  })
})
