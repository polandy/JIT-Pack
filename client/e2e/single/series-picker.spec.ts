import { test, expect, createTripViaWizard, visiblePage } from '../fixtures'
import { bootPage, serverModePage, uniq } from '../serverMode'
import { PATH } from '../routes'

/** The pull of the master partition, whichever page of the feed. */
const MASTER_PULL = /\/api\/v1\/master\/sync.*cursor=/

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
    await page.route(MASTER_PULL, async (route) => {
      await held
      await route.fulfill({ response: await route.fetch() })
    })
    await page.goto(PATH.newTrip)
    await visiblePage(page).getByTestId('wizard-more').click()
    await visiblePage(page).getByTestId('wizard-series').click()
    const options = page.locator('ion-popover ion-select-popover ion-item')
    await expect(options).toHaveText(['No series', 'New series…'])

    release()

    // The arrival is the signal that the pull was applied to the open list.
    await expect(options.filter({ hasText: series })).toHaveCount(1)
    await expect(options.nth(1)).toHaveText('New series…')

    await options.nth(1).click()
    const name = visiblePage(page).getByTestId('wizard-series-name').locator('input')
    await name.fill(`Preda ${id}`)
    await expect(visiblePage(page).getByTestId('wizard-more-summary')).toHaveText(`Preda ${id}`)

    await ctxB.close()
  })
})
