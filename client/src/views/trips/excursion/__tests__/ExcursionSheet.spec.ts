// @vitest-environment jsdom
/**
 * M27's sheet hands back, for an edit, only the fields its user changed since
 * it opened (FR-31.1, FR-31.3, NFR-4.2a): a rename or a participant another
 * device made while it was open is not written back. Mounted directly: Ionic
 * never presents an overlay under jsdom (`BulkTagSheet.spec.ts`).
 */
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'

import ExcursionSheet from '../ExcursionSheet.vue'
import DateRangeField from '@/components/global/DateRangeField.vue'
import type { Excursion, Traveler } from '@/types/domain'

const EXCURSION = {
  id: 'ex-1',
  trip_id: 't1',
  name: 'Bachalpsee',
  starts_on: '2026-07-14',
  ends_on: '2026-07-14',
} as unknown as Excursion

const TRAVELERS = ['tr-sia', 'tr-leo', 'tr-mia'].map(
  (id) => ({ id, trip_id: 't1', name: id }) as unknown as Traveler,
)

function mountSheet(travelerIds: string[] | null = ['tr-sia'], excursion = EXCURSION) {
  return mount(ExcursionSheet, {
    props: {
      isOpen: true,
      travelers: TRAVELERS,
      excursion,
      travelerIds,
      suitcaseOpen: true,
    },
    global: {
      // The range field's own calendar sheet is its spec's; here only its pick counts.
      stubs: {
        SheetModal: { template: '<div><slot /></div>' },
        SheetHead: true,
        DateRangeField: true,
      },
    },
  })
}

beforeEach(() => setActivePinia(createPinia()))

describe('ExcursionSheet — an edit is what changed since it opened (NFR-4.2a)', () => {
  it('hands back the end day alone after a rename and a participant from elsewhere', async () => {
    const sheet = mountSheet()
    await sheet.setProps({
      excursion: { ...EXCURSION, name: 'Bachalpsee und First' },
      travelerIds: ['tr-sia', 'tr-mia'],
    })
    await sheet.findComponent(DateRangeField).vm.$emit('update', '2026-07-14', '2026-07-15')

    await sheet.find('[data-testid="m27-save"]').trigger('click')

    expect(sheet.emitted('edit')).toEqual([[{ endsOn: '2026-07-15' }]])
    expect(sheet.emitted('save')).toBeUndefined()
  })

  it('hands back the people when the user changed them', async () => {
    const sheet = mountSheet()
    await sheet.findComponent({ name: 'WhoChips' }).vm.$emit('update', ['tr-sia', 'tr-leo'])

    await sheet.find('[data-testid="m27-save"]').trigger('click')

    expect(sheet.emitted('edit')).toEqual([[{ travelerIds: ['tr-sia', 'tr-leo'] }]])
  })

  it('changing the people keeps a participant another device added meanwhile', async () => {
    const sheet = mountSheet()
    await sheet.setProps({ travelerIds: ['tr-sia', 'tr-mia'] })
    await sheet.findComponent({ name: 'WhoChips' }).vm.$emit('update', ['tr-leo'])

    await sheet.find('[data-testid="m27-save"]').trigger('click')

    expect(sheet.emitted('edit')).toEqual([[{ travelerIds: ['tr-mia', 'tr-leo'] }]])
  })

  it('taking off the one person named, after another device chose everybody, names the rest of the trip', async () => {
    const sheet = mountSheet()
    await sheet.setProps({ travelerIds: null })
    await sheet.findComponent({ name: 'WhoChips' }).vm.$emit('update', [])

    await sheet.find('[data-testid="m27-save"]').trigger('click')

    expect(sheet.emitted('edit')).toEqual([[{ travelerIds: ['tr-leo', 'tr-mia'] }]])
  })

  it('narrowing a sheet opened on everybody writes just the people chosen', async () => {
    const sheet = mountSheet(null)
    await sheet.findComponent({ name: 'WhoChips' }).vm.$emit('update', ['tr-sia'])

    await sheet.find('[data-testid="m27-save"]').trigger('click')

    expect(sheet.emitted('edit')).toEqual([[{ travelerIds: ['tr-sia'] }]])
  })

  it('a change that ends up naming the whole trip is everybody', async () => {
    const sheet = mountSheet()
    await sheet.setProps({ travelerIds: ['tr-sia', 'tr-mia'] })
    await sheet.findComponent({ name: 'WhoChips' }).vm.$emit('update', ['tr-sia', 'tr-leo'])

    await sheet.find('[data-testid="m27-save"]').trigger('click')

    expect(sheet.emitted('edit')).toEqual([[{ travelerIds: null }]])
  })
})

describe('ExcursionSheet — a reversed pair two devices left (FR-31.1)', () => {
  const REVERSED = { ...EXCURSION, starts_on: '2026-07-16', ends_on: '2026-07-14' }

  it('shows it in order, and saving it untouched writes nothing', async () => {
    const sheet = mountSheet(['tr-sia'], REVERSED)
    const field = sheet.findComponent(DateRangeField)

    expect([field.props('start'), field.props('end')]).toEqual(['2026-07-14', '2026-07-16'])
    await sheet.find('[data-testid="m27-save"]').trigger('click')

    expect(sheet.emitted('edit')).toEqual([[{}]])
  })

  it('a pair another device put in order meanwhile takes the last day as its end', async () => {
    const sheet = mountSheet(['tr-sia'], REVERSED)
    await sheet.setProps({
      excursion: { ...EXCURSION, starts_on: '2026-07-13', ends_on: '2026-07-15' },
    })
    await sheet.findComponent(DateRangeField).vm.$emit('update', '2026-07-14', '2026-07-18')

    await sheet.find('[data-testid="m27-save"]').trigger('click')

    expect(sheet.emitted('edit')).toEqual([[{ endsOn: '2026-07-18' }]])
  })

  it('a pair another device reversed after the sheet opened takes the last day as its end', async () => {
    const sheet = mountSheet(['tr-sia'], {
      ...EXCURSION,
      starts_on: '2026-07-10',
      ends_on: '2026-07-14',
    })
    await sheet.setProps({ excursion: REVERSED })
    await sheet.findComponent(DateRangeField).vm.$emit('update', '2026-07-10', '2026-07-18')

    await sheet.find('[data-testid="m27-save"]').trigger('click')

    expect(sheet.emitted('edit')).toEqual([[{ endsOn: '2026-07-18' }]])
  })

  it('moving its last day writes that day alone, where it is stored', async () => {
    const sheet = mountSheet(['tr-sia'], REVERSED)
    await sheet.findComponent(DateRangeField).vm.$emit('update', '2026-07-14', '2026-07-18')

    await sheet.find('[data-testid="m27-save"]').trigger('click')

    expect(sheet.emitted('edit')).toEqual([[{ startsOn: '2026-07-18' }]])
  })
})
