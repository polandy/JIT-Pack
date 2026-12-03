import { readFile } from 'node:fs/promises'

import type { Page, WebSocketRoute } from '@playwright/test'

import {
  chooseBarEntry,
  addInComposer,
  test,
  expect,
  seed,
  addPosition,
  backToTemplateList,
  createTemplate,
  createTripFollowingGroup,
  createTripViaWizard,
  chooseInSelect,
  expectTripOpen,
  visiblePage,
  tripAction,
  writesLanded,
} from '../fixtures'
import { FOR_WHOM_M5, assignTraveler, row } from '../helpers/m4'
import { bootPage, packItem, quickAddItem, uniq, watchSubscribed } from '../serverMode'
import { PATH } from '../routes'
import { API } from '../../src/api/routes'
import { openLocalSyncDetail, openTripView } from '../helpers/trips'
import { openListComposer } from '../helpers/composer'

// Both sync endpoints, whichever partition: the path leads with its scope
// (NFR-4.14, ADR-027), so no single prefix covers them.
const SYNC_PATH = /\/api\/v1\/(?:trips\/[^/]+|master)\/sync/

/** The sync endpoint of the trip at `tripPath`, an app path `/trips/<id>…`. */
function tripSyncOf(tripPath: string): string {
  return API.tripSync(tripPath.split('/')[2]!)
}

/**
 * The next pull of `endpoint` that ends its feed: a page with `has_more` false
 * and, when `withChanges`, at least one change in it.
 *
 * The completion signal for a case that waits on a pull: armed before the
 * action that starts it, then the screen is asserted at the default deadline,
 * which then only covers applying and painting rows already received. A long
 * deadline instead would be a guess at how slow the runner is.
 */
function feedDrained(page: Page, endpoint: string, withChanges = false): Promise<void> {
  return page
    .waitForResponse(async (r) => {
      if (r.request().method() !== 'GET' || new URL(r.url()).pathname !== endpoint) return false
      if (!r.ok()) return false
      const body = (await r.json()) as { has_more: boolean; changes: unknown[] }
      return !body.has_more && (!withChanges || body.changes.length > 0)
    })
    .then(() => undefined)
}

/**
 * Backend-backed sync (UI-Test-Spec §2.2, mode `single`) — the first unit
 * that runs against a real `jitpackd`.
 *
 * Harness (reused by later backend-backed units, Track C included): the
 * `single` Playwright project boots one Single-User jitpackd per run on a
 * fresh temp-file database (playwright.config.ts), and `vite preview`
 * proxies /api, /ws and /health to it (vite.config.ts) because the API is
 * same-origin-only. The client is seeded into its `server` mode with no
 * server URL, so it talks to the preview origin exactly the way a real
 * deployment talks to nginx. Single-User discovery is the app's own:
 * `/api/v1/auth/config` answers 501, so no login is offered and the app
 * lands on M1 (invariant 5).
 *
 * Isolation: the database lives for the whole run, so every test builds its
 * world under names unique to that test — the master partition (items,
 * trips) is shared state here, unlike in the `local` units.
 *
 * Honesty notes (also in dev-docs/e2e-ledger/):
 *  - Both browser contexts are the same Single-User identity. The
 *    multi-context cases prove real-time convergence over the wire, not
 *    multi-identity semantics (locks, attribution) — those live in the
 *    `server` project (e2e/server/, ADR-029).
 *  - A reconnect drain exists (Sync-API P-1): a socket that dies is dialled
 *    again with backoff, and every open after the first pulls the master
 *    partition and every subscribed trip; the `online`, `visibilitychange`
 *    and `pageshow` events do the same without waiting for the socket.
 *    E2E-G2-13/14 below drive it. The queue also moves on the app's next own
 *    action.
 */

/**
 * Walk M3 to step 4 for a new trip in `series`, carrying `item` as an
 * FR-27.3 single item, and read FR-14.2's history hint off its row.
 *
 * The hint is a button: reading it is half the promise, and taking it is
 * the other half — "one-tap default" is what the FR actually says.
 */
async function expectHistoryHint(page: Page, series: string, item: string, ...expected: string[]) {
  const [...years] = expected.slice(0, -1)
  const suggested = expected[expected.length - 1]!

  // Reached the way the app reaches it, not by a reload: M3 is where the
  // person already in the app ends up, and a fresh document would be a
  // different device than the one the case is about.
  await page.getByTestId('rail-trips').click()
  await visiblePage(page).getByTestId('trips-new').click()
  await expect(visiblePage(page).getByTestId('wizard-step-1')).toBeVisible()
  await visiblePage(page).getByTestId('wizard-name').locator('input').fill(`Nächstes Jahr ${item}`)
  await visiblePage(page).getByTestId('wizard-more').click()
  await chooseInSelect(page, 'wizard-series', series)
  await visiblePage(page).getByTestId('wizard-next').click()
  await visiblePage(page).getByTestId('wizard-next').click()

  await visiblePage(page).getByTestId('wizard-item-search').fill(item)
  await visiblePage(page).getByTestId('wizard-item-suggestions').getByText(item).click()
  await visiblePage(page).getByTestId('wizard-next').click()
  await expect(visiblePage(page).getByTestId('wizard-step-4')).toBeVisible()

  const hint = visiblePage(page).getByTestId('wizard-history-hint')
  for (const year of years) await expect(hint).toContainText(year)

  // The generated row starts at one; the tap is what makes the history a
  // default rather than a remark.
  await expect(visiblePage(page).getByTestId('wizard-review-qty')).toHaveText('1')
  await hint.click()
  await expect(visiblePage(page).getByTestId('wizard-review-qty')).toHaveText(suggested)
}

/**
 * Prove this page's **master** partition holds the trip before the network
 * is taken away.
 *
 * A page booted straight at a trip URL loads only the *trip* partition; M2's
 * list comes from the master one, and whether that pull has landed is luck.
 * If it has not, it may never land after going offline, and `reopenTrip` then
 * searches an empty list and reports the absence as a sync failure — a flake
 * that passes only on the retry. Asserting the rendered row makes the
 * precondition a fact, and changes nothing about what the cases themselves
 * prove.
 */
async function warmTripList(page: Page, tripName: string): Promise<void> {
  await page.getByTestId('header-back').click()
  await visiblePage(page).getByTestId('trips-filter-planned').click()
  await expect(visiblePage(page).getByTestId(`trip-row-${tripName}`)).toBeVisible()
  await visiblePage(page).getByTestId(`trip-row-${tripName}`).click()
  // The row opens the view the trip's dates decide (FR-29.7) — on this
  // device's first visit to an empty list, the ideas — so M4 is asked for.
  await openTripView(page, 'packing')
  await expect(visiblePage(page).getByTestId('m4-fab')).toBeVisible()
}

/** Rename the trip through M22's editor (FR-2.7); commits on blur. */
async function renameTrip(page: Page, name: string) {
  await tripAction(page, 'edit')
  const field = visiblePage(page).getByTestId('trip-edit-name').locator('input')
  await expect(field).toBeVisible()
  await field.fill(name)
  await field.blur()
  await page.getByTestId('header-back').click()
  await expect(visiblePage(page).getByTestId('m4-fab')).toBeVisible()
}

/** Leave M4 for the trip list and re-open the trip — M4's mount drains. */
async function reopenTrip(page: Page, tripName: string) {
  await page.getByTestId('header-back').click()
  // The wizard creates *planning* trips and M2 opens on Active — the row
  // lives behind the Planned segment (same lesson as the M18 unit).
  await visiblePage(page).getByTestId('trips-filter-planned').click()
  await expect(visiblePage(page).getByTestId(`trip-row-${tripName}`)).toBeVisible()
  await visiblePage(page).getByTestId(`trip-row-${tripName}`).click()
  // The row opens the view the trip's dates decide (FR-29.7) — on this
  // device's first visit to an empty list, the ideas — so M4 is asked for.
  await openTripView(page, 'packing')
  await expect(visiblePage(page).getByTestId('m4-fab')).toBeVisible()
}

/**
 * Settled means: the registration is active *and* this page is controlled —
 * both real lifecycle signals, never a wait. Same shape as the E2E-PWA unit;
 * it is repeated rather than shared because the two files have no common
 * helper module and one import across projects would couple them.
 */
async function serviceWorkerControlsPage(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
    if (navigator.serviceWorker.controller) return
    await new Promise<void>((resolve) =>
      navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }),
    )
  })
}

test.describe('Single-User backend sync @single', () => {
  // Every case boots at least two documents and builds its world through
  // the UI over a real network stack — the §2.4 cost, paid knowingly.
  test.slow()

  /**
   * E2E-FLOW-01 (partial: convergence half; no locks/attribution — same
   * Single-User identity in both contexts). Context A packs; context B's
   * open packing list reflects it without a reload, via the WS ping.
   */
  test('E2E-FLOW-01: a pack on one device arrives on another without reload', async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Elba ${id}`
    const item = `Zelt-${id}`

    const ctxA = await browser.newContext()
    const pageA = await bootPage(ctxA)
    const tripPath = await createTripViaWizard(pageA, { name: trip })
    await quickAddItem(pageA, item)

    const ctxB = await browser.newContext()
    const pageB = await ctxB.newPage()
    await seed(pageB, { mode: 'server' })
    const subscribedB = watchSubscribed(pageB)
    await pageB.goto(tripPath)
    // The row arriving proves the pull; the presence frame proves the
    // subscription — the pull alone would leave the WS half unproven.
    await expect(visiblePage(pageB).getByTestId(`m4-row-${item}`)).toBeVisible()
    await subscribedB

    await packItem(pageA, item)

    // FR-25.2: on B the packed row leaves the open list and the reveal bar
    // appears — the positive signal that the state *arrived*, not merely
    // that something vanished.
    await expect(visiblePage(pageB).getByTestId('m4-done-bar')).toBeVisible()
    await expect(visiblePage(pageB).getByTestId(`m4-row-${item}`)).toBeHidden()

    await ctxA.close()
    await ctxB.close()
  })

  /**
   * E2E-G3-01 (partial) + E2E-G3-03 (G-3): a row somebody else is packing
   * names its holder, and is read-only one tap deeper.
   *
   * Both contexts are the same Single-User identity, so this does not
   * prove *whose* name is rendered — it proves the mechanism: B never
   * claimed the row, so B's client treats the claim as foreign, exactly
   * as it would a second account's. What is asserted is the pair that was
   * missing, the padlock's name and the sheet's refusal, not the identity
   * semantics the `server` project owns.
   */
  test('E2E-G3-01, E2E-G3-03: a row another device is packing names its holder and refuses edits', async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Sils ${id}`
    const item = `Stirnlampe-${id}`

    const ctxA = await browser.newContext()
    const pageA = await bootPage(ctxA)
    const tripPath = await createTripViaWizard(pageA, { name: trip })
    await quickAddItem(pageA, item)

    const ctxB = await browser.newContext()
    const pageB = await ctxB.newPage()
    await seed(pageB, { mode: 'server' })
    const subscribedB = watchSubscribed(pageB)
    await pageB.goto(tripPath)
    await expect(visiblePage(pageB).getByTestId(`m4-row-${item}`)).toBeVisible()
    await subscribedB

    // A claims the row (FR-5.2), through the row menu M4 offers.
    await visiblePage(pageA).getByTestId(`m4-row-${item}`).dispatchEvent('contextmenu')
    await expect(pageA.locator('ion-action-sheet')).toBeVisible()
    await pageA
      .locator('ion-action-sheet')
      .getByRole('button', { name: /^pack$/i })
      .click()
    await expect(pageA.locator('ion-action-sheet')).toHaveCount(0)

    // G-3 on B: the row says who has it, not merely that it is unavailable.
    const rowB = visiblePage(pageB).getByTestId(`m4-row-${item}`)
    await expect(rowB.getByTestId('m4-lock-note')).toBeVisible()
    await expect(rowB.getByTestId('m4-lock-note')).toContainText(/packing this right now/i)

    // One tap deeper the sheet names the holder too, and still does not
    // hand the row over.
    await rowB.click()
    await expect(pageB.getByTestId('m5-sheet')).toBeVisible()
    await expect(pageB.getByTestId('m5-lock')).toContainText(/packing this right now/i)
    await expect(pageB.getByTestId('m5-name')).toHaveText(item)
    // The controls are gone rather than dimmed — nothing to tap and lose.
    await expect(pageB.getByTestId('m5-skip')).toHaveCount(0)
    await expect(pageB.getByTestId('m5-note-add')).toHaveCount(0)
    // The pack switch stays on screen and stops writing instead of vanishing.
    await expect(pageB.getByTestId('m5-pack-toggle')).toBeDisabled()
    await pageB.getByTestId('m5-details').click()
    await expect(pageB.getByTestId('m5-late')).toBeDisabled()

    // A, who holds it, keeps every control: the lock is for the others.
    await visiblePage(pageA).getByTestId(`m4-row-${item}`).click()
    await expect(pageA.getByTestId('m5-sheet')).toBeVisible()
    await expect(pageA.getByTestId('m5-lock')).toHaveCount(0)
    await expect(pageA.getByTestId('m5-skip')).toBeVisible()

    await ctxA.close()
    await ctxB.close()
  })

  /**
   * E2E-G3-02 (G-3, FR-5.7): where there is no second account, a claimed
   * row offers no way past the claim.
   *
   * This is the half of FR-5.7 that *can* run here, and the reason the
   * other half cannot is worth stating: both contexts are the same
   * Single-User identity, so a takeover would be a takeover of one's own
   * claim, which the server refuses by design. The taking-over path lives
   * in the `server` project, exactly as E2E-G3-01's identity half does.
   * What is asserted here is the G-8 promise — the surface is *absent*,
   * not shown and then refused.
   */
  test('E2E-G3-01, E2E-G3-02: a claimed row offers no takeover where there is no second account', async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Maloja ${id}`
    const item = `Pickel-${id}`

    const ctxA = await browser.newContext()
    const pageA = await bootPage(ctxA)
    const tripPath = await createTripViaWizard(pageA, { name: trip })
    await quickAddItem(pageA, item)

    const ctxB = await browser.newContext()
    const pageB = await ctxB.newPage()
    await seed(pageB, { mode: 'server' })
    const subscribedB = watchSubscribed(pageB)
    await pageB.goto(tripPath)
    await expect(visiblePage(pageB).getByTestId(`m4-row-${item}`)).toBeVisible()
    await subscribedB

    await visiblePage(pageA).getByTestId(`m4-row-${item}`).dispatchEvent('contextmenu')
    await expect(pageA.locator('ion-action-sheet')).toBeVisible()
    await pageA
      .locator('ion-action-sheet')
      .getByRole('button', { name: /^pack$/i })
      .click()
    await expect(pageA.locator('ion-action-sheet')).toHaveCount(0)

    // The positive signal the absence below needs: the row really is
    // claimed on B, so "no menu" is the mode gate rather than an unread
    // row or a row that never arrived.
    const rowB = visiblePage(pageB).getByTestId(`m4-row-${item}`)
    await expect(rowB.getByTestId('m4-lock-note')).toBeVisible()

    await rowB.dispatchEvent('contextmenu')
    await expect(pageB.locator('ion-action-sheet')).toHaveCount(0)

    await ctxA.close()
    await ctxB.close()
  })

  /**
   * E2E-G2-01 (queue half) + E2E-FLOW-06 (NFR-4.1, G-2, G-5): offline edits
   * queue and are announced; the queue drains on the app's next own action
   * once the network is back; the server converges.
   */
  test('E2E-FLOW-06, E2E-G2-01: offline edits queue, announce themselves, and drain on reconnect', async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Arosa ${id}`
    const item = `Lampe-${id}`

    const ctx = await browser.newContext()
    const page = await bootPage(ctx)
    const tripPath = await createTripViaWizard(page, { name: trip })
    await quickAddItem(page, item)
    const indicator = page.getByTestId('sync-indicator')
    await expect(indicator).toHaveAttribute('data-state', 'synced')

    await ctx.setOffline(true)
    await packItem(page, item)

    // G-5: the pack rendered optimistically (the reveal bar is up) while
    // the glyph — not a blocking dialog — reports offline with the count.
    await expect(visiblePage(page).getByTestId('m4-done-bar')).toBeVisible()
    await expect(indicator).toHaveAttribute('data-state', 'offline')
    await expect(indicator.locator('ion-badge')).toHaveText('1')

    // The G-2 detail states the queue (server half of the sheet).
    await indicator.click()
    const sheet = page.getByTestId('sync-detail-sheet')
    await expect(sheet).toBeVisible()
    await expect(page.getByTestId('sync-detail-pending')).toContainText('1')
    await page.getByTestId('sync-detail-close').click()
    await expect(page.locator('ion-modal.show-modal')).toHaveCount(0)

    // Back online. Nothing drains by itself (no reconnect loop — Track C);
    // re-opening the trip is the user action that does, via M4's mount.
    await ctx.setOffline(false)
    await reopenTrip(page, trip)
    await expect(indicator).toHaveAttribute('data-state', 'synced')
    await expect(indicator.locator('ion-badge')).toHaveCount(0)

    // Convergence, as a positive signal on a device that never saw the
    // offline edit: a fresh context reads the packed state off the server.
    const ctxFresh = await browser.newContext()
    const pageFresh = await bootPage(ctxFresh, tripPath)
    await expect(visiblePage(pageFresh).getByTestId('m4-done-bar')).toBeVisible()
    await expect(visiblePage(pageFresh).getByTestId(`m4-row-${item}`)).toBeHidden()

    await ctx.close()
    await ctxFresh.close()
  })

  /**
   * E2E-G2-01 (conflict half) + E2E-FLOW-08/E2E-NFR-04 (partial: one side
   * offline rather than both; same identity): two devices set the same
   * field, the older write loses field-level (NFR-4.2a), both converge, and
   * the loss is a readable line in the trip's conflict log.
   */
  test('E2E-FLOW-08, E2E-G2-01, E2E-NFR-04: a losing offline edit converges and lands in the conflict log', async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Tessin ${id}`
    const item = `Seil-${id}`

    const ctxA = await browser.newContext()
    const pageA = await bootPage(ctxA)
    const tripPath = await createTripViaWizard(pageA, {
      name: trip,
      travelers: ['Andy', 'Mia'],
    })
    await quickAddItem(pageA, item)

    const ctxB = await browser.newContext()
    const pageB = await bootPage(ctxB, tripPath)
    await expect(visiblePage(pageB).getByTestId(`m4-row-${item}`)).toBeVisible()
    await warmTripList(pageB, trip)

    // B edits first, offline — the strictly older HLC, so B is the side
    // that must lose. A's same-field edit happens visibly later.
    await ctxB.setOffline(true)
    await assignTraveler(pageB, row(pageB, item), 'Mia')
    await expect(pageB.getByTestId('sync-indicator')).toHaveAttribute('data-state', 'offline')

    await assignTraveler(pageA, row(pageA, item), 'Andy')
    // The server having A's value is a precondition of B's push losing, so
    // it is proven, not assumed: a fresh context reads it back.
    const ctxCheck = await browser.newContext()
    const pageCheck = await bootPage(ctxCheck, tripPath)
    await visiblePage(pageCheck).getByTestId(`m4-row-${item}`).click()
    await expect(pageCheck.getByTestId('m5-sheet')).toBeVisible()
    await expect(pageCheck.getByTestId(`for-whom-${FOR_WHOM_M5}-Andy`)).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await ctxCheck.close()

    // B reconnects and drains through the trip re-open; its rendered state
    // converges to the winning value.
    await ctxB.setOffline(false)
    await reopenTrip(pageB, trip)
    await expect(pageB.getByTestId('sync-indicator')).toHaveAttribute('data-state', 'synced')

    /*
     * E2E-G2-07 (NFR-4.2a): the loss is *announced*, not only recorded. A
     * `merged` push that looked like an applied one would leave no way to
     * learn an edit had been overwritten short of going looking for a log
     * nothing gave you a reason to suspect. It lives inside this
     * case rather than in its own because this is the one place in the
     * suite where a real server merges a real edit away.
     *
     * Asserted **immediately** after the drain and then dismissed by hand:
     * a toast auto-dismisses on a timer, so every later step would be
     * racing it. Nothing below this point depends on it existing.
     */
    const toast = pageB.locator('ion-toast')
    await expect(toast).toContainText('1')
    await toast.evaluate((el: HTMLIonToastElement) => el.dismiss())
    await expect(toast).toHaveCount(0)

    await visiblePage(pageB).getByTestId(`m4-row-${item}`).click()
    await expect(pageB.getByTestId('m5-sheet')).toBeVisible()
    await expect(pageB.getByTestId(`for-whom-${FOR_WHOM_M5}-Andy`)).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await pageB.getByTestId('m5-close').click()
    await expect(pageB.getByTestId('m5-sheet')).toHaveCount(0)

    // Inside a trip the G-2 detail leads to the conflict log (E2E-G2-01),
    // and the log names exactly the one field that lost.
    await pageB.getByTestId('sync-indicator').click()
    await expect(pageB.getByTestId('sync-detail-conflicted')).toContainText('1')
    await expect(pageB.getByTestId('sync-detail-sheet')).toBeVisible()
    await pageB.getByTestId('sync-detail-conflicts').click()
    await expect(visiblePage(pageB).getByTestId('conflict-row')).toHaveCount(1)
    // The row names the *thing*, not the table it lives in: `trip_items` is
    // a schema fact and the reader has never seen it.
    await expect(visiblePage(pageB).getByTestId('conflict-field')).toHaveText(
      `${item} · Assigned to`,
    )
    // And the values are the two travelers, not the two uuids the column
    // stores. This is the assertion the case could not make before: it read
    // "both render as something", which a pair of raw ids satisfies.
    await expect(visiblePage(pageB).getByTestId('conflict-losing')).toHaveText('Mia')
    await expect(visiblePage(pageB).getByTestId('conflict-winning')).toHaveText('Andy')

    await ctxA.close()
    await ctxB.close()
  })

  /**
   * E2E-G2-01 (outside-a-trip clause): with no trip open the trip-scoped
   * log has no subject, so it is not offered — but the master partition's
   * is, because it belongs to no trip. And it is the *server* half of the
   * sheet, not Local Mode's storage story.
   */
  test('E2E-G2-01: the G-2 detail outside a trip offers the log that belongs to no trip', async ({
    browser,
  }) => {
    const ctx = await browser.newContext()
    const page = await bootPage(ctx)

    const indicator = page.getByTestId('sync-indicator')
    await expect(indicator).toHaveAttribute('data-state', 'synced')
    await indicator.click()

    await expect(page.getByTestId('sync-detail-sheet')).toBeVisible()
    await expect(page.getByTestId('sync-detail-conflicts')).toHaveCount(0)
    await expect(page.getByTestId('sync-detail-master-conflicts')).toBeVisible()
    // The positive companion: this is the server half — Local Mode's
    // storage block, the other half's anchor, is absent.
    await expect(page.getByTestId('sync-detail-storage')).toHaveCount(0)

    await ctx.close()
  })

  /**
   * E2E-G2-06 (NFR-4.2a): a conflict on a **trip's own field** is a master
   * partition conflict — `trips` is merged there, not in the trip's own
   * partition — and it has to be readable.
   *
   * Every ingredient of the trip-scoped case is unchanged; only the field
   * moves. That is the point: the same loss, one partition over, must not
   * land in a log filtered by `trip_id`, which returns nothing for the rows
   * that have none.
   */
  test('E2E-G2-06: a conflict on the trip itself lands in the master log, which is reachable', async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Wallis ${id}`

    const ctxA = await browser.newContext()
    const pageA = await bootPage(ctxA)
    const tripPath = await createTripViaWizard(pageA, { name: trip, travelers: ['Andy'] })

    const ctxB = await browser.newContext()
    const pageB = await bootPage(ctxB, tripPath)
    await expect(visiblePage(pageB).getByTestId('m4-fab')).toBeVisible()
    await warmTripList(pageB, trip)

    // B renames offline — the strictly older HLC, so B is the side that
    // must lose. A's rename of the same field happens visibly later.
    await ctxB.setOffline(true)
    await renameTrip(pageB, `${trip} B`)
    await expect(pageB.getByTestId('sync-indicator')).toHaveAttribute('data-state', 'offline')

    await renameTrip(pageA, `${trip} A`)

    // A reload rather than a trip re-open: the queue moves on the app's next
    // own action, and the trip partition's actions are not the master
    // partition's — the rename is queued there. App start drains it (B2).
    await ctxB.setOffline(false)
    await pageB.reload()
    await expect(pageB.getByTestId('sync-indicator')).toHaveAttribute('data-state', 'synced')
    // Convergence first, so a failure below is about the log rather than
    // about the merge: B's own screen now carries A's name.
    await expect(pageB.getByTestId('header-meta')).toContainText(`${trip} A`)

    // Read the log from the trip list rather than from inside the trip:
    // the master log must not need one open, which is the whole gap.
    await pageB.getByTestId('header-back').click()
    await pageB.getByTestId('sync-indicator').click()
    await expect(pageB.getByTestId('sync-detail-sheet')).toBeVisible()
    await pageB.getByTestId('sync-detail-master-conflicts').click()

    // Filtered by this test's own losing value, not by `trips · name`: the
    // master partition is shared for the whole run (one database), so
    // every case that loses a rename adds another row that would match.
    // E2E-G2-10 is one, and it only passed here by running second.
    const row = visiblePage(pageB)
      .getByTestId('conflict-row')
      .filter({ hasText: `${trip} B` })
    await expect(row).toHaveCount(1)
    // What lost and what won, both rendered — the page's whole promise.
    // `toHaveText`, not `toContainText`: the column stores the JSON of the
    // mutation field, so a page rendering it raw shows `"Engadin 7 B"`
    // quotes and all, and a containment assertion is green either way.
    await expect(row.getByTestId('conflict-losing')).toHaveText(`${trip} B`)
    await expect(row.getByTestId('conflict-winning')).toHaveText(`${trip} A`)
    // The timestamp's words follow the app's language, its order and clock
    // the region's (NFR-4.12). The suite runs on a de-CH device in
    // Europe/Zurich with the app pinned to English (see the config):
    // `toLocaleString()` took the device and rendered `22.08.2026`.
    await expect(row.getByTestId('conflict-time')).toContainText(
      /^\d{1,2} [A-Z][a-z]{2,3} \d{4}, \d{2}:\d{2}$/,
    )

    await ctxA.close()
    await ctxB.close()
  })

  /**
   * E2E-G2-10 (NFR-4.2a, ADR-023): the log's second promise — the loser
   * can be put back, so the page never names a value it can do nothing
   * about.
   *
   * The same scenario as E2E-G2-06, carried one step further: B loses the
   * rename, reads the loss from the master log, reverts it, and the name
   * B wanted is what the trip is called again — on B's own screen, which
   * only got it by pulling the revert the server wrote. Nothing here waits
   * on a timer: the revert drains the master partition before it resolves,
   * and the assertion is on the repainted header.
   */
  test('E2E-G2-06, E2E-G2-10: a loss recorded in the master log can be taken back', async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Engadin ${id}`

    const ctxA = await browser.newContext()
    const pageA = await bootPage(ctxA)
    const tripPath = await createTripViaWizard(pageA, { name: trip, travelers: ['Andy'] })

    const ctxB = await browser.newContext()
    const pageB = await bootPage(ctxB, tripPath)
    await expect(visiblePage(pageB).getByTestId('m4-fab')).toBeVisible()
    await warmTripList(pageB, trip)

    await ctxB.setOffline(true)
    await renameTrip(pageB, `${trip} B`)
    await expect(pageB.getByTestId('sync-indicator')).toHaveAttribute('data-state', 'offline')

    await renameTrip(pageA, `${trip} A`)

    await ctxB.setOffline(false)
    await pageB.reload()
    await expect(pageB.getByTestId('sync-indicator')).toHaveAttribute('data-state', 'synced')
    await expect(pageB.getByTestId('header-meta')).toContainText(`${trip} A`)

    await pageB.getByTestId('header-back').click()
    await pageB.getByTestId('sync-indicator').click()
    await expect(pageB.getByTestId('sync-detail-sheet')).toBeVisible()
    await pageB.getByTestId('sync-detail-master-conflicts').click()

    // This trip's own row, named by the value it lost — `trips · name`
    // matches every other rename case in the shared master log.
    const row = visiblePage(pageB)
      .getByTestId('conflict-row')
      .filter({ hasText: `${trip} B` })
    await expect(row).toHaveCount(1)
    await row.getByTestId('conflict-revert').click()

    // The entry is spent, and the page says so where the button was — a
    // revert is a fact about the entry, not a repeatable command.
    await expect(row.getByTestId('conflict-reverted')).toBeVisible()
    await expect(row.getByTestId('conflict-revert')).toHaveCount(0)
    // And the value is back where the user can see it. This is the half
    // that proves the revert travelled: B's own copy of the trip was
    // holding A's name a moment ago and only the pull changed it.
    // The header bar is the app's single one and lives *outside* the
    // router outlet (ADR-011), so it is the one control here that must not
    // be scoped to the visible page.
    await pageB.getByTestId('header-back').click()
    await visiblePage(pageB).getByTestId('trips-filter-planned').click()
    await expect(visiblePage(pageB).getByTestId(`trip-row-${trip} B`)).toBeVisible()

    await ctxA.close()
    await ctxB.close()
  })

  /**
   * E2E-G2-04 (B2, NFR-4.1): the queue is on the device, not in the tab.
   *
   * The scenario the MVP plan calls B2: a phone in a hotel with no wifi,
   * packing, and the browser drops the tab. Before the durable outbox the
   * reload lost every unsent mutation *silently* — the glyph came back
   * clean. Here the reload happens while still offline (the app shell is
   * the PWA's, E2E-PWA-01), the count survives it, and the change reaches
   * the server once the app does something with a network again.
   */
  test('E2E-G2-04, E2E-PWA-01: an offline change survives a reload and still reaches the server', async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Davos ${id}`
    const item = `Ski-${id}`

    const ctx = await browser.newContext()
    const page = await bootPage(ctx)
    const tripPath = await createTripViaWizard(page, { name: trip })
    await quickAddItem(page, item)
    // The reload below happens offline, so the shell has to come from the
    // service worker — this is the point at which it provably can.
    await serviceWorkerControlsPage(page)

    const indicator = page.getByTestId('sync-indicator')
    // Wait for the setup writes to drain before going offline: without it the
    // queue holds whatever quickAddItem left plus the pack, and "1" below is
    // a race the test wins most of the time — the pattern every other offline
    // case here already follows.
    await expect(indicator).toHaveAttribute('data-state', 'synced')
    await ctx.setOffline(true)
    await packItem(page, item)
    await expect(indicator).toHaveAttribute('data-state', 'offline')
    await expect(indicator.getByTestId('sync-queue-count')).toHaveText('1')

    // The kill. An outbox held in this document would die with it.
    await page.reload()

    // The app painted from the shell cache — asserted on what is rendered,
    // and inside a trip the app bar carries the back button rather than the
    // logo (the logo assertion the E2E-PWA unit uses would be looking for a
    // control this screen does not have).
    await expect(visiblePage(page)).toBeVisible()
    await expect(page.getByTestId('header-back')).toBeVisible()
    await expect(indicator).toHaveAttribute('data-state', 'offline')
    await expect(indicator.getByTestId('sync-queue-count')).toHaveText('1')

    // G-2 says it in words too, and says where it is kept — the promise
    // the durable outbox is allowed to make.
    await indicator.click()
    await expect(page.getByTestId('sync-detail-sheet')).toBeVisible()
    await expect(page.getByTestId('sync-detail-pending')).toContainText('1')
    await expect(page.getByTestId('sync-detail-pending-durable')).toBeVisible()
    await page.getByTestId('sync-detail-close').click()
    await expect(page.locator('ion-modal.show-modal')).toHaveCount(0)

    // Network back; the trip open is the app's own action that drains.
    await ctx.setOffline(false)
    await page.goto(tripPath)
    await expect(visiblePage(page).getByTestId('m4-fab')).toBeVisible()
    await expect(indicator).toHaveAttribute('data-state', 'synced')
    await expect(indicator.getByTestId('sync-queue-count')).toHaveCount(0)

    // The positive signal that it was the *change* that survived and not
    // merely a counter: a device that never saw the pack reads it back.
    const ctxFresh = await browser.newContext()
    const pageFresh = await bootPage(ctxFresh, tripPath)
    await expect(visiblePage(pageFresh).getByTestId('m4-done-bar')).toBeVisible()
    await expect(visiblePage(pageFresh).getByTestId(`m4-row-${item}`)).toBeHidden()

    await ctx.close()
    await ctxFresh.close()
  })

  /**
   * E2E-PWA-08 (A1, U2, ADR-112): a cold start without network shows the last sync.
   *
   * The shell came from the service worker before; the rows did not, so an
   * offline start in Server Mode stood on the loading notice. The row cache
   * keeps what was pulled, so the packing list and the trip list come back
   * with the network cut — and without the G-24 banner, since master is held.
   */
  test('E2E-PWA-08: an offline cold start in server mode shows the cached packing list and trip list', async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Arosa ${id}`
    const item = `Handschuhe-${id}`

    const ctx = await browser.newContext()
    const page = await bootPage(ctx)
    await createTripViaWizard(page, { name: trip })
    await quickAddItem(page, item)
    await serviceWorkerControlsPage(page)

    // Synced means the pulls ran and issued their cache writes; `done` means those are on the device.
    await expect(page.getByTestId('sync-indicator')).toHaveAttribute('data-state', 'synced')
    await expect(page.locator('ion-app')).toHaveAttribute('data-capture', 'done')

    await ctx.setOffline(true)
    await page.reload()

    await expect(row(page, item)).toBeVisible()
    await expect(page.getByTestId('sync-indicator')).toHaveAttribute('data-state', 'offline')
    await expect(page.getByTestId('unreachable-banner')).toHaveCount(0)

    await page.getByTestId('header-back').click()
    await visiblePage(page).getByTestId('trips-filter-planned').click()
    await expect(visiblePage(page).getByTestId(`trip-row-${trip}`)).toBeVisible()

    await ctx.close()
  })

  /**
   * E2E-G2-17: the queue count annotates the glyph; it takes no room in the bar.
   *
   * Standing beside the glyph, the count widened the indicator the moment a
   * write was queued, and every glyph to its left jumped sideways — on each
   * load that flushed a queue, and under the thumb that was about to tap one
   * of them. The glyphs on either side are measured with the queue empty,
   * again with a count showing and once more after it drained, so a count
   * that pushes shows up as a moved neighbour, not only as a wider indicator.
   */
  test('E2E-G2-17: a queued change shows its count without moving the app bar', async ({
    browser,
  }) => {
    const id = uniq()
    const item = `Stirnlampe-${id}`

    const ctx = await browser.newContext()
    const page = await bootPage(ctx)
    await createTripViaWizard(page, { name: `Bar ${id}` })
    await quickAddItem(page, item)

    const indicator = page.getByTestId('sync-indicator')
    const search = page.getByTestId('m4-search')
    const settings = page.getByTestId('header-overflow')
    await expect(indicator).toHaveAttribute('data-state', 'synced')
    await expect(indicator.getByTestId('sync-queue-count')).toHaveCount(0)
    const before = {
      search: (await search.boundingBox())?.x,
      indicator: await indicator.boundingBox(),
      settings: (await settings.boundingBox())?.x,
    }

    await ctx.setOffline(true)
    await packItem(page, item)
    await expect(indicator.getByTestId('sync-queue-count')).toHaveText('1')

    expect((await search.boundingBox())?.x).toBe(before.search)
    expect(await indicator.boundingBox()).toEqual(before.indicator)
    expect((await settings.boundingBox())?.x).toBe(before.settings)

    await ctx.setOffline(false)
    await expect(indicator).toHaveAttribute('data-state', 'synced')
    await expect(indicator.getByTestId('sync-queue-count')).toHaveCount(0)
    expect((await search.boundingBox())?.x).toBe(before.search)
    expect(await indicator.boundingBox()).toEqual(before.indicator)
    expect((await settings.boundingBox())?.x).toBe(before.settings)
    await ctx.close()
  })

  /**
   * E2E-G2-05: a mutation the server refuses is *parked*, and G-2 says so.
   *
   * This is the one claim the unit tests cannot make: a client reading the
   * rejection under a key no server sends would never fire against a real
   * `jitpackd`, and both suites would stay green because the client's own
   * fakes answer that same wrong key.
   *
   * The story is ordinary rather than adversarial: Mia leaves the trip while
   * Andy is on a train. Andy's phone still holds her row and queues a pack
   * for it; by the time the queue drains, the row is gone server-side. The
   * push must answer that one mutation as a refusal — not fail the whole
   * batch with a 500, which the outbox retries forever — and the client
   * must move it out of the queue and say so.
   */
  test('E2E-G2-05: parks a refused mutation and reports it on G-2', async ({ browser }) => {
    const trip = `Refusal ${uniq()}`
    const item = `Regenjacke ${uniq()}`

    const ctxA = await browser.newContext()
    const pageA = await bootPage(ctxA)
    const tripPath = await createTripViaWizard(pageA, {
      name: trip,
      travelers: ['Andy', 'Mia'],
    })
    await quickAddItem(pageA, item)
    await assignTraveler(pageA, row(pageA, item), 'Mia')
    // Packed while online, so both devices agree it is packed. Only a packed
    // row is *deleted* when its traveller leaves — an untouched one is merely
    // detached, which is why this case has to pack first.
    await packItem(pageA, item)

    const ctxB = await browser.newContext()
    const pageB = await bootPage(ctxB, tripPath)
    await visiblePage(pageB).getByTestId('m4-done-bar').click()
    await expect(visiblePage(pageB).getByTestId(`m4-row-${item}`)).toBeVisible()

    // Andy loses the network and unpacks Mia's row — a perfectly ordinary
    // action against the state his device holds.
    await ctxA.setOffline(true)
    await visiblePage(pageA).getByTestId('m4-done-bar').click()
    await visiblePage(pageA).getByTestId(`m4-row-${item}`).getByTestId('row-check').click()
    const indicatorA = pageA.getByTestId('sync-indicator')
    await expect(indicatorA).toHaveAttribute('data-state', 'offline')
    await expect(indicatorA.getByTestId('sync-queue-count')).toHaveText('1')

    // Mia leaves the trip on the other device. Her packed row goes with her.
    await tripAction(pageB, 'edit')
    await expect(visiblePage(pageB).getByTestId('trip-edit-name')).toBeVisible()
    await visiblePage(pageB).locator('ion-button[data-testid^="traveler-remove-"]').nth(1).click()
    // By role, not by label: the destructive choice is the one that takes
    // her packed rows with her, and the role survives both catalogues.
    await pageB.locator('ion-alert button.alert-button-role-destructive').click()
    await expect(visiblePage(pageB).getByTestId('traveler-row-Mia')).toHaveCount(0)

    // The row really is gone for everyone — proven on the device that
    // deleted it, so the refusal below cannot be blamed on a stale read.
    await pageB.getByTestId('header-back').click()
    await expect(visiblePage(pageB).getByTestId(`m4-row-${item}`)).toHaveCount(0)

    // Andy reconnects; the trip re-open is the app's own action that drains.
    await ctxA.setOffline(false)
    await reopenTrip(pageA, trip)

    // The queue is empty because the mutation was answered — not because it
    // is still waiting, and not because it was silently dropped: G-2 names
    // it as refused and kept.
    await expect(indicatorA.getByTestId('sync-queue-count')).toHaveCount(0)
    await indicatorA.click()
    await expect(pageA.getByTestId('sync-detail-sheet')).toBeVisible()
    await expect(pageA.getByTestId('sync-detail-parked')).toContainText('1')
    await expect(pageA.getByTestId('sync-detail-parked-hint')).toBeVisible()

    await ctxA.close()
    await ctxB.close()
  })
  /**
   * E2E-FLOW-10 (NFR-4.1/4.2a, P-1): the pull cursor only ever comes from a
   * pull.
   *
   * The cursor is an exclusive lower bound (Sync-API §4), so whatever a
   * device sets it to, it can never go back for. The push response carries a
   * `pull_hint.next_cursor` naming the seq *that push* just wrote — later
   * than anything written while this device was offline. Adopting it as the
   * cursor steps over the other device's whole session without a symptom: no
   * error, no badge, just rows that are on the server and never on screen.
   *
   * Asserted on the wire rather than on the screen, and deliberately: three
   * drains overlap on a reconnect, and one of them — having read the cursor
   * before the push moved it — pulls from the older value and repairs the
   * skip by accident. The rows therefore arrive anyway most of the time, so
   * a screen assertion here would be green against the defect. The request
   * is the honest witness: every cursor this device sends must be one a pull
   * has handed it, and `5` after a push that only ever received `3` is the
   * whole bug in one line.
   */
  test('E2E-FLOW-10: never pulls from a cursor the server handed it in a push', async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Flims ${id}`
    const mine = `Stirnlampe-${id}`
    const theirs = `Regenjacke-${id}`

    const ctxA = await browser.newContext()
    const pageA = await bootPage(ctxA)
    // Every cursor A sends must be one a *pull* has handed it; 0 is its own
    // starting point. Observing from the first request on, because a value
    // served before the observer exists would read as invented.
    const served = new Set([0])
    const asked: number[] = []
    // `route.fetch` runs outside the context, so it would sail straight
    // through `setOffline`. The handler has to honour the flag itself.
    let offline = false
    await pageA.route(SYNC_PATH, async (route) => {
      if (offline) {
        await route.abort('internetdisconnected')
        return
      }
      const request = route.request()
      const cursor = new URL(request.url()).searchParams.get('cursor')
      const isPull = request.method() === 'GET' && cursor !== null
      if (isPull) asked.push(Number(cursor))
      const response = await route.fetch()
      if (isPull) {
        const body = await response.json().catch(() => null)
        if (body && typeof body.next_cursor === 'number') served.add(body.next_cursor)
      }
      await route.fulfill({ response })
    })

    const tripPath = await createTripViaWizard(pageA, { name: trip })
    await quickAddItem(pageA, mine)
    const indicatorA = pageA.getByTestId('sync-indicator')
    await expect(indicatorA).toHaveAttribute('data-state', 'synced')
    await warmTripList(pageA, trip)

    // B joins and is caught up before A leaves, so the only thing A can be
    // missing at the end is what B writes during the gap.
    const ctxB = await browser.newContext()
    const pageB = await bootPage(ctxB, tripPath)
    await expect(visiblePage(pageB).getByTestId(`m4-row-${mine}`)).toBeVisible()

    offline = true
    await ctxA.setOffline(true)
    await packItem(pageA, mine)
    await expect(indicatorA).toHaveAttribute('data-state', 'offline')
    await expect(indicatorA.locator('ion-badge')).toHaveText('1')

    // The gap: B writes a row A has never seen and cannot be told about.
    await quickAddItem(pageB, theirs)
    await expect(pageB.getByTestId('sync-indicator')).toHaveAttribute('data-state', 'synced')

    offline = false
    await ctxA.setOffline(false)
    await reopenTrip(pageA, trip)
    await expect(indicatorA).toHaveAttribute('data-state', 'synced')
    await expect(indicatorA.locator('ion-badge')).toHaveCount(0)

    // A positive signal that the pulls above actually carried the gap, so
    // the cursor assertion is not passing over a silent connection.
    await expect(visiblePage(pageA).getByTestId(`m4-row-${theirs}`)).toBeVisible()
    expect(asked.length).toBeGreaterThan(0)
    expect(asked.filter((c) => !served.has(c))).toEqual([])

    // And A's own offline pack reached the server — the catch-up must not
    // trade one direction for the other.
    await expect(visiblePage(pageB).getByTestId(`m4-row-${mine}`)).toBeHidden()

    await ctxA.close()
    await ctxB.close()
  })
  /**
   * E2E-M15-05 (FR-16.1/16.2, FR-2.1b): the legacy spreadsheet import
   * reaches the server, not only the screen that started it.
   *
   * It is a backend case on purpose. `createImportedTrip` omitted `year`,
   * which `trips` declares NOT NULL, so every imported trip was refused —
   * and nothing on the importing device could tell: the optimistic row was
   * already in its own store, so M2 showed the migration that had not
   * happened. Only a device that never saw the optimistic write can say
   * whether the wire carried it, which is what context B is here.
   *
   * The CSV is the layout the wizard was taught to read: the year above the
   * trip's name (two header rows) and the category in its own column.
   */
  test('E2E-M15-05: a spreadsheet import lands on the server, not only on the device', async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Laos ${id}`
    const net = `Moskitonetz-${id}`
    const boots = `Wanderschuhe-${id}`
    const csv = [`,,2016`, `,,${trip}`, `Reise,${net},2`, `,${boots},1`].join('\n')

    const ctxA = await browser.newContext()
    const pageA = await bootPage(ctxA, '/import')

    await visiblePage(pageA).getByTestId('import-paste').locator('textarea').fill(csv)
    await visiblePage(pageA).getByTestId('import-analyze').click()

    // The header block gave the column both halves of its identity: the
    // name from the row that names it, the date from the row above.
    const row = visiblePage(pageA).getByTestId('import-trip-2')
    await expect(row.locator('ion-input').first().locator('input')).toHaveValue(trip)
    await expect(row.locator('ion-input').nth(1).locator('input')).toHaveValue('2016')

    // Both column pickers offer *candidates*, not every column: a column that
    // holds quantities can be neither of the two they choose. With one trip
    // column in this sheet, the category picker is "none" plus two — it listed
    // all three before, and on a thirty-column sheet that is the whole defect.
    const columnPicker = visiblePage(pageA).getByTestId('category-column')
    await expect(columnPicker.locator('ion-segment-button')).toHaveCount(3)
    await expect(
      visiblePage(pageA).getByTestId('item-column').locator('ion-segment-button'),
    ).toHaveCount(2)
    await expect(columnPicker.locator('ion-segment-button.segment-button-checked')).toHaveText(
      'Col 1',
    )

    await visiblePage(pageA).getByTestId('import-next').click()
    await expect(visiblePage(pageA).getByTestId(`import-summary-${trip}`)).toBeVisible()
    await visiblePage(pageA).getByTestId('import-commit').click()

    // FR-16.2 imports history, so the wizard names the segment it lands on.
    await expect(visiblePage(pageA).getByTestId(`trip-row-${trip}`)).toBeVisible()
    await expect(pageA.getByTestId('sync-indicator')).toHaveAttribute('data-state', 'synced')

    const ctxB = await browser.newContext()
    const pageB = await bootPage(ctxB, '/tabs/trips')
    await visiblePage(pageB).getByTestId('trips-filter-archived').click()
    await expect(visiblePage(pageB).getByTestId(`trip-row-${trip}`)).toBeVisible()

    // And the rows travelled with it — behind M4's done bar, because
    // FR-16.2 imports them already packed.
    await visiblePage(pageB).getByTestId(`trip-row-${trip}`).click()
    await visiblePage(pageB).getByTestId('m4-done-bar').click()
    await expect(visiblePage(pageB).getByTestId(`m4-row-${net}`)).toBeVisible()
    await expect(visiblePage(pageB).getByTestId(`m4-row-${boots}`)).toBeVisible()

    await ctxA.close()
    await ctxB.close()
  })
  /**
   * E2E-M15-09 (FR-24.2/16.3): the imported category reaches the server as a
   * tag *on the item*, and a repeated name arrives once.
   *
   * Both halves were refused at the wire and neither was visible on the
   * importing device. The tag assignment names its item by foreign key and was
   * enqueued before the item's own insert, so a whole inventory arrived with
   * every tag created and nothing filed under one; and `items` is UNIQUE
   * (name), so the sheet's second "Regenhosen" was dropped with its amounts.
   * Context B is the only place either shows.
   */
  test('E2E-M15-09: an imported item reaches the server filed under its category', async ({
    browser,
  }) => {
    const id = uniq()
    const tag = `Velo-${id}`
    const item = `Regenhose-${id}`
    const other = `Pumpe-${id}`
    const csv = [
      `,,2019`,
      `,,Ausfahrt ${id}`,
      `${tag},${item},1`,
      `Werkzeug-${id},${other},1`,
      // The same thing again, under the other category — one item, not two,
      // and it keeps the category of its first appearance.
      `,${item},2`,
    ].join('\n')

    const ctxA = await browser.newContext()
    const pageA = await bootPage(ctxA, '/import')
    await visiblePage(pageA).getByTestId('import-paste').locator('textarea').fill(csv)
    await visiblePage(pageA).getByTestId('import-analyze').click()
    await visiblePage(pageA).getByTestId('import-next').click()
    // Two items out of three rows — the repeat folded before anything was sent.
    await expect(visiblePage(pageA).getByTestId('import-summary-line')).toContainText('2 new items')
    await visiblePage(pageA).getByTestId('import-commit').click()
    await expect(pageA.getByTestId('sync-indicator')).toHaveAttribute('data-state', 'synced')

    const ctxB = await browser.newContext()
    const pageB = await bootPage(ctxB, '/tabs/items')
    // The tag axis carries the imported category, and filtering to it leaves
    // the item standing — which is the link, not merely the tag's existence.
    await visiblePage(pageB).getByTestId(`m9-tag-chip-${tag}`).click()
    await expect(visiblePage(pageB).getByText(item)).toBeVisible()
    await expect(visiblePage(pageB).getByText(other)).toHaveCount(0)

    await ctxA.close()
    await ctxB.close()
  })

  /*
   * E2E-SYNC-01 (Sync-API §4): a partition bigger than one page arrives whole.
   *
   * A pull that asks once and ignores `has_more` shows a device only the
   * first page of the feed while the G-2 glyph reads *synced* — on the family
   * instance: 717 master rows, the trips sitting behind the first 500 in
   * `change_log`, and M2 saying "no archived trips".
   *
   * The rows are pushed straight at the API rather than built through the UI:
   * this case is about the size of a partition, and five hundred trips of
   * clicking would be a different test. What it then asserts is the *app* —
   * the last item of the feed rendered on a device that booted after them.
   */
  test('E2E-SYNC-01: a master partition larger than one page arrives whole', async ({
    browser,
    baseURL,
  }) => {
    test.slow()
    const tag = uniq()
    // Comfortably more than PULL_PAGE_SIZE (500, sync/partition.ts). The
    // request-count assertion below is what keeps this honest if that number
    // ever changes: one page would mean one request, and the case fails.
    const ROWS = 520
    const PUSH_BATCH = 200 // MAX_PUSH_BATCH (Sync-API §9)
    const last = `zz-last-${tag}`
    // An HLC's device id must be lowercase hex — `parseHLC` refuses anything
    // else, and the pull snapshot carries `updated_hlc`, so the client
    // actually parses what this fixture mints. `uniq()` is not hex, so
    // it is folded into hex here rather than sliced raw.
    const device = [...tag]
      .map((c) => c.charCodeAt(0).toString(16))
      .join('')
      .slice(0, 8)
      .padEnd(8, '0')

    const api = await browser.newContext({ baseURL })
    for (let start = 0; start < ROWS; start += PUSH_BATCH) {
      const mutations = []
      for (let i = start; i < Math.min(start + PUSH_BATCH, ROWS); i++) {
        const name = i === ROWS - 1 ? last : `bulk-${tag}-${i}`
        mutations.push({
          mutation_id: `${tag}-${i}-0000-0000-000000000000`.padEnd(36, '0').slice(0, 36),
          op: 'upsert',
          table: 'items',
          id: `${tag}-item-${i}`,
          fields: { name },
          hlc: `000000000${String(1000 + i).padStart(4, '0')}-0000-${device}`,
        })
      }
      const resp = await api.request.post('/api/v1/master/sync', {
        data: { client_hlc: mutations[mutations.length - 1]!.hlc, mutations },
      })
      expect(resp.ok(), await resp.text()).toBe(true)
    }
    await api.close()

    // A device that has never talked to this instance before.
    const fresh = await browser.newContext({ baseURL })
    const page = await fresh.newPage()
    let pulls = 0
    page.on('request', (r) => {
      if (r.method() === 'GET' && /\/api\/v1\/master\/sync/.test(r.url())) pulls++
    })
    await seed(page, { mode: 'server' })
    const drained = feedDrained(page, API.masterSync)
    await page.goto(PATH.items)
    await drained

    // The last row of the feed, on screen. It sits past the first page, so a
    // pull that stops there never reaches it.
    await expect(visiblePage(page).getByText(last, { exact: true })).toBeVisible()
    // More than one request, or the seed above no longer exceeds a page and
    // this case would be proving nothing.
    expect(pulls).toBeGreaterThan(1)

    await fresh.close()
  })

  /**
   * E2E-G2-11 (FR-24.3, FR-9.2, Sync-API §5) — the delete a trip's provenance
   * does not forbid.
   *
   * `trip_items.source_template_id` carries no ON DELETE clause on purpose:
   * an archived trip must keep knowing which Vorlage its rows came from. The
   * reference decides instead of declining: the Vorlage is retired, so the
   * delete is *accepted* and there is nothing to park — not a **refusal**
   * that leaves the row gone here, still on the server, and only the G-2
   * sheet knowing.
   *
   * The whole path runs here because only a real jitpackd produces the
   * decision: the client cannot pre-empt it (it holds the trip partitions it
   * has opened, never every trip's), so its own guess is advisory (ADR-032).
   */
  test('E2E-G2-11: a group a trip still uses is retired, not refused, and every device agrees', async ({
    browser,
  }) => {
    const id = uniq()
    const group = `Kulturbeutel-${id}`
    const survivor = `Werkzeug-${id}`
    const trip = `Samedan ${id}`

    const ctx = await browser.newContext()
    const page = await bootPage(ctx, '/tabs/templates')
    await createTemplate(page, 'group', group)
    await addPosition(page, `Zahnbürste-${id}`)
    await backToTemplateList(page)
    // A second group nothing will touch. It is what makes the fresh device's
    // "the retired one is absent" an outcome rather than a device that has
    // not pulled yet — an empty list is equally consistent with both.
    await createTemplate(page, 'group', survivor)
    await addPosition(page, `Zange-${id}`)
    await backToTemplateList(page)
    await createTripFollowingGroup(page, trip, group)

    await expect(page.getByTestId('sync-indicator')).toHaveAttribute('data-state', 'synced')
    await ctx.close()

    // **A device that never opened the trip** does the deleting, which is the
    // whole point: its own count is 0, so it sends a physical delete, and the
    // decision that follows is the server's alone (ADR-032). Doing it on the
    // device that just built the trip would exercise the client's guess.
    const ctxB = await browser.newContext()
    const pageB = await bootPage(ctxB, '/tabs/templates')
    const indicator = pageB.getByTestId('sync-indicator')
    await visiblePage(pageB).getByTestId('m7-scope-group').click()

    // M7's own guard (FR-27.6) covers a group another Vorlage includes; a
    // group a *trip* used is invisible to it, so the delete goes out.
    const row = visiblePage(pageB).locator('ion-item', { hasText: group })
    await expect(row).toBeVisible()
    await row.dispatchEvent('contextmenu')
    const menu = pageB.locator('ion-action-sheet')
    await expect(menu).toBeVisible()
    await menu.getByRole('button', { name: 'Delete' }).click()
    const confirm = pageB.locator('ion-alert')
    await expect(confirm).toBeVisible()
    await confirm.getByRole('button', { name: 'Delete' }).click()

    await expect(visiblePage(pageB).locator('ion-item', { hasText: group })).toHaveCount(0)
    await expect(indicator).toHaveAttribute('data-state', 'synced')

    // Nothing was refused, so nothing is parked and the sheet says so. This is
    // the whole behaviour — a parked count renders whenever there is one, so
    // its absence is a rendered outcome rather than an element that never
    // existed (the hint beside it is the positive signal that the sheet is the
    // sheet).
    await indicator.click()
    const detail = pageB.getByTestId('sync-detail-sheet')
    await expect(detail).toBeVisible()
    await expect(detail.getByTestId('sync-detail-parked')).toHaveCount(0)
    await expect(detail.getByTestId('sync-detail-explain')).toBeVisible()
    await pageB.getByTestId('sync-detail-close').click()

    // And the server agrees rather than this device having diverged: a third
    // device, which saw neither the trip nor the delete, does not find the
    // group either.
    const ctxFresh = await browser.newContext()
    const pageFresh = await bootPage(ctxFresh, '/tabs/templates')
    await visiblePage(pageFresh).getByTestId('m7-scope-group').click()
    // The untouched group arriving is the settled signal: the master pull
    // has landed, so the other one's absence is what the server sent.
    await expect(visiblePage(pageFresh).locator('ion-item', { hasText: survivor })).toBeVisible()
    await expect(visiblePage(pageFresh).locator('ion-item', { hasText: group })).toHaveCount(0)

    await ctxB.close()
    await ctxFresh.close()
  })

  /**
   * E2E-G2-12 (FR-24.3, FR-9.2, ADR-031) — what the retire exists to protect.
   *
   * The retire is only worth doing if the thing the refusal guarded actually
   * survives it. That is the trip: its rows keep naming a Vorlage the user
   * deleted, so they keep their provenance, their name and their count.
   *
   * ADR-031's *refusal* repair — the row coming back on the device that
   * removed it — has no UI path under FR-24.3 (a series has no delete control,
   * and container and traveler deletes unassign their rows first), so that
   * half is asserted where it is still reachable:
   * `store/rejection_repair_test.go` for the re-log, and
   * `composables/__tests__/rejectionRepair.spec.ts` for the toast, the parked
   * reason and the repaired row. The cascade half of the same mechanism — a
   * surviving row bringing its children back — runs on the retire path here
   * and in `TestApplyMasterMutation_RetiringATemplate_KeepsAndRelogsItsPositions_FR24_3`.
   */
  test('E2E-G2-12: a trip keeps its rows when the group they came from is retired', async ({
    browser,
  }) => {
    const id = uniq()
    const group = `Waschbeutel-${id}`
    const item = `Seife-${id}`
    const trip = `Sils ${id}`

    const ctx = await browser.newContext()
    const page = await bootPage(ctx, '/tabs/templates')
    await createTemplate(page, 'group', group)
    await addPosition(page, item)
    await backToTemplateList(page)
    const tripPath = await createTripFollowingGroup(page, trip, group)

    await expect(page.getByTestId('sync-indicator')).toHaveAttribute('data-state', 'synced')
    // The premise, rendered before it is depended on.
    await expect(visiblePage(page).getByText(item)).toBeVisible()
    await ctx.close()

    // Deleted from a device that never opened the trip, so the server is
    // what decides (ADR-032) — the same setup as E2E-G2-11.
    const ctxB = await browser.newContext()
    const pageB = await bootPage(ctxB, '/tabs/templates')
    await visiblePage(pageB).getByTestId('m7-scope-group').click()
    const row = visiblePage(pageB).locator('ion-item', { hasText: group })
    await expect(row).toBeVisible()
    await row.dispatchEvent('contextmenu')
    const menu = pageB.locator('ion-action-sheet')
    await expect(menu).toBeVisible()
    await menu.getByRole('button', { name: 'Delete' }).click()
    const confirm = pageB.locator('ion-alert')
    await expect(confirm).toBeVisible()
    await confirm.getByRole('button', { name: 'Delete' }).click()
    await expect(visiblePage(pageB).locator('ion-item', { hasText: group })).toHaveCount(0)
    // *After* the drain, not only optimistically: this is what tells a retire
    // from the refusal it replaced, because ADR-031's repair re-logs a refused
    // row and the ordinary pull would have put it straight back on this list.
    await expect(pageB.getByTestId('sync-indicator')).toHaveAttribute('data-state', 'synced')
    await expect(visiblePage(pageB).locator('ion-item', { hasText: group })).toHaveCount(0)

    // On a device that never saw any of it: the trip is there with its row,
    // read from the server. A physical delete would have taken the trip item
    // with it — or been refused — and either way this line would fail.
    const ctxFresh = await browser.newContext()
    const pageFresh = await bootPage(ctxFresh, tripPath)
    await expectTripOpen(pageFresh, trip)
    await expect(visiblePage(pageFresh).getByText(item)).toBeVisible()

    await ctxB.close()
    await ctxFresh.close()
  })

  /*
   * E2E-M2-10 (ADR-033): a trip's progress on the list, without opening it.
   *
   * `trip_items` live in the trip's own partition, pulled when the trip is
   * opened — so a device that has never opened a trip would sum nothing and
   * the row read `0/0 packed`, ring at 0 %. On an imported archive that is
   * every trip: a decade of fully packed holidays, all reported as untouched.
   *
   * The assertion is on a **second browser context**, which is a device that
   * has never opened this trip. Asserting it on the context that built the
   * trip would pass against a screen that loads nothing at all, because the
   * rows would already be in its store.
   */
  test('E2E-M2-10: a trip the device has never opened still shows its progress', async ({
    browser,
    baseURL,
  }) => {
    test.slow()
    const u = uniq()
    const tripName = `Progress ${u}`
    const context = await browser.newContext({ baseURL })
    const author = await bootPage(context)
    const tripPath = await createTripViaWizard(author, { name: tripName, travelers: ['Andy'] })
    // Unique, because the inventory is the instance's and outlives this case.
    await quickAddItem(author, `Zelt ${u}`)
    await quickAddItem(author, `Schlafsack ${u}`)
    await packItem(author, `Zelt ${u}`)
    await expect(visiblePage(author).getByTestId('m4-progress')).toContainText('1/2')
    await context.close()

    // --- a device that has never been inside this trip -------------------
    const fresh = await browser.newContext({ baseURL })
    const page = await fresh.newPage()
    let tripPulls = 0
    page.on('request', (r) => {
      if (r.method() === 'GET' && /\/api\/v1\/trips\/[^/]+\/sync/.test(r.url())) tripPulls++
    })
    await seed(page, { mode: 'server' })
    const listDrained = feedDrained(page, API.masterSync)
    const tripDrained = feedDrained(page, tripSyncOf(tripPath))
    await page.goto(`${PATH.trips}?status=planned`)
    await listDrained

    const row = visiblePage(page).getByTestId(`trip-row-${tripName}`)
    await expect(row).toBeVisible()
    /*
     * Scrolled to, because that is the rule and not a workaround: ADR-033
     * fetches the partition of a row that is *on screen*, so a row further
     * down a shared list has not been asked for yet. Run alone, this trip is
     * the only one and the assertion passes without the scroll, which would
     * make the case a promise about test isolation rather than about the app.
     */
    await row.scrollIntoViewIfNeeded()
    await tripDrained
    // The number, on the list, with nothing opened — not "0/0 packed" for
    // ever (ADR-033).
    await expect(row.getByTestId('trip-item-summary')).toHaveText('1/2 packed')
    // It got there by fetching the row's own partition, which is the whole
    // mechanism — without this the assertion above could pass on a screen
    // that had the rows for some other reason.
    expect(tripPulls).toBeGreaterThan(0)

    await fresh.close()
  })

  /**
   * E2E-M2-11 (ADR-033): cloning a trip the device has never opened.
   *
   * ClonePage sums the source's rows for its preview and its plan. On a
   * device that never pulled the trip's partition both would sum an absence:
   * the preview would read "0 items, 0 travellers" and the button clone
   * exactly that — an empty trip, silently. The page fetches the partition,
   * says so while it does, and the clone carries the real rows.
   *
   * Same second-context rule as E2E-M2-10: asserting on the authoring
   * context would pass with no loading at all, because its store already
   * holds the rows.
   */
  test('E2E-M2-11: cloning a trip the device has never opened carries its items', async ({
    browser,
    baseURL,
  }) => {
    test.slow()
    const u = uniq()
    const tripName = `Clone source ${u}`
    const context = await browser.newContext({ baseURL })
    const author = await bootPage(context)
    const tripPath = await createTripViaWizard(author, { name: tripName, travelers: ['Andy'] })
    await quickAddItem(author, `Zelt ${u}`)
    await quickAddItem(author, `Schlafsack ${u}`)
    await packItem(author, `Zelt ${u}`)
    await context.close()

    // --- a device that has never been inside this trip -------------------
    const fresh = await browser.newContext({ baseURL })
    const page = await fresh.newPage()
    await seed(page, { mode: 'server' })
    const tripDrained = feedDrained(page, tripSyncOf(tripPath))
    await page.goto(`${tripPath}/clone`)
    // UX-21: the screen says what it does — a copy of the trip, not a "clone".
    await expect(page.getByTestId('header-title')).toHaveText('Copy trip')

    // The preview waits for the partition and then names the real contents.
    // Before the guard this line settled on "0 items, 0 travellers."
    const preview = visiblePage(page).getByTestId('clone-preview')
    await tripDrained
    await expect(preview).toHaveText('2 items, 1 traveller.')

    await visiblePage(page).getByTestId('clone-name').locator('input').fill(`Clone ${u}`)
    await visiblePage(page).getByRole('button', { name: 'Create copy' }).click()

    // The clone is a real trip with the source's rows, not an empty shell.
    await expectTripOpen(page, `Clone ${u}`)
    await expect(visiblePage(page).getByTestId(`m4-row-Zelt ${u}`)).toBeVisible()
    await expect(visiblePage(page).getByTestId(`m4-row-Schlafsack ${u}`)).toBeVisible()

    await fresh.close()
  })

  /**
   * E2E-G5-01 (G-5, FR-25.15): a write is on screen although the server
   * never accepted it, and the refusal is reported by the glyph alone.
   *
   * Both halves are load-bearing and neither had a case. "Before
   * confirmation" is established without racing anything and without
   * holding a route open: the push carrying this row is **refused every
   * time it is attempted**, so a row that is on screen regardless cannot
   * have been waiting for an answer. (An earlier draft held the request
   * open to assert the row mid-flight. Do not: an unresolved route handler
   * wedges the whole run — Playwright's own test timeout never fires, so
   * the failure it produces is worse than the one it would report.)
   *
   * The refusal is then asserted *positively* — the indicator moves to
   * `offline` and counts the pending write — so "no blocking dialog" is
   * read on a screen that is known to have noticed, not on one where
   * nothing happened at all.
   */
  test('E2E-G5-01: a refused write stays on screen, and only the glyph says so', async ({
    browser,
  }) => {
    // Its own context, seeded into `server` mode by `bootPage` — the plain
    // `page` fixture is unseeded here and lands on M19 instead of the app.
    const context = await browser.newContext()
    const page = await bootPage(context)
    const id = uniq()
    // Only the write this case is about: the trip's own creation push has to
    // reach the server, or there is no trip to add a row to.
    let refusing = false
    let refusals = 0

    await page.route(SYNC_PATH, async (route) => {
      if (route.request().method() !== 'POST' || !refusing) {
        // `fetch` + `fulfill`, as E2E-FLOW-10 does: `route.continue()` on
        // these requests wedges the run outright — no test timeout, no
        // report — and this pattern is the one the file already proves.
        await route.fulfill({ response: await route.fetch() })
        return
      }
      refusals += 1
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ code: 'internal', message: 'forced' }),
      })
    })

    await createTripViaWizard(page, { name: `Optimistisch ${id}` })
    const indicator = page.getByTestId('sync-indicator')
    await expect(indicator).toHaveAttribute('data-state', 'synced')

    refusing = true
    const row = `Zelt-${id}`
    await visiblePage(page).getByTestId('m4-fab').click()
    await addInComposer(page, row)

    // On screen, and the server has never accepted it.
    await expect(visiblePage(page).getByTestId(`m4-row-${row}`)).toBeVisible()

    // The refusal is reported here and nowhere else.
    await expect(indicator).toHaveAttribute('data-state', 'offline')
    // Two pending writes, not one: under FR-24.11 a new name is created in the
    // inventory first, so the add is the item *and* the row, and both are
    // refused.
    await expect(indicator.locator('ion-badge')).toHaveText('2')
    await expect(page.locator('ion-alert')).toHaveCount(0)
    // The push really was refused — without this the case would also pass in
    // a world where nothing was ever sent.
    expect(refusals).toBeGreaterThan(0)

    await context.close()
  })
  /**
   * E2E-FLOW-05 (§5, FR-16.1/16.2, FR-14.2): a migrated history is worth
   * something on the next trip, and on a device that never did the import.
   *
   * The history hint is the only feature that reads *other* trips' rows, and
   * it read them straight out of the store — which in Server and Single-User
   * Mode holds a trip's rows only once that trip has been opened (ADR-033).
   * Every other reader of a foreign partition asks for it first (M2's ring,
   * M1, the clone page); this one did not, so the whole point of importing a
   * decade of spreadsheets was invisible on every device but the one that
   * typed them in, and silently: an unpulled partition reads not as
   * "unknown" but as a trip that packed none of it.
   *
   * Context B is what makes that visible, the same way E2E-M15-05 uses it —
   * on the importing device the optimistic rows are already in the store, so
   * the screen there is right for a reason that does not travel.
   */
  test('E2E-FLOW-05: an imported history suggests amounts on the next trip, on any device', async ({
    browser,
  }) => {
    test.slow()
    const id = uniq()
    const series = `Sommerferien ${id}`
    const item = `Sonnencreme-${id}`
    // Two archived years, agreeing on six. The header block is the layout
    // the wizard reads: the year above the trip's name, one column each. No
    // category column — the item's name is the whole point here, and a
    // second text column is a column the mapping has to choose between.
    const csv = [`,2024,2025`, `,Sommer A ${id},Sommer B ${id}`, `${item},6,6`].join('\n')

    const ctxA = await browser.newContext()
    const pageA = await bootPage(ctxA, '/tabs/trips')
    // The import can only file a trip under a series that exists, so the
    // series arrives the way a user makes one: on a trip.
    await createTripViaWizard(pageA, { name: `Sommer 2026 ${id}`, series })

    await pageA.goto(PATH.importSpreadsheet)
    await visiblePage(pageA).getByTestId('import-paste').locator('textarea').fill(csv)
    await visiblePage(pageA).getByTestId('import-analyze').click()
    await chooseInSelect(pageA, 'import-series-1', series)
    await chooseInSelect(pageA, 'import-series-2', series)
    await visiblePage(pageA).getByTestId('import-next').click()
    // The one name in the sheet became one item, not a category: everything
    // below reads the history through that item.
    await expect(visiblePage(pageA).getByTestId('import-summary-line')).toContainText('1 new item')
    await visiblePage(pageA).getByTestId('import-commit').click()
    await expect(pageA.getByTestId('sync-indicator')).toHaveAttribute('data-state', 'synced')

    // FR-16.2: the migration lands in the archive, which is where the
    // history the hint is about lives.
    await pageA.goto(PATH.trips)
    await visiblePage(pageA).getByTestId('trips-filter-archived').click()
    await expect(visiblePage(pageA).getByTestId(`trip-row-Sommer A ${id}`)).toBeVisible()
    await expect(visiblePage(pageA).getByTestId(`trip-row-Sommer B ${id}`)).toBeVisible()

    // The importing device's own inventory, first: FR-16.1 says the sheet's
    // names become items, and everything below depends on it.
    await pageA.goto(PATH.items)
    await expect(visiblePage(pageA).getByTestId('m9-row').filter({ hasText: item })).toHaveCount(1)

    // Device B has pulled the master partition — it can see the trips and
    // the imported item — and has opened none of those trips.
    const ctxB = await browser.newContext()
    const pageB = await bootPage(ctxB, '/tabs/trips')
    await visiblePage(pageB).getByTestId('trips-filter-archived').click()
    await expect(visiblePage(pageB).getByTestId(`trip-row-Sommer A ${id}`)).toBeVisible()
    // FR-16.1: the sheet's names became inventory, which is what the next
    // trip picks the item from — and what makes the hint findable at all.
    await pageB.goto(PATH.items)
    await expect(visiblePage(pageB).getByTestId('m9-row').filter({ hasText: item })).toHaveCount(1)
    // Device A is done: closing it here leaves B the only page in play, so
    // a failure below reports B's screen rather than A's.
    await ctxA.close()

    await expectHistoryHint(pageB, series, item, '2024: 6', '2025: 6', '6')

    await ctxB.close()
  })

  /**
   * E2E-FLOW-07 (§5, FR-19.5, FR-18.4/18.6, NFR-4.11, ADR-015/ADR-025): a
   * Local Mode device moves onto a server, and its data goes with it.
   *
   * FR-19.5 makes this one step — the backup file carries every template and
   * trip, and importing it while the app points at a server moves the lot —
   * and the server has no importer of its own (ADR-025): the client's
   * restore is the only implementation, so what reaches the server is
   * whatever that restore pushes.
   *
   * The third device is what makes the promise falsifiable. On the importing
   * device every restored row is in the store optimistically, so its screen
   * is right whether or not a single mutation ever left the outbox — the same
   * trap E2E-M15-05 and E2E-FLOW-05 are built around. A device that has only
   * ever talked to the server can see nothing the server was not told.
   *
   * A restore pushing the master partition and nothing else would leave every
   * packing list in the file queued on the importing device — a trip's rows
   * are their own partition (ADR-033) — whose own screen looks exactly like a
   * migration that had worked. The unit that drives it is in
   * `composables/__tests__/portableImport.spec.ts`.
   */
  test('E2E-FLOW-07: a Local Mode device moves onto a server and its data goes along', async ({
    browser,
  }) => {
    test.slow()
    const id = uniq()
    const trip = `Samedan ${id}`
    const template = `Ferien ${id}`
    const position = `Schlafsack-${id}`
    const row = `Stirnlampe-${id}`

    // --- the device with no server -------------------------------------
    // Both partitions, built the app's own way: a backup of one document is
    // the merge preview, not the restore branch (E2E-M18-05's reason), and
    // the trip's own rows are the half that lives outside the master feed.
    const localCtx = await browser.newContext()
    const localPage = await localCtx.newPage()
    await seed(localPage, { mode: 'local' })
    await localPage.goto(PATH.templates)
    await createTemplate(localPage, 'template', template)
    await addPosition(localPage, position)
    await backToTemplateList(localPage)

    await createTripViaWizard(localPage, { name: trip, travelers: ['Andy'] })
    await quickAddItem(localPage, row)
    // FR-19.2: the write has landed before a backup can hold it.
    await expect(localPage.getByTestId('sync-indicator')).toHaveAttribute('data-state', 'local')

    // The G-2 detail is the only door to a backup — the one the user has.
    const sheet = await openLocalSyncDetail(localPage)
    const downloadPromise = localPage.waitForEvent('download')
    await sheet.getByTestId('sync-detail-backup').click()
    const backup = await readFile(await (await downloadPromise).path(), 'utf8')
    await localCtx.close()

    // --- the same person, now on the server ----------------------------
    const ctxA = await browser.newContext()
    const pageA = await bootPage(ctxA, '/tabs/trips')
    // Positive proof the server knows none of this yet, so nothing below can
    // be satisfied by data that was already there.
    await expect(visiblePage(pageA).getByTestId(`trip-row-${trip}`)).toHaveCount(0)

    await chooseBarEntry(pageA, 'm2-portable-import')
    await pageA.getByTestId('portable-paste').locator('textarea').fill(backup)
    await pageA.getByTestId('portable-preview').click()
    await expect(pageA.getByTestId('portable-restore')).toBeVisible()
    await pageA.getByTestId('portable-restore-commit').click()
    await expect(visiblePage(pageA).getByTestId(`trip-row-${trip}`)).toBeVisible()
    // The outbox is empty, which is the wire half of "the migration is one
    // step" — and the settled signal the next device needs. Read off the G-2
    // sheet's queue line rather than the glyph: `synced` means no push is in
    // flight, not that nothing is waiting, and it said `synced` over a whole
    // queued trip partition while this case was red.
    await pageA.getByTestId('sync-indicator').click()
    await expect(pageA.getByTestId('sync-detail-sheet')).toBeVisible()
    await expect(pageA.getByTestId('sync-detail-pending')).toHaveCount(0)
    await pageA.getByTestId('sync-detail-close').click()
    await ctxA.close()

    // --- a device that only ever talked to the server -------------------
    const ctxB = await browser.newContext()
    const pageB = await bootPage(ctxB, '/tabs/trips')
    await expect(visiblePage(pageB).getByTestId(`trip-row-${trip}`)).toBeVisible()
    await pageB.getByTestId('rail-templates').click()
    await expect(visiblePage(pageB).getByRole('heading', { name: template })).toBeVisible()

    // The trip's own partition, which is where the packing list lives — and
    // the only part of the file that is not master data.
    await pageB.getByTestId('rail-trips').click()
    await visiblePage(pageB).getByTestId(`trip-row-${trip}`).click()
    await expectTripOpen(pageB, trip)
    await expect(visiblePage(pageB).getByTestId(`m4-row-${row}`)).toBeVisible()

    await ctxB.close()
  })
})

/**
 * A page whose sockets the test can cut and refuse (E2E-G2-13/14). Every
 * dial the page makes goes through `routeWebSocket`; while `refuse` is set
 * the page side is closed before it opens, which the client sees as a failed
 * dial — exactly what a proxy that is restarting answers with.
 *
 * `presence` resolves each time the hub confirms a subscription on the
 * *current* socket, so a test waits on the frame rather than on a duration —
 * the same signal `watchSubscribed` uses, read off the route's server side,
 * through which every frame passes anyway.
 */
async function cuttableSocket(page: Page) {
  const state = {
    refuse: false,
    dials: 0,
    live: null as WebSocketRoute | null,
    server: null as WebSocketRoute | null,
    presence: null as null | (() => void),
    nextPresence(): Promise<void> {
      return new Promise((resolve) => {
        state.presence = resolve
      })
    },
    cut() {
      state.refuse = true
      state.live?.close()
      state.server?.close()
      state.live = null
      state.server = null
    },
  }
  await page.routeWebSocket(/\/ws(\?|$)/, (ws) => {
    state.dials += 1
    if (state.refuse) {
      ws.close()
      return
    }
    const server = ws.connectToServer()
    state.live = ws
    state.server = server
    ws.onMessage((m) => server.send(m))
    server.onMessage((m) => {
      if (String(m).includes('"presence"')) state.presence?.()
      if (state.live === ws) ws.send(m)
    })
  })
  return state
}

test.describe('The socket dies and the device still converges (Sync-API P-1) @single', () => {
  test.slow()

  /**
   * E2E-G2-13 (Sync-API P-1, §9): a device whose WebSocket has died learns
   * what another device packed **without a reload and without writing
   * anything itself**. Without a reconnect, a device in this state stays
   * deaf for the rest of the session — as every open tab does when the
   * nightly backup restarts the backend under it.
   *
   * The gap is held open on purpose (every redial is refused) while the
   * other device packs, so the row can only arrive through the catch-up
   * pull a reconnect runs — a `trip.changed` for it was never delivered.
   * The G-2 sheet is read on both sides of the gap, because the point of the
   * line is that a deaf device must not look synced.
   */
  test("E2E-G2-13: a pack made while this device's socket was dead arrives once the socket is back", async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Vals ${id}`
    const item = `Badehose-${id}`

    const ctxA = await browser.newContext()
    const pageA = await bootPage(ctxA)
    const tripPath = await createTripViaWizard(pageA, { name: trip })
    await quickAddItem(pageA, item)

    const ctxB = await browser.newContext()
    const pageB = await ctxB.newPage()
    await seed(pageB, { mode: 'server' })
    const socket = await cuttableSocket(pageB)
    const subscribed = socket.nextPresence()
    await pageB.goto(tripPath)
    await expect(visiblePage(pageB).getByTestId(`m4-row-${item}`)).toBeVisible()
    await subscribed

    await pageB.getByTestId('sync-indicator').click()
    await expect(pageB.getByTestId('sync-detail-live')).toBeVisible()
    await pageB.getByTestId('sync-detail-close').click()
    await expect(pageB.locator('ion-modal.show-modal')).toHaveCount(0)

    // The socket dies, and every redial is refused: the gap is real and
    // stays open until this test says otherwise.
    const dialsBefore = socket.dials
    socket.cut()
    // The client is trying — the first refused redial is the settled signal
    // that it noticed, and that the G-2 line below describes a gap the app
    // is actually in rather than one it has not seen yet.
    await expect.poll(() => socket.dials).toBeGreaterThan(dialsBefore)
    await pageB.getByTestId('sync-indicator').click()
    await expect(pageB.getByTestId('sync-detail-live-gap')).toBeVisible()
    await expect(pageB.getByTestId('sync-detail-live')).toHaveCount(0)
    await pageB.getByTestId('sync-detail-close').click()
    await expect(pageB.locator('ion-modal.show-modal')).toHaveCount(0)

    // A packs while B is deaf. The server broadcasts to nobody on B's side.
    await packItem(pageA, item)
    await expect(visiblePage(pageA).getByTestId('m4-done-bar')).toBeVisible()

    // Let the next redial through. It is the client's own backoff timer that
    // fires it — nothing here nudges the app — and the open that follows
    // pulls the gap over (Sync-API P-1).
    const reconnected = socket.nextPresence()
    const gapPulled = feedDrained(pageB, tripSyncOf(tripPath), true)
    socket.refuse = false
    await reconnected
    await gapPulled
    await expect(visiblePage(pageB).getByTestId('m4-done-bar')).toBeVisible()
    await expect(visiblePage(pageB).getByTestId(`m4-row-${item}`)).toBeHidden()

    await pageB.getByTestId('sync-indicator').click()
    await expect(pageB.getByTestId('sync-detail-live')).toBeVisible()

    await ctxA.close()
    await ctxB.close()
  })

  /**
   * E2E-G2-14 (Sync-API P-1): the app coming back — the browser's `online`
   * event here, the same handler serving `visibilitychange` and `pageshow` —
   * does not wait for the backoff. A mobile browser freezes a background
   * tab's timers, so a pending redial can be half a minute away when the
   * user looks at the screen; the resume pulls at once and redials at once.
   *
   * The gap is held the same way as in E2E-G2-13, and the difference is
   * asserted: the row arrives before any socket is back, because the resume
   * pull does not depend on one.
   */
  test('E2E-G2-14: coming back online pulls at once, without waiting for the socket', async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Flims ${id}`
    const item = `Schlafsack-${id}`

    const ctxA = await browser.newContext()
    const pageA = await bootPage(ctxA)
    const tripPath = await createTripViaWizard(pageA, { name: trip })
    await quickAddItem(pageA, item)

    const ctxB = await browser.newContext()
    const pageB = await ctxB.newPage()
    await seed(pageB, { mode: 'server' })
    const socket = await cuttableSocket(pageB)
    const subscribed = socket.nextPresence()
    await pageB.goto(tripPath)
    await expect(visiblePage(pageB).getByTestId(`m4-row-${item}`)).toBeVisible()
    await subscribed

    const dialsBefore = socket.dials
    socket.cut()
    await expect.poll(() => socket.dials).toBeGreaterThan(dialsBefore)

    await packItem(pageA, item)
    await expect(visiblePage(pageA).getByTestId('m4-done-bar')).toBeVisible()

    // Still refusing: the socket cannot be the reason the row arrives.
    await pageB.evaluate(() => window.dispatchEvent(new Event('online')))
    await expect(visiblePage(pageB).getByTestId('m4-done-bar')).toBeVisible()
    await expect(visiblePage(pageB).getByTestId(`m4-row-${item}`)).toBeHidden()
    await pageB.getByTestId('sync-indicator').click()
    await expect(pageB.getByTestId('sync-detail-live-gap')).toBeVisible()

    await ctxA.close()
    await ctxB.close()
  })
})

/**
 * E2E-G9-18 (G-9 cold-start deep link, ADR-033) — the half E2E-G9-06 could
 * not see.
 *
 * G9-06 runs in Local Mode, where the whole database is on the device and
 * every screen is served from it whatever the URL was. In `server` mode the
 * trip partition arrives over the wire, so every trip screen — M6, M11, M12,
 * M14, M16, M22 as well as M4 — has to ask for it. A sibling relying on
 * having been reached *through* M4 renders its empty state over rows that
 * exist on the server after a reload or a shared link straight onto it,
 * which is the #208 shape: a partition that has not arrived read as an
 * empty one.
 *
 * The case is deliberately its own context. Reusing the page that built the
 * trip would leave the partition already drained, and the assertion would
 * pass against the very build it exists to fail.
 */
test.describe('A trip sub-screen opened cold @single', () => {
  test.slow()

  test('E2E-G9-18: M6 reached by deep link renders the trip rows, not its empty state', async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Bergell ${id}`
    const item = `Gaskartusche-${id}`

    const ctxA = await browser.newContext()
    const pageA = await bootPage(ctxA)
    const tripPath = await createTripViaWizard(pageA, { name: trip })

    // The row is made on M6 itself — an entry of the list's own (FR-30.1),
    // which travels the same trip partition as a packing row — so the
    // deep-linked screen is the one that owns it.
    await pageA.goto(`${tripPath}/shopping`)
    const m6A = visiblePage(pageA).getByTestId('m6-page')
    await openListComposer(pageA, 'm6')
    await m6A.getByTestId('m6-add-input').locator('input').fill(item)
    await m6A.getByTestId('m6-add-submit').click()
    await expect(m6A.getByTestId('m6-row').filter({ hasText: item })).toBeVisible()
    await writesLanded(pageA)

    // A device that has never opened this trip, landing straight on M6.
    const ctxB = await browser.newContext()
    const pageB = await bootPage(ctxB, `${tripPath}/shopping`)

    const m6 = visiblePage(pageB).getByTestId('m6-page')
    await expect(m6.getByTestId('m6-row').filter({ hasText: item })).toBeVisible()

    await ctxA.close()
    await ctxB.close()
  })
})
