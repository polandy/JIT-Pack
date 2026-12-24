import { test, expect, createTripViaWizard, expectTripOpen, visiblePage } from '../fixtures'
import { fillIonic } from '../helpers/ionic'
import { PRESENTED_POPOVER, writesLanded } from '../helpers/page'
import { bootPage, serverModePage, uniq } from '../serverMode'
import { PATH } from '../routes'

/** The pull of the master partition, whichever page of the feed. */
const MASTER_PULL = /\/api\/v1\/master\/sync.*cursor=/

/** Both sync endpoints, whichever partition. */
const SYNC_PATH = /\/api\/v1\/(?:trips\/[^/]+|master)\/sync/

// A route does not see what a service worker fetches, and in WebKit the worker
// can have the first pull: held and refused requests need it out of the way.
test.use({ serviceWorkers: 'block' })

/**
 * E2E-M3-28 (FR-13.1) — a series that arrives while M3's series list is open
 * moves no option that is already on show.
 *
 * `single` because the series has to arrive over the wire, after the wizard is
 * on screen. The pull is held on a promise until the list is open, so the order
 * that loses the choice is the only one this case can run in.
 */
test.describe('M3 series list during a pull, Single-User @single @m3', () => {
  test('E2E-M3-28: a series arriving under the open list leaves "New series" in its place', async ({
    browser,
  }) => {
    const id = uniq()
    const series = `Bergün ${id}`
    const ctxA = await browser.newContext()
    const setup = await bootPage(ctxA)
    await createTripViaWizard(setup, { name: `${series} 2026`, series })
    await expect(setup.getByTestId('sync-indicator')).toHaveAttribute('data-state', 'synced')
    await ctxA.close()

    const ctxB = await browser.newContext()
    const page = await serverModePage(ctxB)
    let release!: () => void
    const held = new Promise<void>((resolve) => (release = resolve))
    let asked!: () => void
    const pulling = new Promise<void>((resolve) => (asked = resolve))
    await page.route(MASTER_PULL, async (route) => {
      asked()
      await held
      await route.fulfill({ response: await route.fetch() })
    })
    await page.goto(PATH.newTrip)
    await pulling
    await visiblePage(page).getByTestId('wizard-more').click()
    await visiblePage(page).getByTestId('wizard-series').click()
    const options = page.locator('ion-popover ion-select-popover ion-item')
    await expect(options).toHaveText(['No series', 'New series…'])

    release()

    // The arrival is the signal that the pull was applied to the open list.
    await expect(options.filter({ hasText: series })).toHaveCount(1)
    await expect(options.nth(1)).toHaveText('New series…')

    await options.nth(1).click()
    // A leaving popover still traps the focus, and a field filled under it stays empty.
    await expect(page.locator(PRESENTED_POPOVER)).toHaveCount(0)
    await fillIonic(visiblePage(page).getByTestId('wizard-series-name'), `Preda ${id}`)
    await expect(visiblePage(page).getByTestId('wizard-more-summary')).toHaveText(`Preda ${id}`)

    await ctxB.close()
  })

  /**
   * E2E-M3-29 (FR-13.1) — a series the server refuses while the list is open
   * keeps its row and can no longer be chosen; the one that holds the name can,
   * and the trip made with it reaches the server.
   */
  test('E2E-M3-29: a series refused under the open list cannot be picked, its namesake can', async ({
    browser,
  }) => {
    const id = uniq()
    const series = `Samedan ${id}`
    const trip = `${series} Winter`

    // Device A makes the series while its pushes do not get through.
    const ctxA = await browser.newContext()
    const pageA = await serverModePage(ctxA)
    let cutOff = true
    await pageA.route(SYNC_PATH, async (route) => {
      if (cutOff && route.request().method() === 'POST') return route.abort('connectionfailed')
      await route.fulfill({ response: await route.fetch() })
    })
    await pageA.goto(PATH.trips)
    await createTripViaWizard(pageA, { name: `${series} Sommer`, series })

    await pageA.goto(PATH.newTrip)
    await visiblePage(pageA).getByTestId('wizard-name').locator('input').fill(trip)
    await visiblePage(pageA).getByTestId('wizard-more').click()
    await visiblePage(pageA).getByTestId('wizard-series').click()
    const options = pageA.locator('ion-popover ion-select-popover ion-item')
    const namesakes = options.filter({ hasText: series })
    await expect(namesakes).toHaveCount(1)
    const before = await options.allInnerTexts()

    // Device B takes the name on the server first.
    const ctxB = await browser.newContext()
    const pageB = await bootPage(ctxB)
    await createTripViaWizard(pageB, { name: `${series} B`, series })
    await expect(pageB.getByTestId('sync-indicator')).toHaveAttribute('data-state', 'synced')
    await ctxB.close()

    cutOff = false
    await pageA.evaluate(() => window.dispatchEvent(new Event('online')))

    const refused = namesakes.first()
    await expect(refused.locator('ion-radio')).toHaveClass(/radio-disabled/)
    await expect(namesakes).toHaveCount(2)
    expect((await options.allInnerTexts()).slice(0, before.length)).toEqual(before)

    // Forced: a finger does not ask whether the row is enabled.
    await refused.click({ force: true })
    await namesakes.last().click()
    await expect(pageA.locator(PRESENTED_POPOVER)).toHaveCount(0)
    await expect(visiblePage(pageA).getByTestId('wizard-more-summary')).toHaveText(series)

    for (const step of [2, 3, 4]) {
      await visiblePage(pageA).getByTestId('wizard-next').click()
      await expect(visiblePage(pageA).getByTestId(`wizard-step-${step}`)).toBeVisible()
    }
    await visiblePage(pageA).getByTestId('wizard-create').click()
    await expectTripOpen(pageA, trip)
    await writesLanded(pageA)
    const tripPath = new URL(pageA.url()).pathname
    await ctxA.close()

    // A device that knows only what the server took.
    const ctxC = await browser.newContext()
    const pageC = await bootPage(ctxC, tripPath)
    await expectTripOpen(pageC, trip)
    await ctxC.close()
  })
})
