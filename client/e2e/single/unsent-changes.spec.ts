import { test, expect, createTripViaWizard, visiblePage, SUBPIXEL_NOISE_PX } from '../fixtures'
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
    await expect(indicator.getByTestId('sync-unsent-count')).toBeVisible()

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

  test('E2E-G2-29: sends all refused changes again and clears the warning', async ({ browser }) => {
    const first = `Regenjacke ${uniq()}`
    const second = `Zelt ${uniq()}`
    const TRIP_SYNC = '**/api/v1/trips/*/sync'

    const ctx = await browser.newContext()
    const page = await bootPage(ctx)
    await page.setViewportSize({ width: 744, height: 1133 })
    await createTripViaWizard(page, { name: `All again ${uniq()}` })
    const tripPath = new URL(page.url()).pathname
    const indicator = page.getByTestId('sync-indicator')
    const unsentCount = indicator.getByTestId('sync-unsent-count')
    await expect(indicator).toHaveAttribute('data-state', 'synced')

    const bar = async () => ({
      search: (await page.getByTestId('m4-search').boundingBox())?.x,
      indicator: await indicator.boundingBox(),
      settings: (await page.getByTestId('header-overflow').boundingBox())?.x,
    })
    const before = await bar()

    await page.route(TRIP_SYNC, (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({
            status: 422,
            contentType: 'application/json',
            body: JSON.stringify({ error: { code: 'validation', message: 'e2e: push refused' } }),
          })
        : route.continue(),
    )
    for (const item of [first, second]) {
      const counted = (await unsentCount.count()) ? await unsentCount.innerText() : ''
      await quickAddItem(page, item)
      await expect(unsentCount).not.toHaveText(counted)
    }
    expect(await bar()).toEqual(before)

    await indicator.click()
    const sheet = page.getByTestId('sync-detail-sheet')
    const entries = sheet.getByTestId('unsent-entry')
    await expect(entries.filter({ hasText: second }).first()).toBeVisible()
    await expect(unsentCount).toHaveText(String(await entries.count()))
    expect(await sheet.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)

    const copy = sheet.getByRole('button', { name: /copy all|alle kopieren/i })
    // The layout height, not a box: the sheet may still be sliding in, and a box
    // measured through its transform comes out a rounding error short.
    await expect(copy).toHaveCSS('height', '44px')

    await page.unroute(TRIP_SYNC)
    await sheet.getByTestId('unsent-resend-all').click()
    await expect(sheet.getByTestId('unsent-list')).toHaveCount(0)
    await expect(sheet.getByTestId('unsent-empty')).toBeVisible()
    await expect(unsentCount).toHaveCount(0)
    await expect(page.locator('ion-toast')).toContainText(/[1-9]\d* (sent|gesendet)/)
    await page.getByTestId('sync-detail-close').click()
    await expect(sheet).toBeHidden()
    expect(await bar()).toEqual(before)

    const ctxB = await browser.newContext()
    const pageB = await bootPage(ctxB, tripPath)
    await expect(visiblePage(pageB).getByTestId(`m4-row-${first}`)).toBeVisible()
    await expect(visiblePage(pageB).getByTestId(`m4-row-${second}`)).toBeVisible()

    await ctxB.close()
    await ctx.close()
  })

  test('E2E-G2-30: copies the list without the Clipboard API, and says when it cannot', async ({
    browser,
  }) => {
    const item = `Regenjacke ${uniq()}`

    const ctx = await browser.newContext()
    // A page served over plain http has no Clipboard API.
    await ctx.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'clipboard', { get: () => undefined })
      window.addEventListener('copy', (event) => {
        document.documentElement.dataset.copied = event.clipboardData?.getData('text/plain')
      })
    })
    const page = await bootPage(ctx)
    await createTripViaWizard(page, { name: `Copy ${uniq()}` })
    const indicator = page.getByTestId('sync-indicator')
    await expect(indicator).toHaveAttribute('data-state', 'synced')
    await page.route('**/api/v1/trips/*/sync', (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({
            status: 422,
            contentType: 'application/json',
            body: JSON.stringify({ error: { code: 'validation', message: 'e2e: push refused' } }),
          })
        : route.continue(),
    )
    await quickAddItem(page, item)
    await expect(indicator.getByTestId('sync-unsent-count')).toBeVisible()

    // The toast on screen: a waiting one is already in the DOM, hidden.
    const shown = page.locator('ion-toast:not(.overlay-hidden)')
    await indicator.click()
    const sheet = page.getByTestId('sync-detail-sheet')
    await sheet.getByTestId('unsent-copy-all').click()

    await expect(shown).toContainText(/copied|kopiert/)
    const copied = page.locator('html')
    await expect(copied).toHaveAttribute('data-copied', new RegExp(item))
    await expect(copied).toHaveAttribute('data-copied', /Server: e2e: push refused/)

    await page.evaluate(() => {
      document.execCommand = () => false
    })
    await sheet.getByTestId('unsent-copy-all').click()

    await expect(shown).toContainText(/Could not copy|Kopieren ging nicht/)

    await ctx.close()
  })

  test('E2E-G2-28: discards a refused change and takes the row back', async ({ browser }) => {
    const item = `Regenjacke ${uniq()}`

    const ctx = await browser.newContext()
    const page = await bootPage(ctx)
    await page.setViewportSize({ width: 744, height: 1133 })
    await createTripViaWizard(page, { name: `Discard ${uniq()}` })
    const indicator = page.getByTestId('sync-indicator')
    await expect(indicator).toHaveAttribute('data-state', 'synced')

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
    await expect(indicator.getByTestId('sync-unsent-count')).toBeVisible()
    const row = visiblePage(page).getByTestId(`m4-row-${item}`)
    await expect(row).toBeVisible()

    await indicator.click()
    const sheet = page.getByTestId('sync-detail-sheet')
    const entries = sheet.getByTestId('unsent-entry')
    await expect(entries.first()).toBeVisible()
    await expect(page.locator('ion-modal', { has: sheet })).toHaveAttribute(
      'data-presented',
      'true',
    )
    const count = await entries.count()
    const head = sheet.getByTestId('sync-detail-parked')
    // The sheet hangs from the bottom and follows its content, so the box is read within it.
    const headBox = async () => {
      const own = (await head.boundingBox())!
      return { ...own, y: own.y - (await sheet.boundingBox())!.y }
    }
    const box = await headBox()
    const toast = page.getByTestId('unsent-discard-toast')

    await entries.first().getByTestId('unsent-discard').click()
    await expect(entries).toHaveCount(count - 1)
    await expect(toast).toBeVisible()
    expect(await headBox()).toEqual(box)

    await toast.getByRole('button', { name: /undo|rückgängig/i }).click()
    await expect(entries).toHaveCount(count)
    await expect(toast).toHaveCount(0)

    for (let left = count; left > 0; left--) {
      await entries.first().getByTestId('unsent-discard').click()
      await expect(toast).toHaveAttribute('data-presented', 'true')
      // Ends the six seconds without waiting for them.
      await toast.evaluate((el) => (el as HTMLIonToastElement).dismiss())
      await expect(toast).toHaveCount(0)
      await expect(entries).toHaveCount(left - 1)
    }
    await expect(sheet.getByTestId('unsent-list')).toHaveCount(0)
    await expect(sheet.getByTestId('unsent-empty')).toBeVisible()
    await expect(head).toHaveCount(0)

    await page.getByTestId('sync-detail-close').click()
    await expect(sheet).toBeHidden()
    await expect(row).toHaveCount(0)

    await ctx.close()
  })

  test('E2E-G2-25: sends a refused change again once the server takes it', async ({ browser }) => {
    const trip = `Resend ${uniq()}`
    const first = `Regenjacke ${uniq()}`
    const second = `Zelt ${uniq()}`
    const TRIP_SYNC = '**/api/v1/trips/*/sync'

    const ctx = await browser.newContext()
    const page = await bootPage(ctx)
    await page.setViewportSize({ width: 744, height: 1133 })
    await createTripViaWizard(page, { name: trip })
    const tripPath = new URL(page.url()).pathname
    const indicator = page.getByTestId('sync-indicator')
    await expect(indicator).toHaveAttribute('data-state', 'synced')

    await page.route(TRIP_SYNC, (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({
            status: 422,
            contentType: 'application/json',
            body: JSON.stringify({ error: { code: 'validation', message: 'e2e: push refused' } }),
          })
        : route.continue(),
    )
    const unsentCount = indicator.getByTestId('sync-unsent-count')
    for (const item of [first, second]) {
      const counted = (await unsentCount.count()) ? await unsentCount.innerText() : ''
      await quickAddItem(page, item)
      await expect(unsentCount).not.toHaveText(counted)
    }

    await indicator.click()
    const sheet = page.getByTestId('sync-detail-sheet')
    const entries = sheet.getByTestId('unsent-entry')
    await expect(entries.first()).toContainText(first)
    const count = await entries.count()
    await expect(sheet.getByTestId('sync-detail-parked')).toContainText(String(count))

    // The push is held until the case has looked at the busy sheet.
    let release = () => {}
    const released = new Promise<void>((resolve) => (release = resolve))
    await page.unroute(TRIP_SYNC)
    await page.route(TRIP_SYNC, async (route) => {
      if (route.request().method() === 'POST') await released
      await route.continue()
    })
    const resend = entries.first().getByTestId('unsent-resend')
    // Measured only once the sheet has stopped sliding in.
    await expect(page.locator('ion-modal', { has: sheet })).toHaveAttribute(
      'data-presented',
      'true',
    )
    await expect(resend).toBeInViewport({ ratio: 1 })
    const boxes = async () => ({
      button: await resend.boundingBox(),
      second: await entries.nth(1).boundingBox(),
    })
    const idle = await boxes()
    expect(Math.abs(idle.button!.height - 44)).toBeLessThanOrEqual(SUBPIXEL_NOISE_PX)

    await resend.click()
    await expect(resend).toHaveAttribute('aria-busy', 'true')
    expect(await boxes()).toEqual(idle)

    release()
    await expect(entries.filter({ hasText: first })).toHaveCount(0)
    await expect(sheet.getByTestId('sync-detail-parked')).toContainText(String(count - 1))
    await expect(page.locator('ion-toast')).toContainText(first)

    const ctxB = await browser.newContext()
    const pageB = await bootPage(ctxB, tripPath)
    await expect(visiblePage(pageB).getByTestId(`m4-row-${first}`)).toBeVisible()

    await ctxB.close()
    await ctx.close()
  })

  test('E2E-G2-26: a change whose evidence could not be written is still counted', async ({
    browser,
  }) => {
    const ctx = await browser.newContext()
    const page = await serverModePage(ctx)
    await page.addInitScript(() => {
      const put = IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put = function (...args: Parameters<IDBObjectStore['put']>) {
        if (this.name === 'parked')
          throw new DOMException('refused by the test', 'QuotaExceededError')
        return put.apply(this, args)
      }
    })
    await page.goto('/')
    await createTripViaWizard(page, { name: `Unwritten ${uniq()}` })
    const indicator = page.getByTestId('sync-indicator')
    await expect(indicator).toHaveAttribute('data-state', 'synced')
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
    await quickAddItem(page, `Regenjacke ${uniq()}`)
    await refused
    await expect(indicator.getByTestId('sync-unsent-count')).toBeVisible()

    await indicator.click()

    const sheet = page.getByTestId('sync-detail-sheet')
    await expect(sheet.getByTestId('unsent-incomplete')).toBeVisible()
    await expect(sheet.getByTestId('sync-detail-title')).toHaveText('Not everything was sent')
    await expect(sheet.getByTestId('unsent-empty')).toHaveCount(0)

    await ctx.close()
  })

  test('E2E-G2-27: a change the server only knows already is listed, not taken as applied', async ({
    browser,
  }) => {
    const item = `Regenjacke ${uniq()}`
    const TRIP_SYNC = '**/api/v1/trips/*/sync'

    const ctx = await browser.newContext()
    const page = await bootPage(ctx)
    await createTripViaWizard(page, { name: `Unconfirmed ${uniq()}` })
    const tripPath = new URL(page.url()).pathname
    const indicator = page.getByTestId('sync-indicator')
    await expect(indicator).toHaveAttribute('data-state', 'synced')

    // An older server's answer to a replay: it does not name the recorded outcome (Sync-API §5.1).
    await page.route(TRIP_SYNC, (route) => {
      if (route.request().method() !== 'POST') return route.continue()
      const { mutations } = route.request().postDataJSON() as {
        mutations: { mutation_id: string }[]
      }
      return route.fulfill({
        json: {
          results: mutations.map(({ mutation_id }) => ({ mutation_id, outcome: 'duplicate' })),
          pull_hint: { next_cursor: 0 },
        },
      })
    })
    await quickAddItem(page, item)

    await indicator.click()
    const sheet = page.getByTestId('sync-detail-sheet')
    const entry = sheet.getByTestId('unsent-entry').filter({ hasText: item })
    await expect(entry.getByTestId('unsent-reason')).toContainText('does not say whether')
    await expect(entry.getByTestId('unsent-refused-again')).toHaveCount(0)

    await page.unroute(TRIP_SYNC)
    await entry.getByTestId('unsent-resend').click()
    await expect(entry).toHaveCount(0)

    const ctxB = await browser.newContext()
    const pageB = await bootPage(ctxB, tripPath)
    await expect(visiblePage(pageB).getByTestId(`m4-row-${item}`)).toBeVisible()

    await ctxB.close()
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
    // The first pull follows the start's own reading, which is to succeed here.
    const pulled = page.waitForResponse('**/api/v1/master/sync?*')
    await page.goto('/')
    await pulled
    const indicator = page.getByTestId('sync-indicator')
    await expect(indicator).toHaveAttribute('data-state', 'synced')
    await page.evaluate(() => sessionStorage.setItem('e2e-refuse-parked', '1'))

    await indicator.click()

    const sheet = page.getByTestId('sync-detail-sheet')
    await expect(sheet.getByTestId('unsent-unknown')).toBeVisible()
    await expect(sheet.getByTestId('unsent-empty')).toHaveCount(0)
    await expect(sheet.getByTestId('sync-detail-title')).toHaveText('Maybe not everything was sent')
    await expect(sheet.getByTestId('sync-detail-glyph')).toHaveClass(/unsent/)

    await ctx.close()
  })

  test('E2E-G2-23: the sheet opens before the parked changes are read, and stays in view', async ({
    browser,
  }) => {
    const ctx = await browser.newContext()
    const page = await serverModePage(ctx)
    await page.addInitScript(() => {
      // Holds the read of the parked store until the case releases it.
      const getAll = IDBIndex.prototype.getAll
      IDBIndex.prototype.getAll = function (...args: Parameters<IDBIndex['getAll']>) {
        const request = getAll.apply(this, args)
        if (!sessionStorage.getItem('e2e-hold-parked') || this.objectStore.name !== 'parked') {
          return request
        }
        const held = { result: undefined, onsuccess: null } as unknown as IDBRequest
        const released = new Promise<void>((resolve) =>
          window.addEventListener('e2e-release-parked', () => resolve(), { once: true }),
        )
        request.onsuccess = async () => {
          await released
          Object.assign(held, { result: request.result })
          held.onsuccess?.(new Event('success'))
        }
        return held
      }
    })
    await page.goto('/')
    const indicator = page.getByTestId('sync-indicator')
    await expect(indicator).toHaveAttribute('data-state', 'synced')
    await page.evaluate(() => sessionStorage.setItem('e2e-hold-parked', '1'))

    await indicator.click()

    const sheet = page.getByTestId('sync-detail-sheet')
    await expect(sheet.getByTestId('unsent-reading')).toBeVisible()
    await expect(sheet.getByTestId('sync-detail-title')).toHaveText('Checking…')
    const last = sheet.getByTestId('sync-detail-master-conflicts')
    await expect(last).toBeInViewport({ ratio: 1 })

    await page.evaluate(() => window.dispatchEvent(new Event('e2e-release-parked')))

    await expect(sheet.getByTestId('unsent-empty')).toBeVisible()
    await expect(sheet.getByTestId('sync-detail-title')).toHaveText('Synced')
    await expect(last).toBeInViewport({ ratio: 1 })

    await ctx.close()
  })

  test('E2E-G2-24: a queue the device could not read at start is said, then read and sent when the app comes back', async ({
    browser,
  }) => {
    const item = `Regenjacke ${uniq()}`
    const ctx = await browser.newContext()
    const page = await bootPage(ctx)
    await createTripViaWizard(page, { name: `Unread ${uniq()}` })
    const indicator = page.getByTestId('sync-indicator')
    await expect(indicator).toHaveAttribute('data-state', 'synced')

    // The change stays queued: its push never arrives.
    const TRIP_SYNC = '**/api/v1/trips/*/sync'
    await page.route(TRIP_SYNC, (route) =>
      route.request().method() === 'POST' ? route.abort() : route.continue(),
    )
    await quickAddItem(page, item)
    await expect(indicator.getByTestId('sync-queue-count')).toHaveText(/[1-9]/)

    // The next start cannot read the queue; every pull is answered.
    await page.addInitScript(() => {
      const getAll = IDBIndex.prototype.getAll
      IDBIndex.prototype.getAll = function (...args: Parameters<IDBIndex['getAll']>) {
        if (sessionStorage.getItem('e2e-refuse-pending') && this.objectStore.name === 'pending') {
          throw new DOMException('refused by the test', 'UnknownError')
        }
        return getAll.apply(this, args)
      }
    })
    await page.evaluate(() => sessionStorage.setItem('e2e-refuse-pending', '1'))
    await page.reload()

    await expect(indicator).toHaveAttribute('data-state', 'unread')
    await indicator.click()
    const sheet = page.getByTestId('sync-detail-sheet')
    await expect(sheet.getByTestId('sync-detail-title')).toHaveText('Maybe not everything was sent')
    await expect(sheet.getByTestId('unsent-unknown')).toBeVisible()
    await expect(sheet.getByTestId('unsent-empty')).toHaveCount(0)
    await page.getByTestId('sync-detail-close').click()
    await expect(sheet).toBeHidden()

    await page.unroute(TRIP_SYNC)
    const sent = page.waitForRequest(
      (r) => r.method() === 'POST' && /\/trips\/[^/]+\/sync$/.test(r.url()),
    )
    await page.evaluate(() => {
      sessionStorage.removeItem('e2e-refuse-pending')
      window.dispatchEvent(new Event('online'))
    })

    expect((await sent).postData()).toContain(item)
    await expect(indicator).toHaveAttribute('data-state', 'synced')
    await expect(indicator.getByTestId('sync-queue-count')).toHaveCount(0)

    await ctx.close()
  })
})
