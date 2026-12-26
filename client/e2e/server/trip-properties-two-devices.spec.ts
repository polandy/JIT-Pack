import type { Page } from '@playwright/test'

import { test, expect, createTripViaWizard, visiblePage } from '../fixtures'
import { writesLanded } from '../helpers/page'
import { uniq } from '../serverMode'

import { loginAs } from './fixtures'

/** The viewports the touched route is held to: two phones and the tablet. */
const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 1194, height: 834 },
]

/** No page scrolls sideways, and nothing on the shown page stands past the viewport. */
async function expectNoSideScroll(page: Page) {
  const overflow = await page.evaluate(() => {
    const root = document.documentElement
    const width = root.clientWidth
    const past = [
      ...document.querySelectorAll('ion-router-outlet > .ion-page:not(.ion-page-hidden) *'),
    ]
      .filter((el) => {
        const box = el.getBoundingClientRect()
        return box.width > 0 && box.right > width + 1
      })
      .map((el) => el.getAttribute('data-testid') ?? el.tagName.toLowerCase())
    return { scrolls: root.scrollWidth > width, past }
  })
  expect(overflow).toEqual({ scrolls: false, past: [] })
}

/**
 * NFR-4.2a on M22 (FR-2.7): one account on two devices. The tablet has the
 * cursor in the trip's name and types nothing; the phone renames the trip.
 * The tablet's untouched field follows the sync, and leaving it writes
 * nothing back — the phone's name stands after a reload.
 */
test.describe('M22 on two devices (FR-2.7, NFR-4.2a) @server', () => {
  test.slow()

  test('E2E-M22-17: a name field left untyped follows a rename from another device and writes nothing back', async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Samedan ${id}`
    const renamed = `Samedan im Schnee ${id}`

    const phone = await loginAs(await browser.newContext(), 'alice')
    const tripPath = await createTripViaWizard(phone, { name: trip })
    const tablet = await loginAs(await browser.newContext(), 'alice')

    await tablet.goto(`${tripPath}/edit`)
    const tabletName = visiblePage(tablet).getByTestId('trip-edit-name').locator('input')
    await expect(tabletName).toHaveValue(trip)
    await tabletName.focus()

    await phone.goto(`${tripPath}/edit`)
    const phoneName = visiblePage(phone).getByTestId('trip-edit-name').locator('input')
    await expect(phoneName).toHaveValue(trip)
    await phoneName.fill(renamed)
    await phoneName.blur()
    await writesLanded(phone)

    // The cursor is still in the tablet's field, and nothing was typed there.
    await expect(tabletName).toBeFocused()
    await expect(tabletName).toHaveValue(renamed)
    await tabletName.blur()
    await writesLanded(tablet)

    await phone.reload()
    await expect(visiblePage(phone).getByTestId('trip-edit-name').locator('input')).toHaveValue(
      renamed,
    )
    for (const viewport of VIEWPORTS) {
      await phone.setViewportSize(viewport)
      await expect(visiblePage(phone).getByTestId('trip-edit-name')).toBeVisible()
      await expectNoSideScroll(phone)
    }
  })
})
