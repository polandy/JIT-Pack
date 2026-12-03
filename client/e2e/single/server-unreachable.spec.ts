// G-24 (U1): a Server Mode device whose instance does not answer says so, and offers retry and a way out.
import { test, expect, seed, visiblePage } from '../fixtures'
import { PATH } from '../routes'

/** Every API request, so the cold start finds no instance at all. */
const API_PATH = '**/api/v1/**'

test('E2E-G24-01: an unreachable instance is named, and retry recovers once it answers @g24', async ({
  page,
}) => {
  await seed(page, { mode: 'server' })
  let refused = 0
  await page.route(API_PATH, (route) => {
    refused += 1
    return route.abort('connectionrefused')
  })

  await page.goto(PATH.trips)

  const banner = page.getByTestId('unreachable-banner')
  await expect(banner).toBeVisible()
  await expect(banner).toContainText('not reachable')
  expect(refused).toBeGreaterThan(0)

  await page.unroute(API_PATH)
  await page.getByTestId('unreachable-retry').click()

  // Sync's own glyph is the positive signal that the instance answered; the banner must be gone with it.
  await expect(page.getByTestId('sync-indicator')).toHaveAttribute('data-state', 'synced')
  await expect(banner).toHaveCount(0)
  await expect(visiblePage(page).getByTestId('trips-new')).toBeVisible()
})

/** Not seeded: `seed()` re-applies the mode on every navigation, so M19 could never come back (see E2E-M17-15). */
test('E2E-G24-06: an unreachable instance can be forgotten from the banner, and M19 asks again @g24', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.getByTestId('mode-selection')).toBeVisible()
  // Refused before the first start: a device that cached its master rows shows them instead of the banner (ADR-112).
  await page.route(API_PATH, (route) => route.abort('connectionrefused'))
  await page.getByTestId('mode-server-connect').click()

  await expect(page.getByTestId('unreachable-banner')).toBeVisible()
  await page.getByTestId('unreachable-change').click()
  const confirm = page.locator('ion-alert')
  await expect(confirm).toBeVisible()
  await confirm.locator('button.alert-button-role-destructive').click()

  await expect(page.getByTestId('mode-selection')).toBeVisible()
  await expect(page.getByTestId('mode-local')).toBeVisible()
})
