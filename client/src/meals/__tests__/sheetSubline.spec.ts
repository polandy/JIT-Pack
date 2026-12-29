/** The meal sheet's line under its title (M31): which day of the trip, or that it is none. */
import { describe, expect, it } from 'vitest'

import { t } from '@/i18n'
import { shortDueDay } from '@/lib/taskDueText'
import { sheetSubline } from '../sheetSubline'

const DAYS = ['2026-10-12', '2026-10-13', '2026-10-14']

describe('sheetSubline', () => {
  it('counts the day within the trip', () => {
    expect(sheetSubline('2026-10-13', null, DAYS)).toBe(
      t('meals.sheetSub', { day: shortDueDay('2026-10-13'), n: 2, total: 3 }),
    )
  })

  it('names the day a meal is moved away from, inside the trip or not', () => {
    expect(sheetSubline('2026-10-14', '2026-10-01', DAYS)).toBe(
      t('meals.sheetSubMoved', {
        from: shortDueDay('2026-10-01'),
        day: shortDueDay('2026-10-14'),
        n: 3,
        total: 3,
      }),
    )
  })

  it('says a day the trip does not have is outside it, never day 0', () => {
    expect(sheetSubline('2026-10-20', null, DAYS)).toBe(
      `${shortDueDay('2026-10-20')} · ${t('meals.outside')}`,
    )
  })
})
