import type { Page, Request } from '@playwright/test'

import { test, expect, createTripViaWizard, visiblePage } from '../fixtures'
import { setDateRange } from '../helpers/ionic'
import { createExcursion, excursionMenu, openExcursions } from '../helpers/m27'
import { writesLanded } from '../helpers/page'
import { uniq } from '../serverMode'

import { loginAs } from './fixtures'

/** The columns of the excursion a request pushes; empty for every other request. */
function pushedDays(request: Request): string[] {
  if (request.method() !== 'POST' || !request.url().endsWith('/sync')) return []
  const { mutations = [] } = (request.postDataJSON() ?? {}) as {
    mutations?: { table: string; fields?: Record<string, unknown> }[]
  }
  return mutations
    .filter((m) => m.table === 'excursions')
    .flatMap((m) => Object.keys(m.fields ?? {}))
}

/** Saves the open sheet; the columns its push carried. */
async function saveSheet(page: Page): Promise<string[]> {
  const push = page.waitForRequest((request) => pushedDays(request).length > 0)
  await page.getByTestId('m27-save').click()
  const columns = pushedDays(await push)
  await writesLanded(page)
  return columns
}

async function openSheet(page: Page): Promise<void> {
  await excursionMenu(page, 'm27-edit')
  await expect(page.getByTestId('m27-sheet').getByTestId('m27-sheet-title')).toBeVisible()
}

/**
 * NFR-4.2a on M27 (FR-31.1, FR-31.3): one account on two devices, the tablet's
 * sheet open while the phone moves the excursion's start. What each one sends
 * is read off its push, because a swapped pair reads the same on screen.
 */
test.describe('M27 on two devices (FR-31.1, FR-31.3, NFR-4.2a) @server @m27', () => {
  test.slow()

  test('E2E-M27-25: an end moved before a start another device moved is sent alone, and the days read in order', async ({
    browser,
  }) => {
    const phone = await loginAs(await browser.newContext(), 'alice')
    const tripPath = await createTripViaWizard(phone, {
      name: `Engadin ${uniq()}`,
      startDate: '2027-07-09',
      endDate: '2027-07-24',
      travelers: ['Andy'],
    })
    await openExcursions(phone)
    await createExcursion(phone, {
      name: 'Hüttentour',
      days: { start: '2027-07-12', end: '2027-07-16' },
    })
    const excursionPath = new URL(phone.url()).pathname
    expect(excursionPath.startsWith(tripPath)).toBe(true)

    const tablet = await loginAs(await browser.newContext(), 'alice')
    await tablet.goto(excursionPath)
    await expect(tablet.getByTestId('header-meta')).toContainText('12.07')
    await openSheet(tablet)

    await openSheet(phone)
    await setDateRange(phone, 'm27-dates', { start: '2027-07-15' })
    expect(await saveSheet(phone)).toEqual(['starts_on'])
    // The phone's start has reached the tablet, whose sheet still shows the days it opened with.
    await expect(tablet.getByTestId('header-meta')).toContainText('15.07')

    await setDateRange(tablet, 'm27-dates', { end: '2027-07-13' })
    expect(await saveSheet(tablet)).toEqual(['ends_on'])

    for (const device of [phone, tablet])
      await expect(device.getByTestId('header-meta')).toHaveText(/13\.07.* – .*15\.07/)

    // The way there is planned on the first day, which is the stored end, the way back on the last.
    for (const [way, day] of [
      ['out', '13.07'],
      ['back', '15.07'],
    ] as const) {
      await visiblePage(phone).getByTestId(`m27-journey-${way}`).click()
      const entry = phone.getByTestId('day-entry')
      await expect(entry.getByTestId('connection-step-sub')).toContainText(day)
      await phone.reload()
    }

    // The last day moved on is written where it is stored, and the first stays.
    await expect(phone.getByTestId('header-meta')).toHaveText(/13\.07.* – .*15\.07/)
    await openSheet(phone)
    await setDateRange(phone, 'm27-dates', { end: '2027-07-17' })
    expect(await saveSheet(phone)).toEqual(['starts_on'])
    await expect(tablet.getByTestId('header-meta')).toHaveText(/13\.07.* – .*17\.07/)
  })
})
