/**
 * E2E-NFR-08 (NFR-4.11): a server connection asks the browser to keep its
 * storage, and says so beside the waiting changes when the answer is no.
 *
 * The Storage API is replaced, as in E2E-NFR-03: a real browser's answer is a
 * policy of the profile.
 */
import { test, expect, createTripViaWizard } from '../fixtures'
import { packItem, quickAddItem, uniq } from '../serverMode'
import { asksSeen, stubStorage } from '../helpers/storage'

import { loginAs } from './fixtures'

test('E2E-NFR-08: a login asks once, and a refusal is said beside the waiting change', async ({
  browser,
}) => {
  const id = uniq()
  const item = `Zelt-${id}`

  const context = await browser.newContext()
  await stubStorage(context, { granted: false })
  const alice = await loginAs(context, 'alice')
  await createTripViaWizard(alice, { name: `Lofoten ${id}` })
  await quickAddItem(alice, item)
  const indicator = alice.getByTestId('sync-indicator')
  await expect(indicator).toHaveAttribute('data-state', 'synced')

  await context.setOffline(true)
  await packItem(alice, item)
  await expect(indicator.getByTestId('sync-queue-count')).toHaveText('1')
  await indicator.click()

  await expect(alice.getByTestId('sync-detail-pending-evictable')).toBeVisible()
  // Read after the line: it is drawn only once the browser has answered.
  expect(await asksSeen(alice)).toBe(1)

  await context.close()
})
