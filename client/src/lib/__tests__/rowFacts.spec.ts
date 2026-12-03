// @vitest-environment jsdom
/**
 * U-2. M4's list and M5's sheet say these five sentences from the same
 * fields, and the cases below are the rule both read, including the two
 * places two transcriptions drift apart — a row with no readable timestamp,
 * and where the responsible person is appended.
 *
 * jsdom because the catalogue reads `localStorage` for the locale.
 */
import { describe, it, expect, beforeEach } from 'vitest'

import { setLocale, t } from '@/i18n'
import {
  boughtStampText,
  lockNoteText,
  nameFrom,
  packedStampText,
  packingRecordText,
  packNoteText,
  responsibleNote,
  skippedNote,
  stampText,
} from '@/lib/rowFacts'
import { relativeStamp } from '@/domain/stamp'
import type { ItemDependency, TripItem } from '@/types/domain'

const NOW = new Date('2026-03-01T18:00:00')

const directory = [
  { user_id: 'u-andy', display_name: 'Andy' },
  { user_id: 'u-nina', display_name: 'Nina' },
]
const nameOf = (userId: string | null) => nameFrom(directory, userId)

function row(overrides: Partial<TripItem> = {}): TripItem {
  return {
    id: 'ti-1',
    name: 'Zahnbürste',
    state: 'packed',
    packed_at: null,
    packed_by_user_id: null,
    packer_user_id: null,
    source_item_id: null,
    ...overrides,
  } as TripItem
}

beforeEach(() => setLocale('en'))

describe('nameFrom', () => {
  it('names a known user', () => {
    expect(nameFrom(directory, 'u-nina')).toBe('Nina')
  })

  it('returns null for nobody, so a line says less rather than something untrue', () => {
    expect(nameFrom(directory, null)).toBeNull()
    expect(nameFrom(directory, 'u-stranger')).toBeNull()
  })
})

describe('stampText', () => {
  it('words today as a word, and keeps the time absolute', () => {
    const stamp = relativeStamp('2026-03-01T14:32:00', NOW, 'en')
    expect(stampText(stamp)).toBe(`today ${stamp!.time}`)
  })

  it('words yesterday as a word', () => {
    expect(stampText(relativeStamp('2026-02-28T23:50:00', NOW, 'en'))).toMatch(/^yesterday /)
  })

  it('falls back to the date once the day cannot be named', () => {
    expect(stampText(relativeStamp('2026-02-20T09:00:00', NOW, 'en'))).toMatch(/Feb/)
  })

  it('is empty where there is no stamp, so a caller can still name the person', () => {
    expect(stampText(null)).toBe('')
  })
})

describe('packedStampText (FR-25.17)', () => {
  it('names who packed it and when', () => {
    const text = packedStampText(
      row({ packed_at: '2026-03-01T14:32:00', packed_by_user_id: 'u-andy' }),
      nameOf,
      NOW,
    )
    // The device's region writes the 24-hour clock (the specs run in Zurich).
    expect(text).toBe('packed by Andy · today 14:32')
  })

  it('states the act without a who where the packer cannot be named', () => {
    const text = packedStampText(row({ packed_at: '2026-03-01T14:32:00' }), nameOf, NOW)
    expect(text).toBe('packed · today 14:32')
  })

  it('names the packer even when the timestamp is missing', () => {
    expect(packedStampText(row({ packed_by_user_id: 'u-nina' }), nameOf, NOW)).toBe(
      'packed by Nina · ',
    )
  })

  it('says nothing where the row knows neither who nor when', () => {
    // The state badge has already said the row is packed; an empty
    // "packed · " under it is noise.
    expect(packedStampText(row(), nameOf, NOW)).toBeNull()
    expect(packedStampText(row({ packed_at: 'not-a-date' }), nameOf, NOW)).toBeNull()
  })
})

describe('responsibleNote (FR-25.19)', () => {
  it('names the assignee where it is somebody other than the packer', () => {
    const text = responsibleNote(
      row({ packer_user_id: 'u-nina', packed_by_user_id: 'u-andy' }),
      nameOf,
    )
    expect(text).toBe('assigned to Nina')
  })

  it('says nothing where the assignee packed it themselves', () => {
    expect(
      responsibleNote(row({ packer_user_id: 'u-andy', packed_by_user_id: 'u-andy' }), nameOf),
    ).toBeNull()
  })

  it('says nothing where the row was never assigned', () => {
    expect(responsibleNote(row({ packed_by_user_id: 'u-andy' }), nameOf)).toBeNull()
  })

  it('says nothing where the assignee cannot be named', () => {
    expect(responsibleNote(row({ packer_user_id: 'u-gone' }), nameOf)).toBeNull()
  })
})

describe('packingRecordText (FR-25.17/25.19)', () => {
  it('joins the stamp and the responsible person with a dot', () => {
    const text = packingRecordText(
      row({
        packed_at: '2026-03-01T14:32:00',
        packed_by_user_id: 'u-andy',
        packer_user_id: 'u-nina',
      }),
      nameOf,
      NOW,
    )
    expect(text).toMatch(/^packed by Andy · .+ · assigned to Nina$/)
  })

  it('is the stamp alone where the packer was the one responsible', () => {
    const facts = row({ packed_by_user_id: 'u-andy', packer_user_id: 'u-andy' })
    expect(packingRecordText(facts, nameOf, NOW)).toBe(packedStampText(facts, nameOf, NOW))
  })

  it('says nothing for a row with no stamp, whoever was responsible', () => {
    expect(packingRecordText(row({ packer_user_id: 'u-nina' }), nameOf, NOW)).toBeNull()
  })
})

describe('lockNoteText (G-3)', () => {
  it('names the holder rather than only wearing a padlock', () => {
    expect(lockNoteText('u-nina', nameOf)).toBe('Nina is packing this right now')
  })

  it('still says the row is held when the holder cannot be named', () => {
    expect(lockNoteText('u-gone', nameOf)).toBe('Somebody is packing this right now')
  })

  it('says nothing where nobody holds the row', () => {
    expect(lockNoteText(null, nameOf)).toBeNull()
  })
})

describe('skippedNote (FR-5.5/20.2)', () => {
  const dependencies: ItemDependency[] = [
    { id: 'dep-1', item_id: 'mi-drone', depends_on_item_id: 'mi-battery' } as ItemDependency,
  ]
  const drone = row({
    id: 'ti-drone',
    name: 'Drohne',
    state: 'skipped',
    source_item_id: 'mi-drone',
  })
  const battery = row({
    id: 'ti-battery',
    name: 'Akku',
    state: 'skipped',
    source_item_id: 'mi-battery',
  })

  it('names the decision a co-skipped row came along with', () => {
    // The drone depends on the battery, so leaving the battery behind is
    // what took the drone along — the drone is the row that owes a reason.
    expect(skippedNote(drone, [drone, battery], dependencies)).toBe(
      'skipped: “Akku” is not on this trip',
    )
  })

  it('says only that a row was skipped on its own account', () => {
    expect(skippedNote(battery, [drone, battery], dependencies)).toBe('Deliberately skipped')
  })

  it('says a skipped row the plan forgot was forgotten, not left behind on purpose (FR-5.11)', () => {
    const forgotten = row({ name: 'Sonnencreme', state: 'skipped', flag_missing: true })

    expect(skippedNote(forgotten, [forgotten], [])).toBe('Forgotten to pack')
  })

  it('says nothing about a row that is not skipped', () => {
    expect(skippedNote(row({ state: 'packed' }), [], dependencies)).toBeNull()
  })
})

describe('boughtStampText (FR-30.4)', () => {
  const at = '2026-03-01T14:32:00'

  it('names who bought it and when', () => {
    expect(boughtStampText(at, 'u-nina', nameOf, NOW)).toBe('bought by Nina · today 14:32')
  })

  it('states the purchase without a who where the buyer cannot be named', () => {
    expect(boughtStampText(at, null, nameOf, NOW)).toBe('bought · today 14:32')
    expect(boughtStampText(at, 'u-gone', nameOf, NOW)).toBe('bought · today 14:32')
  })

  it('says nothing where the purchase knows neither who nor when', () => {
    expect(boughtStampText(null, null, nameOf, NOW)).toBeNull()
    expect(boughtStampText(undefined, undefined, nameOf, NOW)).toBeNull()
  })

  it('says only the time where a heading above already names the day (FR-30.15)', () => {
    const opts = { withDay: false }
    expect(boughtStampText(at, 'u-nina', nameOf, NOW, opts)).toBe('bought by Nina · 14:32')
    expect(boughtStampText(at, null, nameOf, NOW, opts)).toBe('bought · 14:32')
  })
})

describe('packNoteText (FR-25.33)', () => {
  it('quotes the note the way the row reads it', () => {
    expect(packNoteText('Jeans')).toBe(t('packing.packNoteQuoted', { note: 'Jeans' }))
  })

  it.each([null, undefined])('says nothing for a row without a note (%s)', (note) => {
    expect(packNoteText(note)).toBeNull()
  })
})
