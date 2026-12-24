import { test, expect, createTripViaWizard, expectTripOpen, visiblePage } from '../fixtures'
import { writesLanded } from '../helpers/page'
import { bootPage, quickAddItem, serverModePage, uniq } from '../serverMode'
import { PATH } from '../routes'

/** Both sync endpoints, whichever partition. */
const SYNC_PATH = /\/api\/v1\/(?:trips\/[^/]+|master)\/sync/

// A route does not see what a service worker fetches.
test.use({ serviceWorkers: 'block' })

/**
 * E2E-M3-30 (FR-13.1) — a trip outlives the series it was created with.
 *
 * `single` because only a server refuses a name, and only the real one refuses the trip for
 * naming the series and leaves the tombstone that a trip sent again has to get past.
 */
test.describe('M3 trip with a refused series, Single-User @single @m3', () => {
  test('E2E-M3-30: a trip made offline keeps its list and travellers when its new series is refused', async ({
    browser,
  }) => {
    const id = uniq()
    const series = `Zernez ${id}`
    const trip = `${series} Winter`
    const item = `Stirnlampe ${id}`

    // Device A makes the series, the trip and a row while its pushes do not get through.
    const ctxA = await browser.newContext()
    const pageA = await serverModePage(ctxA)
    let cutOff = true
    await pageA.route(SYNC_PATH, async (route) => {
      if (cutOff && route.request().method() === 'POST') return route.abort('connectionfailed')
      await route.fulfill({ response: await route.fetch() })
    })
    await pageA.goto(PATH.trips)
    const tripPath = await createTripViaWizard(pageA, { name: trip, series, travelers: ['Ladina'] })
    await quickAddItem(pageA, item)

    // Device B takes the name on the server first.
    const ctxB = await browser.newContext()
    const pageB = await bootPage(ctxB)
    await createTripViaWizard(pageB, { name: `${series} B`, series })
    await expect(pageB.getByTestId('sync-indicator')).toHaveAttribute('data-state', 'synced')

    cutOff = false
    await pageA.evaluate(() => window.dispatchEvent(new Event('online')))

    await expect(
      pageA.locator('ion-toast').filter({ hasText: 'The server refused 1 change' }),
    ).toContainText('1 entry is saved, without its link to something the server did not take.')
    await expect(pageA.getByTestId('sync-indicator')).toHaveAttribute('data-state', 'synced')
    await writesLanded(pageA)
    await pageA.reload()
    await expectTripOpen(pageA, trip)
    await expect(visiblePage(pageA).getByTestId(`m4-row-${item}`)).toBeVisible()
    await ctxA.close()

    // Device B knows only what the server took.
    await pageB.goto(tripPath)
    await expectTripOpen(pageB, trip)
    await expect(visiblePage(pageB).getByTestId(`m4-row-${item}`)).toBeVisible()
    await pageB.goto(`${tripPath}/edit`)
    await expect(visiblePage(pageB).getByTestId('traveler-row-Ladina')).toBeVisible()
    await ctxB.close()
  })
})
