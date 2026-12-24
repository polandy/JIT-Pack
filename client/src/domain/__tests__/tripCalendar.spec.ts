import { describe, it, expect } from 'vitest'

import { tripCalendar, type CalendarTask, type CalendarTrip } from '../tripCalendar'
import { TASK_STATE_OPEN, TASK_STATE_RESOLVED } from '@/types/domain'

const STAMP = new Date('2026-10-01T08:30:15Z')

const trip: CalendarTrip = {
  id: 'trip-1',
  name: 'Elba',
  start_date: '2026-10-05',
  end_date: '2026-10-19',
}

function task(extra: Partial<CalendarTask> = {}): CalendarTask {
  return {
    id: 'task-1',
    body: 'Renew the passport',
    task_state: TASK_STATE_OPEN,
    item: null,
    due_date: '2026-10-02',
    due_time: null,
    ...extra,
  }
}

/** The file with its folding undone, one content line each. */
function lines(ics: string): string[] {
  return ics.replace(/\r\n /g, '').split('\r\n').filter(Boolean)
}

/** The lines of the event carrying this UID. */
function eventOf(ics: string, id: string): string[] {
  const all = lines(ics)
  const uid = all.indexOf(`UID:${id}@jitpack`)
  expect(uid).toBeGreaterThan(-1)
  return all.slice(all.lastIndexOf('BEGIN:VEVENT', uid), all.indexOf('END:VEVENT', uid) + 1)
}

describe('tripCalendar (FR-2.9)', () => {
  it('writes one calendar holding the trip as an all-day event, its end day excluded', () => {
    expect(lines(tripCalendar(trip, [], STAMP))).toEqual([
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//JIT-Pack//Trip calendar//EN',
      'BEGIN:VEVENT',
      'UID:trip-1@jitpack',
      'DTSTAMP:20261001T083015Z',
      'DTSTART;VALUE=DATE:20261005',
      'DTEND;VALUE=DATE:20261020',
      'SUMMARY:Elba',
      'END:VEVENT',
      'END:VCALENDAR',
    ])
  })

  it('carries the end over a month and a year boundary', () => {
    const ics = tripCalendar({ ...trip, end_date: '2026-12-31' }, [], STAMP)
    expect(eventOf(ics, 'trip-1')).toContain('DTEND;VALUE=DATE:20270101')
  })

  it('gives a task due on a day an all-day event of that day', () => {
    const ics = tripCalendar(trip, [task()], STAMP)
    expect(eventOf(ics, 'task-1')).toEqual([
      'BEGIN:VEVENT',
      'UID:task-1@jitpack',
      'DTSTAMP:20261001T083015Z',
      'DTSTART;VALUE=DATE:20261002',
      'DTEND;VALUE=DATE:20261003',
      'SUMMARY:Renew the passport',
      'END:VEVENT',
    ])
  })

  it('times a task that has a time, in floating local time', () => {
    const ics = tripCalendar(trip, [task({ due_time: '14:05' })], STAMP)
    const event = eventOf(ics, 'task-1')
    expect(event).toContain('DTSTART:20261002T140500')
    expect(event.some((line) => line.startsWith('DTEND'))).toBe(false)
  })

  it('leaves out a task that is done and one with no day', () => {
    const ics = tripCalendar(
      trip,
      [
        task({ id: 'done', task_state: TASK_STATE_RESOLVED }),
        task({ id: 'undated', due_date: null }),
      ],
      STAMP,
    )
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1)
  })

  it('names the row a preparation belongs to, which its own words may not', () => {
    const ics = tripCalendar(
      trip,
      [task({ body: 'Charge', item: { id: 'row-1', name: 'Camera', icon: null } })],
      STAMP,
    )
    expect(eventOf(ics, 'task-1')).toContain('SUMMARY:Camera: Charge')
  })

  it('keeps each UID across two writes, so a second import updates rather than doubles', () => {
    const uids = (ics: string) => lines(ics).filter((line) => line.startsWith('UID:'))
    const first = tripCalendar(trip, [task()], STAMP)
    const second = tripCalendar(
      { ...trip, name: 'Elba 2' },
      [task({ body: 'Renamed', due_date: '2026-10-03' })],
      new Date('2026-10-02T00:00:00Z'),
    )
    expect(uids(second)).toEqual(uids(first))
  })

  it('ends every line in CRLF', () => {
    const ics = tripCalendar(trip, [task()], STAMP)
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/)
  })

  it('escapes backslash, semicolon and comma', () => {
    const ics = tripCalendar({ ...trip, name: 'a\\b; c, d' }, [], STAMP)
    expect(lines(ics)).toContain('SUMMARY:a\\\\b\\; c\\, d')
  })

  it('escapes every kind of line break as \\n', () => {
    const ics = tripCalendar({ ...trip, name: 'a\r\nb\nc\rd' }, [], STAMP)
    expect(lines(ics)).toContain('SUMMARY:a\\nb\\nc\\nd')
  })

  it('folds at 75 octets without splitting a UTF-8 character', () => {
    const name = 'Zürich 🏔️ Genève — '.repeat(12)
    const ics = tripCalendar({ ...trip, name }, [], STAMP)
    const octets = (line: string) => Buffer.byteLength(line, 'utf8')
    const physical = ics.split('\r\n')
    expect(Math.max(...physical.map(octets))).toBeLessThanOrEqual(75)
    // A split surrogate pair is left lone and would not survive UTF-8.
    for (const line of physical) expect(Buffer.from(line, 'utf8').toString('utf8')).toBe(line)
    expect(lines(ics)).toContain(`SUMMARY:${name}`)
  })

  it('leaves a line of exactly 75 octets whole and folds one of 76', () => {
    const fits = 'x'.repeat(75 - 'SUMMARY:'.length)
    const whole = tripCalendar({ ...trip, name: fits }, [], STAMP)
    expect(whole).toContain(`SUMMARY:${fits}\r\nEND:VEVENT`)
    const folded = tripCalendar({ ...trip, name: `${fits}y` }, [], STAMP)
    expect(folded).toContain(`SUMMARY:${fits}\r\n y\r\n`)
  })
})
