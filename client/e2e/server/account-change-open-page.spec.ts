/** E2E-M17-23 (C2): a page left open while another tab signs in with another account restarts as that account. */
import { test, expect, createTripViaWizard, visiblePage } from '../fixtures'
import { loginAs } from './fixtures'
import { uniq } from '../serverMode'
import { PATH } from '../routes'

const PLANNED = `${PATH.trips}?status=planned`
/** The widths no route may scroll sideways at (phone, phone, tablet landscape). */
const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 1194, height: 834 },
]

test("E2E-M17-23: a page left open across a login change shows the new account's trips, never the first one's", async ({
  browser,
}) => {
  const context = await browser.newContext()
  const first = await loginAs(context, 'alice')
  const aliceTrip = `Alice ${uniq()}`
  await createTripViaWizard(first, { name: aliceTrip })
  await first.goto(PLANNED)
  const firstList = visiblePage(first)
  await expect(firstList.getByTestId(`trip-row-${aliceTrip}`)).toBeVisible()

  // A second tab of the same browser: Alice signs out there, and Bob signs in.
  const second = await context.newPage()
  await second.goto(PATH.settings)
  await visiblePage(second).getByTestId('settings-logout').click()
  await second.locator('ion-alert button.alert-button-role-confirm').click()
  await second.getByTestId('login-action').click()
  await second.getByTestId('idp-login-bob').click()
  await expect(visiblePage(second).getByTestId('dashboard')).toBeVisible()
  const bobTrip = `Bob ${uniq()}`
  await createTripViaWizard(second, { name: bobTrip })

  // The first tab was never touched: it restarts as Bob on its own.
  await expect(firstList.getByTestId(`trip-row-${bobTrip}`)).toBeVisible()
  await expect(firstList.getByTestId(`trip-row-${aliceTrip}`)).toHaveCount(0)

  for (const size of VIEWPORTS) {
    await first.setViewportSize(size)
    await expect(firstList.getByTestId(`trip-row-${bobTrip}`)).toBeVisible()
    const overflow = await firstList.evaluate((shown) => {
      const root = document.documentElement
      const past = [...shown.querySelectorAll('*')].filter(
        (el) => el.getBoundingClientRect().right > root.clientWidth + 1,
      )
      return { wide: root.scrollWidth > root.clientWidth, past: past.length }
    })
    expect(overflow).toEqual({ wide: false, past: 0 })
  }

  await context.close()
})
