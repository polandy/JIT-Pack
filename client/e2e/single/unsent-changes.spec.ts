import { test, expect, createTripViaWizard } from '../fixtures'
import { bootPage, quickAddItem, serverModePage, uniq } from '../serverMode'

/** G-2: the sync sheet lists the changes that were not sent. */
test.describe('unsent changes (G-2)', () => {
  test('E2E-G2-21: lists a change the server refused with what, where and why', async ({
    browser,
  }) => {
    const trip = `Unsent ${uniq()}`
    const item = `Regenjacke ${uniq()}`

    const ctx = await browser.newContext()
    const page = await bootPage(ctx)
    await page.setViewportSize({ width: 744, height: 1133 })
    await createTripViaWizard(page, { name: trip })

    const indicator = page.getByTestId('sync-indicator')
    const sheet = page.getByTestId('sync-detail-sheet')
    await expect(indicator).toHaveAttribute('data-state', 'synced')
    await indicator.click()
    await expect(sheet.getByTestId('unsent-empty')).toBeVisible()
    await expect(sheet.getByTestId('unsent-list')).toHaveCount(0)
    await page.getByTestId('sync-detail-close').click()
    await expect(sheet).toBeHidden()

    const bar = async () => ({
      search: (await page.getByTestId('m4-search').boundingBox())?.x,
      indicator: (await indicator.boundingBox())?.x,
      settings: (await page.getByTestId('header-overflow').boundingBox())?.x,
    })
    const before = await bar()

    // Only the trip's pushes are refused, so only its own changes are parked.
    await page.route('**/api/v1/trips/*/sync', (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({
            status: 422,
            contentType: 'application/json',
            body: JSON.stringify({ error: { code: 'validation', message: 'e2e: push refused' } }),
          })
        : route.continue(),
    )
    const refused = page.waitForResponse((r) => r.status() === 422)
    await quickAddItem(page, item)
    await refused
    await expect(indicator.getByTestId('sync-queue-count')).toHaveCount(0)

    expect(await bar()).toEqual(before)

    await indicator.click()
    const entry = sheet.getByTestId('unsent-entry').filter({ hasText: item }).first()
    await expect(entry).toBeVisible()
    await expect(entry.getByTestId('unsent-where')).toContainText(trip)
    await expect(entry.getByTestId('unsent-reason')).not.toBeEmpty()
    await expect(sheet.getByTestId('sync-detail-parked')).toContainText(/[1-9]/)
    expect(await sheet.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)

    await ctx.close()
  })

  test('E2E-G2-22: the sheet opens and says so when the parked changes cannot be read', async ({
    browser,
  }) => {
    const ctx = await browser.newContext()
    const page = await serverModePage(ctx)
    await page.addInitScript(() => {
      const getAll = IDBIndex.prototype.getAll
      IDBIndex.prototype.getAll = function (...args: Parameters<IDBIndex['getAll']>) {
        if (sessionStorage.getItem('e2e-refuse-parked') && this.objectStore.name === 'parked') {
          throw new DOMException('refused by the test', 'UnknownError')
        }
        return getAll.apply(this, args)
      }
    })
    await page.goto('/')
    const indicator = page.getByTestId('sync-indicator')
    await expect(indicator).toHaveAttribute('data-state', 'synced')
    await page.evaluate(() => sessionStorage.setItem('e2e-refuse-parked', '1'))

    await indicator.click()

    const sheet = page.getByTestId('sync-detail-sheet')
    await expect(sheet.getByTestId('unsent-unknown')).toBeVisible()
    await expect(sheet.getByTestId('unsent-empty')).toHaveCount(0)

    await ctx.close()
  })
})
