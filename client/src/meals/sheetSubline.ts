import { t } from '@/i18n'
import { shortDueDay } from '@/lib/taskDueText'

/** The meal sheet's day under its title: which one of the trip, where it moves from, or that it is outside. */
export function sheetSubline(
  day: string,
  movedFrom: string | null,
  days: readonly string[],
): string {
  const n = days.indexOf(day) + 1
  if (n === 0) return `${shortDueDay(day)} · ${t('meals.outside')}`
  const words = { day: shortDueDay(day), n, total: days.length }
  return movedFrom
    ? t('meals.sheetSubMoved', { ...words, from: shortDueDay(movedFrom) })
    : t('meals.sheetSub', words)
}
