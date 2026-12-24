/**
 * FR-2.9: a trip as an iCalendar (RFC 5545) document — the trip's days and
 * its dated open tasks, for a calendar the app knows nothing of.
 *
 * A snapshot the person imports, not a feed (§3.26 stays parked). Every
 * `UID` is the row's id, so importing the file again updates the events in a
 * calendar that honours it instead of doubling them.
 */
import { addDays } from './shared/calendar'
import type { TripTask } from './tripTasks'
import { TASK_STATE_OPEN } from '@/types/domain'

/** What a calendar says of a trip; both dates, or there is no file to write. */
export interface CalendarTrip {
  id: string
  name: string
  start_date: string
  end_date: string
}

/** What a calendar says of a task. */
export type CalendarTask = Pick<
  TripTask,
  'id' | 'body' | 'task_state' | 'item' | 'due_date' | 'due_time'
>

/** The longest content line RFC 5545 allows, in octets, the break not counted. */
const MAX_LINE_OCTETS = 75
const LINE_BREAK = '\r\n'
const UID_DOMAIN = 'jitpack'
const PRODUCT_ID = '-//JIT-Pack//Trip calendar//EN'

/** `TEXT` escaping (RFC 5545 §3.3.11): the backslash first, or it escapes the escapes. */
function escapeText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n')
}

function utf8Octets(char: string): number {
  const code = char.codePointAt(0)!
  if (code < 0x80) return 1
  if (code < 0x800) return 2
  return code < 0x10000 ? 3 : 4
}

/**
 * Breaks a content line at {@link MAX_LINE_OCTETS}; a continuation opens with
 * a space, which counts. Walked by code point, so no character is cut.
 */
function fold(line: string): string {
  let folded = ''
  let octets = 0
  for (const char of line) {
    const size = utf8Octets(char)
    if (octets + size > MAX_LINE_OCTETS) {
      folded += `${LINE_BREAK} `
      octets = 1
    }
    folded += char
    octets += size
  }
  return folded
}

/** `YYYY-MM-DD` as iCalendar's `YYYYMMDD`. */
function dateValue(day: string): string {
  return day.replace(/-/g, '')
}

/** All-day from `first` through `last`; `DTEND` is exclusive. */
function allDay(first: string, last: string): string[] {
  return [
    `DTSTART;VALUE=DATE:${dateValue(first)}`,
    `DTEND;VALUE=DATE:${dateValue(addDays(last, 1))}`,
  ]
}

/** A day and `HH:MM` with no zone: that hour wherever the calendar is read (FR-7.18). */
function floatingStart(day: string, time: string): string[] {
  return [`DTSTART:${dateValue(day)}T${time.slice(0, 5).replace(':', '')}00`]
}

function event(id: string, stamp: string, when: string[], summary: string): string[] {
  return [
    'BEGIN:VEVENT',
    `UID:${id}@${UID_DOMAIN}`,
    `DTSTAMP:${stamp}`,
    ...when,
    `SUMMARY:${escapeText(summary)}`,
    'END:VEVENT',
  ]
}

/**
 * The `.ics` text of one trip. `tasks` is the trip's task list as
 * `tripTasks` resolves it, so a due day that hangs on an anchor (ADR-108) is
 * already a day; done and undated ones are left out. `stamp` is when the file
 * is written.
 */
export function tripCalendar(
  trip: CalendarTrip,
  tasks: readonly CalendarTask[],
  stamp: Date,
): string {
  const written = `${stamp.toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:${PRODUCT_ID}`,
    ...event(trip.id, written, allDay(trip.start_date, trip.end_date), trip.name),
  ]
  for (const task of tasks) {
    if (task.task_state !== TASK_STATE_OPEN || !task.due_date) continue
    const when = task.due_time
      ? floatingStart(task.due_date, task.due_time)
      : allDay(task.due_date, task.due_date)
    // A preparation's words lean on its row: „Charge" alone says nothing.
    const summary = task.item ? `${task.item.name}: ${task.body}` : task.body
    lines.push(...event(task.id, written, when, summary))
  }
  lines.push('END:VCALENDAR')
  return lines.map((line) => fold(line) + LINE_BREAK).join('')
}
