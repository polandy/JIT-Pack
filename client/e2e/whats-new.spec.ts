import { expect, test, visiblePage } from './fixtures'
import { EVERY_SIDE, reach } from './helpers/reach'
import { newsSection, seedSeen, seenVersion, serveRelease } from './helpers/whatsNew'
import { PATH } from './routes'

/**
 * G-25 — what is new, once after an update.
 *
 * Each case sets the release it is served as, so an update is the next `goto` and never a wait. An absence is
 * asserted only after the version it stands for has been judged, which the stored version shows.
 */

const PHONE = { width: 390, height: 844 }
const NARROW = { width: 320, height: 640 }

const V4 = newsSection('0.4.0', 'Old news')
const V5 = newsSection('0.5.0', 'Choose a destination')
const V6 = newsSection('0.6.0', 'Print the list', 'Second', 'Third', 'Fourth')
const V7 = newsSection('0.7.0', 'Share a trip')
const V8 = newsSection('0.8.0', 'Plan the meals')

test.describe('G-25 what is new', () => {
  test.beforeEach(async ({ page, seedMode }) => {
    await page.setViewportSize(PHONE)
    await seedMode({ mode: 'local' })
  })

  test('E2E-G25-01: the first use shows nothing and stores the version, the next update shows its news @local', async ({
    page,
  }) => {
    await serveRelease(page, 'v0.5.0', [V5, V4])
    await page.goto(PATH.dashboard)
    await expect.poll(() => seenVersion(page)).toBe('0.5.0')
    await expect(page.getByTestId('whats-new-notice')).toHaveCount(0)

    await serveRelease(page, 'v0.6.0', [V6, V5, V4])
    await page.goto(PATH.dashboard)
    const notice = page.getByTestId('whats-new-notice')
    await expect(notice).toBeVisible()
    await expect(notice).toContainText('New in version 0.6')
    await expect(notice).toContainText('Print the list')
    await expect(page.getByTestId('whats-new-spoken')).toHaveText(
      'New in version 0.6. Print the list',
    )
    expect(await reach(page.getByTestId('whats-new-open'))).toEqual(EVERY_SIDE)
    expect(await reach(page.getByTestId('whats-new-dismiss'))).toEqual(EVERY_SIDE)
  })

  test('E2E-G25-02: closing the notice moves nothing, and it does not come back @local', async ({
    page,
  }) => {
    await serveRelease(page, 'v0.4.0', [V4])
    await page.goto(PATH.dashboard)
    await expect.poll(() => seenVersion(page)).toBe('0.4.0')
    await serveRelease(page, 'v0.5.0', [V5, V4])
    await page.goto(PATH.dashboard)
    const notice = page.getByTestId('whats-new-notice')
    await expect(notice).toBeVisible()
    // Drawn is not seen: only the answer stores the version.
    expect(await seenVersion(page)).toBe('0.4.0')

    const outlet = page.locator('ion-router-outlet')
    const before = await outlet.boundingBox()
    await page.getByTestId('whats-new-dismiss').click()
    await expect(notice).toBeHidden()
    expect(await outlet.boundingBox()).toEqual(before)
    await expect(page.getByTestId('header-title')).toBeFocused()
    expect(await seenVersion(page)).toBe('0.5.0')

    await page.reload()
    await expect(visiblePage(page)).toBeVisible()
    await expect(notice).toHaveCount(0)
  })

  test('E2E-G25-03: Escape closes the notice @local', async ({ page }) => {
    await serveRelease(page, 'v0.4.0', [V4])
    await page.goto(PATH.trips)
    await expect.poll(() => seenVersion(page)).toBe('0.4.0')
    await serveRelease(page, 'v0.5.0', [V5, V4])
    await page.goto(PATH.trips)
    await expect(page.getByTestId('whats-new-notice')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('whats-new-notice')).toBeHidden()
    expect(await seenVersion(page)).toBe('0.5.0')
  })

  test('E2E-G25-04: skipped versions come as one notice, three versions at most, the rest one tap further @local', async ({
    page,
  }) => {
    await serveRelease(page, 'v0.4.0', [V4])
    await page.goto(PATH.dashboard)
    await expect.poll(() => seenVersion(page)).toBe('0.4.0')
    await serveRelease(page, 'v0.8.0', [V8, V7, V6, V5, V4])
    await page.goto(PATH.dashboard)
    await expect(page.getByTestId('whats-new-notice')).toContainText('New since version 0.4')
    await page.getByTestId('whats-new-open').click()

    const sheet = page.getByTestId('whats-new-modal')
    const versions = sheet.getByTestId('whats-new-version')
    await expect(sheet.getByTestId('whats-new-title')).toBeFocused()
    await expect(versions).toHaveCount(3)
    await expect(versions.nth(0)).toContainText('Version 0.8')
    await expect(versions.nth(2)).toContainText('Version 0.6')
    // Version 0.6 has four points; the notice's list carries three of each.
    await expect(versions.nth(2).getByTestId('whats-new-point')).toHaveCount(3)
    // Below the newest, the place is left out until the whole list is asked for.
    await expect(versions.nth(0)).toContainText('Trips > a trip')
    await expect(versions.nth(2)).not.toContainText('Trips > a trip')

    await sheet.getByTestId('whats-new-all').click()
    await expect(versions).toHaveCount(5)
    await expect(versions.nth(2).getByTestId('whats-new-point')).toHaveCount(4)
    await expect(versions.nth(2)).toContainText('Trips > a trip')

    await page.keyboard.press('Escape')
    await expect(sheet).toBeHidden()
    await expect(page.getByTestId('header-title')).toBeFocused()
    expect(await seenVersion(page)).toBe('0.8.0')
  })

  test('E2E-G25-05: a rollback shows nothing, and the update after it nothing twice @local', async ({
    page,
  }) => {
    await serveRelease(page, 'v0.6.0', [V6, V5])
    await page.goto(PATH.dashboard)
    await expect.poll(() => seenVersion(page)).toBe('0.6.0')

    for (const [version, sections] of [
      ['v0.5.0', [V5]],
      ['v0.6.0', [V6, V5]],
    ] as const) {
      await serveRelease(page, version, [...sections])
      await page.goto(PATH.dashboard)
      await expect(page.getByTestId('header-title')).toBeVisible()
      await expect(page.getByTestId('whats-new-notice')).toHaveCount(0)
      expect(await seenVersion(page)).toBe('0.6.0')
    }

    // The signal that the notice could have shown: the next release does.
    await serveRelease(page, 'v0.7.0', [V7, V6, V5])
    await page.goto(PATH.dashboard)
    await expect(page.getByTestId('whats-new-notice')).toContainText('Share a trip')
  })

  test('E2E-G25-06: a release without points shows nothing and is stored @local', async ({
    page,
  }) => {
    await serveRelease(page, 'v0.4.0', [V4])
    await page.goto(PATH.dashboard)
    await expect.poll(() => seenVersion(page)).toBe('0.4.0')
    await serveRelease(page, 'v0.4.1', [newsSection('0.4.1'), V4])
    await page.goto(PATH.dashboard)
    await expect.poll(() => seenVersion(page)).toBe('0.4.1')
    await expect(page.getByTestId('whats-new-notice')).toHaveCount(0)
  })

  test('E2E-G25-07: the full list opens from the version number, beside the page on a wide window @local', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await serveRelease(page, 'v0.6.0', [V6, V5])
    await page.goto(PATH.settings)
    const row = visiblePage(page).getByTestId('settings-whats-new')
    await expect(row).toContainText('Version 0.6 and earlier')
    await row.click()

    const panel = page.getByTestId('whats-new-panel')
    await expect(panel.getByTestId('whats-new-title')).toBeFocused()
    await expect(panel.getByTestId('whats-new-version')).toHaveCount(2)
    await expect(panel.getByTestId('whats-new-point')).toHaveCount(5)

    await panel.getByTestId('whats-new-done').click()
    await expect(panel).toHaveCount(0)
    await expect(row).toBeFocused()

    // A build without a release version has no list to offer.
    await serveRelease(page, 'dev', [V6, V5])
    await page.goto(PATH.settings)
    await expect(visiblePage(page).getByTestId('settings-section-about')).toBeVisible()
    await expect(page.getByTestId('settings-whats-new')).toHaveCount(0)
  })

  test('E2E-G25-08: the notice and its list fit a 320 px screen @local', async ({ page }) => {
    await page.setViewportSize(NARROW)
    await serveRelease(page, 'v0.4.0', [V4])
    await page.goto(PATH.dashboard)
    await expect.poll(() => seenVersion(page)).toBe('0.4.0')
    await serveRelease(page, 'v0.6.0', [V6, V5, V4])
    await page.goto(PATH.dashboard)

    const fits = (testid: string) =>
      page.getByTestId(testid).evaluate((element) => {
        const parts = [element, ...element.querySelectorAll('button, strong, h1, h3, p')]
        return parts.every((part) => {
          const { left, right } = part.getBoundingClientRect()
          return left >= 0 && right <= window.innerWidth
        })
      })
    await expect(page.getByTestId('whats-new-notice')).toBeVisible()
    expect(await fits('whats-new-notice')).toBe(true)
    await page.getByTestId('whats-new-open').click()
    await expect(page.getByTestId('whats-new-title')).toBeFocused()
    expect(await fits('whats-new-modal')).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(NARROW.width)
  })

  test('E2E-G25-09: a key that ends the start animation leaves the notice standing @local', async ({
    page,
    seedMode,
  }) => {
    await page.clock.install({ time: new Date('2026-10-08T08:00:00+02:00') })
    await page.clock.pauseAt(new Date('2026-10-08T08:00:01+02:00'))
    await seedMode({ mode: 'local', splash: true })
    await seedSeen(page, '0.4.0')
    await serveRelease(page, 'v0.5.0', [V5, V4])
    await page.goto(PATH.dashboard)
    await expect(page.getByTestId('splash')).toHaveAttribute('data-phase', 'intro')
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('splash')).toHaveCount(0)
    await expect(page.getByTestId('whats-new-notice')).toBeVisible()
    expect(await seenVersion(page)).toBe('0.4.0')

    await page.keyboard.press('Escape')
    await expect(page.getByTestId('whats-new-notice')).toBeHidden()
    expect(await seenVersion(page)).toBe('0.5.0')
  })

  test('E2E-G25-10: a banner outranks the news, which wait unanswered for the account signed in @local', async ({
    page,
    seedMode,
  }) => {
    const ACCOUNT = 'demo-account'
    await seedMode({ mode: 'server' })
    await page.addInitScript((sub) => {
      const access = ['e30', btoa(JSON.stringify({ sub })), 'x'].join('.')
      const tokens = {
        access_token: access,
        refresh_token: 'r',
        expires_at: Date.now() + 3_600_000,
      }
      localStorage.setItem('jitpack_tokens', JSON.stringify(tokens))
    }, ACCOUNT)
    await seedSeen(page, '0.4.0', ACCOUNT)
    await serveRelease(page, 'v0.5.0', [V5, V4])
    // No instance answers, which is what raises the banner (G-24).
    await page.route('**/api/v1/**', (route) => route.abort('connectionrefused'))
    await page.goto(PATH.dashboard)

    const notice = page.getByTestId('whats-new-notice')
    await expect(page.getByTestId('unreachable-banner')).toBeVisible()
    // Its slot is there, as the news are this account's; what stands on it is the banner.
    await expect(notice).toHaveCount(1)
    await expect(notice).toBeHidden()

    await page.getByTestId('tab-trips').click()
    await expect(page.getByTestId('header-title')).toHaveText('Trips')
    await expect(notice).toHaveCount(0)
    expect(await seenVersion(page, ACCOUNT)).toBe('0.4.0')
  })
})
