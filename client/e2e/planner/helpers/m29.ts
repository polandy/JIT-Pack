import type { Locator, Page } from '@playwright/test'
import { expect } from '@playwright/test'

import { createControl } from '../../helpers/create'
import { fillIonic } from '../../helpers/ionic'
import { setClock, visiblePage } from '../../helpers/page'
import { openTripView } from '../../helpers/trips'

/**
 * M29 — the trip's day plan (FR-29.14, FR-29.15), the planner module's
 * second screen.
 */

/** The day plan, on the page the outlet shows. */
export function dayPlan(page: Page): Locator {
  return visiblePage(page).getByTestId('m29-page')
}

/** Reach the plan through the switcher; ends with its strip on screen. */
export async function openDayPlan(page: Page): Promise<Locator> {
  await openTripView(page, 'dayplan')
  const plan = dayPlan(page)
  await expect(plan.getByTestId('m29-strip')).toBeVisible()
  return plan
}

/** Choose a day on the strip; ends with it chosen. */
export async function chooseDay(page: Page, day: string): Promise<void> {
  const tile = dayPlan(page).getByTestId(`m29-day-${day}`)
  await tile.click()
  await expect(tile).toHaveAttribute('aria-selected', 'true')
}

/** The chosen day's timeline. */
export function timeline(page: Page): Locator {
  return dayPlan(page).getByTestId('m29-timeline')
}

/** The chosen day's lines, in the order they stand. */
export function timelineLines(page: Page): Locator {
  return timeline(page).locator('[data-testid^="m29-line-"]')
}

/** The day the planner's cases pin the page clock to; their trips lie after it. */
export const PLANNER_TODAY = '2026-10-05'

/** Pin the page clock to `PLANNER_TODAY`, so a trip `dayFromToday` dates stays ahead. Before `page.goto`. */
export async function pinPlannerClock(page: Page): Promise<void> {
  await setClock(page, `${PLANNER_TODAY}T09:00:00+02:00`)
}

/** A calendar day `n` days after `today` (`YYYY-MM-DD`), as `YYYY-MM-DD`. */
export function dayFromToday(n: number, today: string = PLANNER_TODAY): string {
  const d = new Date(`${today}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Write an entry of the plan's own on the chosen day; ends with its line. */
export async function addDayEntry(
  page: Page,
  entry: { title: string; note?: string; time?: string },
): Promise<void> {
  await createControl(page, 'm29-fab').click()
  const sheet = page.getByTestId('day-entry')
  await fillIonic(sheet.getByTestId('day-entry-name'), entry.title)
  if (entry.note) await fillIonic(sheet.getByTestId('day-entry-note'), entry.note)
  if (entry.time) await sheet.getByTestId('day-entry-time').locator('input').fill(entry.time)
  await sheet.getByTestId('day-entry-save').click()
  await expect(page.getByTestId('day-entry-save')).toHaveCount(0)
  await expect(timelineLines(page).filter({ hasText: entry.title })).toBeVisible()
}

/**
 * Open the ＋ sheet and its connection step (FR-29.18), with a title typed
 * first where one is given; ends with the step on screen.
 */
export async function openConnectionStep(page: Page, title?: string): Promise<Locator> {
  await createControl(page, 'm29-fab').click()
  const sheet = page.getByTestId('day-entry')
  if (title) await fillIonic(sheet.getByTestId('day-entry-name'), title)
  await sheet.getByTestId('day-entry-add-connection').click()
  await expect(sheet.getByTestId('connection-step')).toBeVisible()
  return sheet
}

/** From the step, the shared link's own step; ends with its field on screen. */
export async function openLinkStep(sheet: Locator): Promise<void> {
  await sheet.getByTestId('connection-via-link').click()
  await expect(sheet.getByTestId('day-entry-link')).toBeVisible()
}

/** One leg by hand, from the step, taken back to the entry's form. */
export async function wayByHand(
  sheet: Locator,
  way: { from: string; dep: string; to: string; arr: string; line?: string },
): Promise<void> {
  await sheet.getByTestId('connection-via-hand').click()
  await fillIonic(sheet.getByTestId('day-entry-hand-from'), way.from)
  await fillIonic(sheet.getByTestId('day-entry-hand-to'), way.to)
  await sheet.getByTestId('day-entry-hand-dep').locator('input').fill(way.dep)
  await sheet.getByTestId('day-entry-hand-arr').locator('input').fill(way.arr)
  if (way.line) await fillIonic(sheet.getByTestId('day-entry-hand-line'), way.line)
  await sheet.getByTestId('connection-take').click()
  await connectionTaken(sheet)
}

/**
 * A connection taken, standing on the entry's form. The card is in the page,
 * its words and all, a frame or two before it opens and pushes what is below
 * it down — still for long enough to read as stable, so a press aimed at the
 * save button then can come up on the card and be lost. The sheet's own
 * signal says when it stands.
 */
export async function connectionTaken(sheet: Locator): Promise<void> {
  await expect(sheet.getByTestId('day-entry-connection')).toBeVisible()
  await expect(sheet.getByTestId('day-entry-body')).toHaveAttribute('data-settled', 'true')
}

/**
 * A stop typed into the search and left, which is when the search takes it
 * as standing (FR-29.18) — there is no search button.
 */
export async function typeStop(sheet: Locator, field: 'from' | 'to', name: string): Promise<void> {
  const input = sheet.getByTestId(`timetable-${field}`).locator('input')
  await input.fill(name)
  await input.blur()
}

/**
 * Paste `text` into the connection's link field, as a paste from the
 * keyboard or the context menu delivers it: one `paste` event carrying the
 * text. WebKit grants no clipboard permission to a test, so the event is
 * built here rather than read from a clipboard.
 */
export async function pasteLink(sheet: Locator, text: string): Promise<void> {
  await sheet
    .getByTestId('day-entry-link')
    .locator('input')
    .evaluate((input, value) => {
      const data = new DataTransfer()
      data.setData('text/plain', value)
      input.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
      )
    }, text)
}
