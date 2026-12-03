/**
 * E2E-M17-19 (C2, Sync-API §5.1): the durable outbox belongs to the account that filled it.
 *
 * Alice logs out with a change still waiting and Bob logs in on the same device. Sending the
 * change on Bob's boot would make it his on the server; it is set aside instead, and G-2 says why.
 * Only this project has two accounts to switch between.
 */
import { test, expect, visiblePage } from '../fixtures'
import { loginAs } from './fixtures'
import { fillIonic } from '../helpers/ionic'
import { commitNewItem } from '../helpers/m9'
import { uniq } from '../serverMode'
import { PATH } from '../routes'

/** Every push, master or trip; a pull is a GET on the same path. */
const SYNC = '**/api/v1/**/sync'

test('E2E-M17-19: a change left by one account is set aside, not sent, when another logs in', async ({
  browser,
}) => {
  const context = await browser.newContext()
  const page = await loginAs(context, 'alice')

  // Pushes fail from here on, so Alice's change stays queued on the device.
  const pushes: string[] = []
  await page.route(SYNC, (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    pushes.push(route.request().url())
    return route.abort()
  })

  const item = `Switch ${uniq()}`
  await page.goto(PATH.newItem)
  await fillIonic(visiblePage(page).getByTestId('m10-name'), item)
  await commitNewItem(page, item)
  const indicator = page.getByTestId('sync-indicator')
  const queued = indicator.getByTestId('sync-queue-count')
  await expect(queued).toHaveText(/^[1-9]\d*$/)
  const waiting = await queued.innerText()

  // The logout says what becomes of the waiting change before it is confirmed.
  await page.goto(PATH.settings)
  await visiblePage(page).getByTestId('settings-logout').click()
  const confirm = page.locator('ion-alert')
  await expect(confirm).toContainText('not been sent yet')
  await expect(confirm).toContainText(/sets (it|them) aside/)
  await confirm.locator('button.alert-button-role-confirm').click()
  await expect(visiblePage(page).getByTestId('login-action')).toBeVisible()

  // Bob logs in on the same device; nothing of Alice's may be pushed under his session.
  const before = pushes.length
  await page.getByTestId('login-action').click()
  await page.getByTestId('idp-login-bob').click()
  await expect(visiblePage(page).getByTestId('dashboard')).toBeVisible()

  await expect(indicator.getByTestId('sync-queue-count')).toHaveCount(0)
  await indicator.click()
  await expect(page.getByTestId('sync-detail-sheet')).toBeVisible()
  await expect(page.getByTestId('sync-detail-parked')).toContainText(waiting)
  await expect(page.getByTestId('sync-detail-parked-reason')).toContainText(
    'another account was logged in',
  )
  expect(pushes.slice(before)).toEqual([])

  await context.close()
})
