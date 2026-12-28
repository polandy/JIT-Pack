import {
  test,
  expect,
  expectTripOpen,
  setDateRange,
  tripAction,
  tripActionFromList,
  expectTripActionOffered,
  createTripViaWizard,
  chooseInSelect,
  setClock,
  SUBPIXEL_NOISE_PX,
} from './fixtures'
import {
  addPosition,
  addToGroup,
  backToTemplateList as backToList,
  createTemplate,
  visiblePage as visible,
} from './fixtures'
import type { Locator, Page } from '@playwright/test'
import { PATH } from './routes'
import { addOwnTask, openTasks } from './helpers/m4'
import { addSeriesTask, openSeries } from './helpers/m16'

/**
 * FR-2.7 / M22 — a trip's properties and its travellers, changed after the
 * wizard finished.
 *
 * Covers E2E-M22-01 (the screen is reachable from M4 and edits the trip),
 * E2E-M22-02 (a traveller added extends the per-person positions immediately,
 * per FR-27.4's amendment) and E2E-M22-08 (an edit keeps the fields it never showed), E2E-M22-03 (a traveller removed
 * takes their own row and **never a sibling's** — the failure that would
 * quietly empty half a packing list).
 *
 * Local Mode: the whole consequence rule runs client-side (invariant 4), so a
 * broken rule shows up here rather than behind a round trip.
 */

/**
 * A group with one **per-person** position — the shape the whole argument is
 * about. The assignment has to be set explicitly: a position is trip-global by
 * default, and a group of those generates one unassigned row no matter how
 * many people travel, which is not the case this file exists for.
 */
async function seedGroup(page: Page) {
  await page.goto(PATH.templates)
  await createTemplate(page, 'group', 'Wandern')
  await addPosition(page, 'Regenhose')

  await visible(page).getByText('Regenhose').first().click()
  await page.getByTestId('m8-details').click()
  await expect(page.getByTestId('m8-details-body')).toBeVisible()
  await page.getByTestId('m8-assign-person').click()
  // Quantity 2, so the packing row carries a G-6 stepper: a *partly* packed
  // row keeps its place in the list, where a fully packed one leaves through
  // the FR-25.2 pack-out and takes the signal this file needs with it.
  await page.getByTestId('m8-qty-inc').click()
  await expect(page.getByTestId('m8-position-sheet').locator('.glance')).toContainText('Per person')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('m8-position-sheet')).toBeHidden()

  await backToList(page)
}

/** M3 with two travellers and that group, so the trip carries two sibling rows. */
async function tripWithTwoTravellers(page: Page, name: string): Promise<string> {
  await page.goto(PATH.newTrip)
  await page.getByTestId('wizard-name').locator('input').fill(name)
  await page.getByTestId('wizard-next').click()

  await expect(page.getByTestId('wizard-step-2')).toBeVisible()
  for (const traveller of ['Xenia', 'Zoe']) {
    await page.getByTestId('wizard-add-traveler').click()
    await page.getByTestId('wizard-traveler-name').last().locator('input').fill(traveller)
  }
  await page.getByTestId('wizard-next').click()

  await expect(page.getByTestId('wizard-step-3')).toBeVisible()
  await visible(page).getByTestId('wizard-section-groups').locator('ion-checkbox').first().click()
  await page.getByTestId('wizard-next').click()

  await expect(page.getByTestId('wizard-step-4')).toBeVisible()
  await page.getByTestId('wizard-create').click()
  await expectTripOpen(page, name)
  return new URL(page.url()).pathname
}

/**
 * One traveller's share of the per-person position on M4.
 *
 * A per-person position renders as an FR-25.1 *cluster* — the name once, a
 * child row per traveller — and falls back to a flat "item · person" row when
 * only one instance is left. Both shapes have to count, or the removal case
 * would read its own success as a missing row.
 *
 * Both accessors open the cluster first (FR-25.23). It is not enough to open
 * it once per test: the fold is view state, so every `page.goto` here starts
 * it shut again.
 */
async function showPants(page: Page): Promise<void> {
  const head = visible(page).getByTestId('m4-cluster-Regenhose')
  // Wait for the position in *whichever* shape it took, so the branch below
  // reads a settled list rather than one that has not painted yet.
  await expect(head.or(visible(page).getByTestId('m4-row-Regenhose')).first()).toBeVisible()
  if ((await head.count()) === 0) return
  if ((await head.getAttribute('aria-expanded')) === 'false') await head.click()
  await expect(head).toHaveAttribute('aria-expanded', 'true')
}

async function pantsRowFor(page: Page, traveller: string): Promise<Locator> {
  await showPants(page)
  return visible(page)
    .getByTestId(`m4-child-Regenhose-${traveller}`)
    .or(visible(page).getByTestId('m4-row-Regenhose').filter({ hasText: traveller }))
}

/** Every traveller's share, whichever shape M4 chose. */
async function pantsRows(page: Page): Promise<Locator> {
  await showPants(page)
  return visible(page)
    .getByTestId(/^m4-child-Regenhose-/)
    .or(visible(page).getByTestId('m4-row-Regenhose'))
}

/**
 * The state, never a duration: the G-2 indicator returns to "on this device"
 * once the IndexedDB write has actually landed (FR-19.2), and every
 * `page.goto` in this file is a full reload that reads from there rather than
 * from the optimistic store.
 *
 * Without it, a case that fills the name, blurs and navigates fails under
 * load against correct code — the trip is on no M2 segment because the
 * rename has not been persisted when the reload throws the store away. The
 * screen's own repaint is not that signal; it is satisfied by the optimistic
 * row alone.
 */
async function localWriteSettled(page: Page) {
  await expect(page.getByTestId('sync-indicator')).toHaveAttribute('data-state', 'local')
}

async function openTripEdit(page: Page) {
  await tripAction(page, 'edit')
  await expect(visible(page).getByTestId('trip-edit-name')).toBeVisible()
}

/** The same screen, from M2's own menu with the list freshly loaded. */
async function openTripEditFromList(page: Page, name: string) {
  await page.goto(PATH.trips)
  await tripActionFromList(page, name, 'edit')
  await expect(visible(page).getByTestId('trip-edit-name')).toBeVisible()
}

test.describe('FR-2.7 — a trip can be edited after it is created', () => {
  // Built through M7/M8/M3 per spec §2.4, which lands near the default budget
  // on WebKit: declared rather than raced.
  test.slow()

  test.beforeEach(async ({ seedMode, page }) => {
    await seedMode({ mode: 'local' })
    await seedGroup(page)
  })

  test('E2E-M22-01: M4 opens the editor and the trip takes a new name', async ({ page }) => {
    const trip = await tripWithTwoTravellers(page, 'Herbstferien')
    await openTripEdit(page)

    const nameField = visible(page).getByTestId('trip-edit-name').locator('input')
    await nameField.fill('Herbstferien Wallis')
    await nameField.blur()

    // G-17 (ADR-035): the date is set through the app's picker, and the field
    // renders the locale display — never the ISO the state holds.
    await setDateRange(page, 'trip-edit-dates', { start: '2026-10-03', end: '2026-10-10' })
    await expect(visible(page).getByTestId('trip-edit-dates-value')).toHaveText('3–10 Oct 2026')

    // Asserted on the rendered screen, never on the URL: the name has to come
    // back through the store and repaint M4, which is the whole point.
    await localWriteSettled(page)
    await page.goto(trip)
    await expectTripOpen(page, 'Herbstferien Wallis')

    // The date write survived the round trip too, not only the optimistic paint.
    await openTripEdit(page)
    await expect(visible(page).getByTestId('trip-edit-dates-value')).toHaveText('3–10 Oct 2026')
  })

  test('E2E-M22-02: a traveller added extends the per-person rows straight away', async ({
    page,
  }) => {
    const trip = await tripWithTwoTravellers(page, 'Sommerferien')
    await expect(await pantsRows(page)).toHaveCount(2)

    await openTripEdit(page)
    await visible(page).getByTestId('traveler-add-input').locator('input').fill('Mia')
    await visible(page).getByTestId('traveler-add').click()

    // The report is the signal the screen owes the user, and it is also the
    // settled state to wait on — no clock involved. Asserted as the sentence
    // rather than as the digit: "1" is also in "1 item removed", so the bare
    // number would let the screen report the wrong half of FR-27.4's outcome.
    await expect(page.locator('ion-toast')).toContainText('1 item added')

    await localWriteSettled(page)
    await page.goto(trip)
    await expect(await pantsRows(page)).toHaveCount(3)
    await expect(await pantsRowFor(page, 'Mia')).toBeVisible()
  })

  /*
   * E2E-M22-18 (FR-27.4): the traveller follows the trip's groups at once; what
   * the group itself changed meanwhile stays the question on M4.
   */
  test('E2E-M22-18: a traveller added leaves the group’s own change open as a question', async ({
    page,
  }) => {
    const trip = await tripWithTwoTravellers(page, 'Sportferien')
    await addToGroup(page, 'Wandern', 'Stativ')
    await page.goto(trip)
    const proposal = visible(page).getByTestId('m4-group-proposal')
    await expect(proposal).toContainText('Stativ')

    await openTripEdit(page)
    await visible(page).getByTestId('traveler-add-input').locator('input').fill('Mia')
    await visible(page).getByTestId('traveler-add').click()
    await expect(page.locator('ion-toast')).toContainText('1 item added')

    await localWriteSettled(page)
    await page.goto(trip)
    await expect(await pantsRows(page)).toHaveCount(3)
    await expect(proposal).toContainText('Stativ')
    await expect(visible(page).getByTestId('m4-row-Stativ')).toHaveCount(0)
  })

  /*
   * FR-9.4 on a screen inside a trip, which has no tab bar (ADR-116): the toast
   * stands on screen and clear of the device's edge. Above the bar, where there
   * is one, is E2E-G24-04's. Geometry rather than pixels, settled first (the
   * toast animates in), so no clock is involved.
   */
  test('E2E-M22-09: the confirmation stands on screen, above the safe area', async ({ page }) => {
    await page.setViewportSize({ width: 430, height: 932 })
    await tripWithTwoTravellers(page, 'Herbstferien')
    await openTripEdit(page)
    await page.evaluate(() =>
      document.documentElement.style.setProperty('--ion-safe-area-bottom', '34px'),
    )
    await visible(page).getByTestId('traveler-add-input').locator('input').fill('Mia')
    await visible(page).getByTestId('traveler-add').click()

    const toast = page.locator('ion-toast')
    await expect(toast).toContainText('1')
    // Settled, not waited out. `presentToast` stamps this once Ionic's
    // `present()` has played the enter animation, so the box measured below is
    // the box the toast keeps. The clause before this one polled
    // `document.getAnimations()` for nothing running, which is also true
    // *before* the enter animation exists — so it could return with the
    // wrapper still translating, and the geometry read a position the toast
    // was only passing through. Measured on `main` at `8c8052d9`: 2 pass /
    // 1 fail over three repeats, against 6 / 6 for the clause below.
    await expect(toast).toHaveAttribute('data-presented', 'true')

    await expect(page.locator('nav.tab-bar')).toHaveCount(0)
    const box = await toast.evaluate((el) => {
      const rect = el.shadowRoot!.querySelector('.toast-wrapper')!.getBoundingClientRect()
      return { top: rect.top, bottom: rect.bottom, height: rect.height, screen: innerHeight }
    })
    expect(box.height).toBeGreaterThan(0)
    // Off the top of the screen would clear the edge too (see `laidOutTabBar` in toast.ts).
    expect(box.top).toBeGreaterThan(box.screen / 2)
    expect(box.bottom).toBeLessThanOrEqual(box.screen - 34 + SUBPIXEL_NOISE_PX)
  })

  test('E2E-M22-03: a traveller removed takes their row and never a sibling’s', async ({
    page,
  }) => {
    const trip = await tripWithTwoTravellers(page, 'Skiferien')
    await expect(await pantsRows(page)).toHaveCount(2)

    /*
     * Pack Xenia's share first, and that is not decoration — it is what makes
     * this case able to fail. Asserting only that her row is still there
     * passes against an over-broad removal too: the refresh re-resolves
     * afterwards and simply *generates her row again*, so the end state looks
     * identical while the row is a different one and everything done to it is
     * gone. Proved by mutation — detaching by position instead of by traveller
     * leaves this case green without the packed state asserted.
     */
    await (await pantsRowFor(page, 'Xenia')).getByTestId('row-plus').click()
    await expect(await pantsRowFor(page, 'Xenia')).toContainText('1/2')

    await openTripEdit(page)
    // By name: Ionic sets an input's value as a property, not an attribute, so
    // `input[value="Zoe"]` never matches — the row carries its own test id.
    await visible(page).getByTestId('traveler-row-Zoe').getByRole('button').click()

    const confirm = page.locator('ion-alert')
    await expect(confirm).toBeVisible()
    // The choice only appears because Xenia's row is packed — hers, not Zoe's,
    // so this asks about nothing of Zoe's and the plain confirm shows.
    await confirm.getByRole('button', { name: /^Remove$/i }).click()

    // Isolate the two halves: the roster losing Zoe proves the removal ran at
    // all, so a failure below is about the rows rather than about the click.
    await expect(visible(page).getByTestId('traveler-row-Zoe')).toHaveCount(0)

    await localWriteSettled(page)
    await page.goto(trip)
    // Zoe's share is gone and Xenia's is still there — asserted as two
    // separate facts. A count alone would be satisfied by a removal that took
    // both and a generation that put one back, which is the failure this case
    // exists for.
    await expect(await pantsRowFor(page, 'Zoe')).toHaveCount(0)
    await expect(await pantsRowFor(page, 'Xenia')).toBeVisible()
    // The same row, not a fresh one that looks like it.
    await expect(await pantsRowFor(page, 'Xenia')).toContainText('1/2')
  })

  test('E2E-M22-08: an edited trip is still on M2, because an edit is not the whole row', async ({
    page,
  }) => {
    await tripWithTwoTravellers(page, 'Pfingsten')
    await openTripEdit(page)

    const nameField = visible(page).getByTestId('trip-edit-name').locator('input')
    await nameField.fill('Pfingsten Tessin')
    await nameField.blur()

    // M2 lists by status, so a write that saved only the edited fields drops
    // the trip off *every* segment — and in Local Mode nothing pulls it back.
    // Asserted on the list rather than on the trip screen, which the defect
    // leaves intact.
    await localWriteSettled(page)
    await page.goto(PATH.trips)
    await visible(page).getByTestId('trips-filter-planned').click()
    await expect(visible(page).getByTestId('trip-row-Pfingsten Tessin')).toBeVisible()
  })

  test('E2E-M22-05: a packed row of theirs is the user’s choice, both ways', async ({ page }) => {
    const trip = await tripWithTwoTravellers(page, 'Osterferien')

    // Zoe's own share, part-packed: this is what the question is about.
    await (await pantsRowFor(page, 'Zoe')).getByTestId('row-plus').click()
    await expect(await pantsRowFor(page, 'Zoe')).toContainText('1/2')

    await openTripEdit(page)
    await visible(page).getByTestId('traveler-row-Zoe').getByRole('button').click()

    const confirm = page.locator('ion-alert')
    // Asked, and it says how much it is asking about — a choice offered over
    // an unnamed quantity can only be answered by guessing.
    await expect(confirm).toContainText('1 item is already packed')
    await confirm.getByRole('button', { name: /Remove everything/i }).click()

    await expect(visible(page).getByTestId('traveler-row-Zoe')).toHaveCount(0)
    await localWriteSettled(page)
    await page.goto(trip)
    // Gone, not merely unassigned — and Xenia's untouched share is still hers.
    // The count carries the first half: an *unassigned* row keeps neither
    // Zoe's name nor a child test id, so "Zoe's row is not there" is equally
    // true of a row that was only detached from her. One Regenhose row left
    // is what says it was deleted.
    await expect(await pantsRows(page)).toHaveCount(1)
    await expect(await pantsRowFor(page, 'Zoe')).toHaveCount(0)
    await expect(visible(page).getByTestId('m4-row-Regenhose')).toContainText('Xenia')
  })

  /**
   * The remove controls, and only those: `traveler-remove-note` shares the
   * prefix, so a prefix locator alone counts the explanation as a button and
   * never reaches zero.
   */
  function removeButtons(page: Page) {
    return visible(page).locator('ion-button[data-testid^="traveler-remove-"]')
  }

  test('E2E-M22-04: a started trip keeps the roster and offers no removal at all', async ({
    page,
  }) => {
    await tripWithTwoTravellers(page, 'Kurztrip')
    await tripAction(page, 'start')
    // The archive action appearing is the settled signal that the status moved.
    await expectTripActionOffered(page, 'archive')

    await openTripEdit(page)

    // Gone, not disabled. A vanished control may get hunted for, but a
    // control that is visibly there and does nothing is read as a broken
    // app, and the sentence under the list already answers the question the
    // ✕ would have raised.
    await expect(visible(page).getByTestId('traveler-remove-note')).toBeVisible()
    await expect(removeButtons(page)).toHaveCount(0)
    // Adding still works on a started trip — only removal is gated.
    await expect(visible(page).getByTestId('traveler-add')).toBeVisible()
  })

  test('E2E-M22-10: an archived trip’s properties are read-only, all but its series', async ({
    page,
  }) => {
    // UI-Spec M22's *States* line: "on an archived one the screen is
    // read-only, consistent with FR-27.4's 'past trips are never touched' —
    // except the series". The unit spec pins the date range; the name, the
    // roster and the add row are asserted here, the series in E2E-M22-15.
    await tripWithTwoTravellers(page, 'Letztes Jahr')
    await tripAction(page, 'start')
    await expectTripActionOffered(page, 'archive')
    await tripAction(page, 'archive')
    // FR-9.3: the archive action opens the closing pass, and *Fertig* is what
    // archives — skipping the pass is a supported path (E2E-M4-53 owns it).
    await page.getByTestId('m4-pass-finish').click()

    await openTripEdit(page)

    // The roster is rendered — every absence below is read against a screen
    // that is demonstrably there rather than against one that failed to load.
    await expect(visible(page).getByTestId('traveler-row-Xenia')).toBeVisible()
    await expect(visible(page).getByTestId('traveler-row-Zoe')).toBeVisible()

    await expect(visible(page).getByTestId('trip-edit-name').locator('input')).toHaveJSProperty(
      'readOnly',
      true,
    )
    await expect(visible(page).getByTestId('traveler-row-Xenia').locator('input')).toHaveJSProperty(
      'readOnly',
      true,
    )
    // "Read-only" has to mean every field but the series, the year included,
    // or it decays into a list of what was true when the case was written. A
    // select has no `readonly`; disabled is it.
    await expect(visible(page).getByTestId('trip-edit-year')).toHaveJSProperty('disabled', true)
    await expect(visible(page).getByTestId('trip-edit-series')).toHaveJSProperty('disabled', false)
    await expect(removeButtons(page)).toHaveCount(0)
    await expect(visible(page).getByTestId('traveler-add')).toHaveCount(0)
    await expect(visible(page).getByTestId('traveler-add-input')).toHaveCount(0)

    // And it says why: losing the ✕, the add row and the explanation
    // together is the shape ruled out for the *started* trip ("a control that
    // answers no tap reads as a broken app"), arrived at by a different
    // route. It is its own sentence rather than the started trip's: the
    // reason is different, and reusing that wording would say the trip has
    // not left yet.
    await expect(visible(page).getByTestId('trip-edit-archived-note')).toBeVisible()
    // The started-trip note is *not* what is showing — a shared testid would
    // let one sentence satisfy both cases.
    await expect(visible(page).getByTestId('traveler-remove-note')).toHaveCount(0)
  })

  // E2E-M22-15 (FR-2.7/FR-13.1): an older trip joins a series after the fact
  // — the one field an archived trip still offers, and what FR-9.5's radar
  // needs to find it.
  test('E2E-M22-15: an archived trip takes a new series, and leaves it again', async ({ page }) => {
    await createTripViaWizard(page, { name: 'Engadin 2024' })
    await tripAction(page, 'start')
    await expectTripActionOffered(page, 'archive')
    await tripAction(page, 'archive')
    await page.getByTestId('m4-pass-finish').click()
    await openTripEdit(page)
    await expect(visible(page).getByTestId('trip-edit-archived-note')).toContainText(
      'only its series',
    )

    await chooseInSelect(page, 'trip-edit-series', 'New series…')
    const typed = visible(page).getByTestId('trip-edit-series-name').locator('input')
    await typed.fill('Engadin')
    await typed.blur()
    await localWriteSettled(page)

    // Read back through M2, not the field: a series groups trips, and the
    // header over this one is that grouping after a reload threw the
    // optimistic store away.
    await page.goto(`${PATH.trips}?status=archived`)
    await expect(visible(page).getByTestId('series-header-Engadin')).toContainText('1 trip')

    await openTripEditFromList(page, 'Engadin 2024')
    await expect(visible(page).getByTestId('trip-edit-series').locator('.select-text')).toHaveText(
      'Engadin',
    )
    await chooseInSelect(page, 'trip-edit-series', 'No series')
    await localWriteSettled(page)
    await page.goto(`${PATH.trips}?status=archived`)
    // The trip row is the positive signal the header's absence is read against.
    await expect(visible(page).getByTestId('trip-row-Engadin 2024')).toBeVisible()
    await expect(visible(page).getByTestId('series-header-Engadin')).toHaveCount(0)
  })

  /**
   * E2E-M22-16 (FR-13.4, ADR-106): a dated trip joining a series afterwards
   * is offered the series' tasks — never one it already holds — and takes
   * over exactly the ones left ticked. „Not now" sets the series and writes
   * nothing; an archived trip, whose tasks are history, is offered nothing.
   *
   * Each M25 count is read before and after, so the one task taken over is
   * the difference rather than a total that would also fit a concatenation.
   */
  test('E2E-M22-16: a trip picking a series is offered its tasks, and takes the ticked ones', async ({
    page,
  }) => {
    await setClock(page, '2026-10-05T09:00:00+02:00')
    await createTripViaWizard(page, { name: 'Samedan 2026', series: 'Samedan Sommer' })
    await openSeries(page, 'Samedan Sommer')
    await addSeriesTask(page, 'Book the hotel')
    await addSeriesTask(page, 'Renew the vignette', 7)
    await addSeriesTask(page, 'Buy the ferry tickets', 14)

    const dated = { startDate: '2026-11-02', endDate: '2026-11-08' }
    const taskLines = (section: Locator) => section.locator('[data-testid^="trip-task-open-"]')

    await createTripViaWizard(page, { name: 'Samedan 2027', ...dated })
    await addOwnTask(page, 'Book the hotel')
    await expect(taskLines(await openTasks(page, 'before'))).toHaveCount(1)
    await openTripEdit(page)
    await chooseInSelect(page, 'trip-edit-series', 'Samedan Sommer')
    const sheet = page.getByTestId('series-offer-sheet')
    await expect(sheet).toBeVisible()
    await expect(sheet.getByTestId('series-offer-already-Book the hotel')).toContainText(
      'already on the trip',
    )
    await expect(sheet.getByTestId('series-offer-task-Book the hotel')).toHaveCount(0)
    const vignette = sheet.getByTestId('series-offer-task-Renew the vignette')
    const ferry = sheet.getByTestId('series-offer-task-Buy the ferry tickets')
    await expect(vignette).toContainText('due Mon, 26.10')
    await expect(ferry).toContainText('due Mon, 19.10')
    await expect(vignette.locator('button.tick')).toHaveAttribute('aria-pressed', 'true')
    await expect(ferry.locator('button.tick')).toHaveAttribute('aria-pressed', 'true')

    await ferry.locator('button.tick').click()
    await expect(ferry.locator('button.tick')).toHaveAttribute('aria-pressed', 'false')
    await expect(sheet.getByTestId('series-offer-apply')).toHaveText('Take over 1')
    await sheet.getByTestId('series-offer-apply').click()
    await expect(sheet).toBeHidden()
    await localWriteSettled(page)

    await page.getByTestId('header-back').click()
    const before = await openTasks(page, 'before')
    await expect(taskLines(before)).toHaveCount(2)
    await expect(before.getByTestId('trip-task-open-Renew the vignette')).toBeVisible()
    await expect(before.getByTestId('trip-task-open-Buy the ferry tickets')).toHaveCount(0)

    // „Not now": the series is set, the trip's tasks untouched.
    await createTripViaWizard(page, { name: 'Samedan 2028', ...dated })
    await addOwnTask(page, 'Pack the bikes')
    await openTripEdit(page)
    await chooseInSelect(page, 'trip-edit-series', 'Samedan Sommer')
    await expect(sheet).toBeVisible()
    await sheet.getByTestId('series-offer-skip').click()
    await expect(sheet).toBeHidden()
    await localWriteSettled(page)
    await page.getByTestId('header-back').click()
    const skipped = await openTasks(page, 'before')
    await expect(skipped.getByTestId('trip-task-open-Pack the bikes')).toBeVisible()
    await expect(taskLines(skipped)).toHaveCount(1)
    await openTripEditFromList(page, 'Samedan 2028')
    await expect(visible(page).getByTestId('trip-edit-series').locator('.select-text')).toHaveText(
      'Samedan Sommer',
    )

    // An archived trip takes the series and is offered nothing: the select
    // reading the new name is the positive signal the sheet's absence is
    // read against. Undated, as E2E-M22-15's is — an undated live trip is
    // still offered the tasks (with no day), so the status is what refuses.
    await createTripViaWizard(page, { name: 'Samedan 2025' })
    await tripAction(page, 'start')
    await expectTripActionOffered(page, 'archive')
    await tripAction(page, 'archive')
    await page.getByTestId('m4-pass-finish').click()
    // M2's menu rather than M4's: the archived banner is what M4 shows now,
    // and the list is where an archived trip is found again.
    await openTripEditFromList(page, 'Samedan 2025')
    await expect(visible(page).getByTestId('trip-edit-archived-note')).toBeVisible()
    await chooseInSelect(page, 'trip-edit-series', 'Samedan Sommer')
    await expect(visible(page).getByTestId('trip-edit-series').locator('.select-text')).toHaveText(
      'Samedan Sommer',
    )
    // The modal stays mounted while closed; the pick opens it synchronously
    // when there is an offer, so hidden after the select moved is the answer.
    await expect(sheet).toBeHidden()
  })

  // E2E-M22-12 (FR-2.1b/FR-2.7): the year is editable after creation.
  //
  // Without M22, `TripEdit`'s only writers are M3's wizard and the clone form,
  // both at creation, so a typo would be permanent — on the one temporal fact
  // FR-2.1b makes required, and the one M2 sorts and groups by.
  test('E2E-M22-12: a trip’s year can be corrected, and M2 moves it', async ({ page }) => {
    const thisYear = 2026
    await setClock(page, '2026-10-05T09:00:00+02:00')
    await createTripViaWizard(page, { name: 'Falsches Jahr' })
    await openTripEdit(page)

    await chooseInSelect(page, 'trip-edit-year', String(thisYear + 1))

    // Read back through the list, not through the field: a select repainting
    // its own value satisfies an assertion on itself, and the year's whole
    // job is to place the trip. M2 groups by series and sorts by year, so the
    // row's own year line is what moved.
    await page.goto(PATH.trips)
    await expect(visible(page).getByTestId('trip-row-Falsches Jahr')).toContainText(
      String(thisYear + 1),
    )

    // And it survives leaving the screen — the form mirrors the trip, so a
    // value that only lives in the ref reads identically until a reload.
    await openTripEditFromList(page, 'Falsches Jahr')
    // `.select-text`, not the host: an `ion-select`'s own text is every option
    // it carries, so an assertion on the host passes on a select nobody has
    // touched (the trap E2E-M16-01 records).
    await expect(visible(page).getByTestId('trip-edit-year').locator('.select-text')).toHaveText(
      String(thisYear + 1),
    )
  })

  test('E2E-M22-11: a traveller renamed in place keeps the rows she already packed', async ({
    page,
  }) => {
    // UI-Spec M22 names three affordances per roster row — rename in place, ＋
    // and ✕ — and this case operates the rename. The rule underneath is
    // FR-2.7's: a rename is a rename, never a removal plus an addition, which
    // would detach every row pointing at the person. The composable asserts
    // that on the mutation; the screen's own blur wiring reads the value off
    // the Ionic host, which no unit test sees.
    const trip = await tripWithTwoTravellers(page, 'Namenswechsel')

    // Her share, part-packed: the work that a remove-plus-add would lose.
    await (await pantsRowFor(page, 'Xenia')).getByTestId('row-plus').click()
    await expect(await pantsRowFor(page, 'Xenia')).toContainText('1/2')

    await openTripEdit(page)
    const field = visible(page).getByTestId('traveler-row-Xenia').locator('input')
    await field.fill('Xenia Meier')
    await field.blur()

    // The row is keyed by the name the user can see, so the roster repainting
    // under the new one is the settled state — no clock involved.
    await expect(visible(page).getByTestId('traveler-row-Xenia Meier')).toBeVisible()
    await expect(visible(page).getByTestId('traveler-row-Xenia')).toHaveCount(0)

    await localWriteSettled(page)
    await page.goto(trip)
    // Two shares still, and hers is the same row: a rename that had gone
    // through a removal would have taken the packed count with it, and one
    // that had gone through an addition would have left three.
    await expect(await pantsRows(page)).toHaveCount(2)
    await expect(await pantsRowFor(page, 'Xenia Meier')).toContainText('1/2')
  })

  test('E2E-M22-07: a planning trip does offer the removal control', async ({ page }) => {
    // The positive half of E2E-M22-04: without it, "no ✕ on a started trip"
    // would also pass against a screen that never renders one at all.
    await tripWithTwoTravellers(page, 'Vor dem Start')
    await openTripEdit(page)

    await expect(removeButtons(page)).toHaveCount(2)
    await expect(visible(page).getByTestId('traveler-remove-note')).toHaveCount(0)
  })
})
