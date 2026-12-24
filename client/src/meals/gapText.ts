import { formatDate, t } from '@/i18n'
import { localDay, shortDueDay } from '@/lib/taskDueText'

/** A run of free days in words: one day, or its first and last. */
export function gapText(run: readonly string[]): string {
  const first = run[0]!
  const last = run[run.length - 1]!
  return run.length === 1
    ? t('meals.gapOne', { day: shortDueDay(first) })
    : t('meals.gapMany', { from: shortWeekday(first), to: shortDueDay(last) })
}

function shortWeekday(day: string): string {
  return formatDate(localDay(day), { weekday: 'short' })
}
