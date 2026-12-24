/**
 * Fixtures for the multi-identity project (`server`, UI-Test-Spec §2.3).
 *
 * The one thing this file exists for is `loginAs`: a page that is a
 * *particular person*. Everything the project can prove that `single`
 * cannot — whose name is on a claimed row, who packed an item, who may take
 * a row over — rests on two contexts holding two different sessions.
 *
 * The login is driven, never seeded. Writing a token into localStorage
 * would skip the whole broker path (ADR-007: code + PKCE verifier →
 * exchange → JIT provisioning), and that path is itself under test here —
 * the display name every later assertion reads is the one UserInfo
 * supplied.
 */

import { expect, type BrowserContext, type Locator, type Page } from '@playwright/test'

import { seed, visiblePage } from '../fixtures'

/** The mock IdP's accounts (e2e/server/mockIdp.mjs). */
export type Account =
  | 'alice'
  | 'bob'
  | 'carol'
  | 'dave'
  | 'erin'
  | 'frank'
  | 'gina'
  | 'hana'
  | 'ida'
  | 'jonas'
  | 'lena'
  | 'mira'
  | 'nora'
  | 'olga'
  | 'paul'

/** The display names those accounts carry into the app via UserInfo. */
export const ACCOUNT_NAMES: Record<Account, string> = {
  alice: 'Alice',
  bob: 'Bob',
  carol: 'Carol',
  dave: 'Dave',
  erin: 'Erin',
  frank: 'Frank',
  gina: 'Gina',
  hana: 'Hana',
  ida: 'Ida',
  jonas: 'Jonas',
  lena: 'Lena',
  mira: 'Mira',
  nora: 'Nora',
  olga: 'Olga',
  paul: 'Paul',
}

/**
 * Log a fresh page in as `account` and leave it on the dashboard.
 *
 * The flow is the real one end to end: the app finds no session, sends the
 * page to M1's login, the login redirects to the IdP, the IdP redirects
 * back with a code, and the callback exchanges it. Nothing here waits for a
 * duration — each step is awaited on the element or the page that proves
 * the previous one landed.
 */
export async function loginAs(
  context: BrowserContext,
  account: Account,
  /** The device's language (NFR-4.12); the suite's default is English. */
  locale?: 'en' | 'de',
): Promise<Page> {
  const page = await context.newPage()
  await seed(page, { mode: 'server', locale })
  await page.goto('/')

  // App.vue: server mode + no tokens + the server offers OIDC → /login.
  await expect(visiblePage(page).getByTestId('login-action')).toBeVisible()
  await page.getByTestId('login-action').click()

  // The browser is at the IdP now, off the app's origin entirely.
  await page.getByTestId(`idp-login-${account}`).click()

  // The callback replaces itself with the dashboard once the exchange is
  // done, so the greeting is the proof that a session exists.
  await expect(visiblePage(page).getByTestId('dashboard')).toBeVisible()
  return page
}

/**
 * Dismiss a notice by its one button and wait until the server has it read.
 *
 * A notice is read only once dismissed (G-23), and an unread one is shown
 * again on the account's next load — so a case that leaves its notice standing
 * puts it in front of its own next run. The button is the notice's *Open*
 * where it has a target, and leads there.
 */
export async function dismissNotice(page: Page, notice: Locator) {
  const read = page.waitForResponse(
    (r) => r.url().includes('/api/v1/notifications/') && r.url().endsWith('/read'),
  )
  await notice.getByRole('button').click()
  expect((await read).ok()).toBe(true)
}

/**
 * Add a member to a trip through M4's own roster screen (FR-4.5).
 *
 * Every case in this project that needs two people on one trip goes through
 * here rather than seeding a membership row: P-3 makes the membership the
 * thing that opens the trip partition at all, so a fast path would skip the
 * mechanism half these cases rest on.
 */
export async function shareWith(page: Page, tripPath: string, name: string): Promise<void> {
  await page.goto(`${tripPath}/members`)
  await visiblePage(page).getByTestId('members-add').click()
  await page.locator('ion-popover ion-select-popover ion-item').filter({ hasText: name }).click()
  await expect(visiblePage(page).getByTestId(`member-row-${name}`)).toBeVisible()
}
