// G-24: the states a screen cannot reach by itself — a trip that is gone, an unknown address, an uncaught error.
import { test, expect, seed, visiblePage, SUBPIXEL_NOISE_PX } from './fixtures'
import { PATH, tripPath, tripSubPath } from './routes'

/** An id no device ever issued, so the trip is absent wherever the case runs. */
const MISSING_TRIP_ID = 'no-such-trip'

/** A path no route matches; by design not one of the router's constants. */
const UNKNOWN_PATH = '/no/such/screen'

test.describe('Boot and error states @local @g24', () => {
  test.beforeEach(async ({ page }) => {
    await seed(page, { mode: 'local' })
  })

  test('E2E-G24-02: a trip the device does not have says so, without a FAB or a view bar', async ({
    page,
  }) => {
    await page.goto(tripPath(MISSING_TRIP_ID))

    await expect(page.getByTestId('trip-missing')).toBeVisible()
    await expect(page.getByTestId('trip-missing')).toContainText('does not exist')
    // The panel is the positive signal that the shell judged the trip; the trip's controls must be gone with it.
    await expect(page.getByTestId('trip-views')).toHaveCount(0)
    await expect(page.getByTestId('header-back')).toBeVisible()
    await expect(page.getByTestId('header-overflow')).toHaveCount(0)
    // The packing list still mounts under the panel; a tap where its FAB sits must land on the panel.
    const fab = await visiblePage(page).getByTestId('m4-fab').boundingBox()
    expect(fab).not.toBeNull()
    const hit = await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest('.trip-missing') !== null,
      { x: fab!.x + fab!.width / 2, y: fab!.y + fab!.height / 2 },
    )
    expect(hit).toBe(true)

    await page.getByTestId('trip-missing-to-list').click()

    await expect(visiblePage(page).getByTestId('trips-new')).toBeVisible()
    await expect(page.getByTestId('trip-missing')).toHaveCount(0)
  })

  test('E2E-G24-03: a missing trip is missing on every one of its screens', async ({ page }) => {
    await page.goto(tripSubPath(MISSING_TRIP_ID, 'tasks'))

    await expect(page.getByTestId('trip-missing')).toBeVisible()
    await expect(page.getByTestId('trip-views')).toHaveCount(0)
  })

  test('E2E-G24-04: an unknown address lands on the overview and says why', async ({ page }) => {
    // A phone: above 900 px the tab bar is not laid out and the overlap below would test nothing (see E2E-M22-09).
    await page.setViewportSize({ width: 412, height: 915 })
    await page.goto(UNKNOWN_PATH)

    await expect(visiblePage(page).getByTestId('dashboard')).toBeVisible()
    const toast = page.getByTestId('unknown-route-toast')
    await expect(toast).toContainText('does not exist')
    // Presented on the cold start, so the tab bar it has to clear must already be there (see trip-properties).
    await expect(toast).toHaveAttribute('data-presented', 'true')
    const boxes = await page.evaluate(() => {
      const wrapper = document
        .querySelector('[data-testid="unknown-route-toast"]')
        ?.shadowRoot?.querySelector('.toast-wrapper')
      const nav = document.querySelector('nav.tab-bar')
      if (!wrapper || !nav) return null
      return {
        toastBottom: wrapper.getBoundingClientRect().bottom,
        navTop: nav.getBoundingClientRect().top,
        navHeight: nav.getBoundingClientRect().height,
      }
    })
    expect(boxes).not.toBeNull()
    expect(boxes!.navHeight).toBeGreaterThan(0)
    expect(boxes!.toastBottom).toBeLessThanOrEqual(boxes!.navTop + SUBPIXEL_NOISE_PX)
  })

  test('E2E-G24-05: an uncaught error is announced and can be copied from Settings', async ({
    page,
  }) => {
    // The browser's clipboard differs per engine and permission; the case reads what the app handed it.
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (text: string) => {
            ;(window as unknown as { copied: string }).copied = text
          },
        },
      })
    })
    await page.goto(PATH.dashboard)
    await expect(visiblePage(page).getByTestId('dashboard')).toBeVisible()

    await page.evaluate(() => {
      void Promise.reject(new Error('e2e uncaught failure'))
    })

    await expect(page.getByTestId('error-toast')).toBeVisible()

    await page.goto(PATH.settings)
    const screen = visiblePage(page)
    await expect(screen.getByTestId('settings-diagnostics-count')).toContainText('1 recent error')
    await screen.getByTestId('settings-diagnostics-copy').click()

    await expect(page.getByTestId('settings-diagnostics-toast')).toContainText('Diagnostics copied')
    const copied = await page.evaluate(() => (window as unknown as { copied: string }).copied)
    expect(copied).toContain('e2e uncaught failure')
    expect(copied).toContain('mode: local')
  })
})
