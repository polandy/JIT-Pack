/**
 * FR-2.5c — whether a traveller's document lasts for a trip.
 *
 * Only the expiry day is known: no number, no photo, no kind of document.
 * The return day is the measure, and the six months after it are the reserve
 * some countries ask for.
 */
import { dayNumber } from './shared/calendar'

/** Months a document should still run after the return day. */
const RESERVE_MONTHS = 6

/** What there is to say about a document; `null` when there is nothing. */
export type DocumentStanding = 'expired' | 'expiring' | null

/**
 * `months` after `day`, ending on the target month's last day where that month
 * is shorter: six months after 31 August is the end of February.
 */
function monthsAfter(day: string, months: number): string {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number)
  const lastOfTarget = new Date(Date.UTC(year, month + months, 0))
  lastOfTarget.setUTCDate(Math.min(date, lastOfTarget.getUTCDate()))
  return lastOfTarget.toISOString().slice(0, 10)
}

/**
 * The standing of each traveller's document for a trip that returns on
 * `returnDate`, in the order the expiry days are given. `expired` ends before
 * the return day, `expiring` runs from the return day to less than six months
 * after it. A missing or unreadable day on either side says nothing.
 */
export function documentStandings(
  returnDate: string,
  validUntil: readonly (string | undefined)[],
): DocumentStanding[] {
  if (dayNumber(returnDate) === null) return validUntil.map(() => null)
  const reserveEnd = monthsAfter(returnDate, RESERVE_MONTHS)
  return validUntil.map((day) => {
    if (day === undefined || dayNumber(day) === null) return null
    if (day < returnDate) return 'expired'
    return day < reserveEnd ? 'expiring' : null
  })
}
