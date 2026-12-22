import { test, expect, createTripViaWizard, expectTripOpen, setClock, tripAction } from './fixtures'
import {
  addPosition,
  backToTemplateList as backToList,
  createTemplate,
  includeGroup,
  visiblePage as visible,
} from './fixtures'
import type { Page } from '@playwright/test'
import { chooseInSelect, fillIonic, setDateRange } from './helpers/ionic'
import { writesLanded } from './helpers/page'
import { openTasks, openTripTasks } from './helpers/m4'
import { addSeriesTask, openSeries } from './helpers/m16'
import { PATH } from './routes'
import { createMasterItem, openGroupFromList } from './helpers/templates'

/**
 * M3 step 3 — generating a trip from a *composed* template (§3.27).
 *
 * Covers E2E-M3-11 (the two scopes as separate sections, and a composition
 * that resolves for real: deduped count, merge named with both groups) and
 * E2E-M3-13 (the FR-27.7 task count in the preview, and the task arriving on
 * the generated row as an FR-7.3 preparation) and E2E-M3-21 (a per-person position an
 * empty roster cannot place is named rather than dropped).
 *
 * Local Mode throughout, and deliberately: generation, include expansion and
 * task materialisation all run client-side (invariant 4), so the mode without
 * a server is the one where a missing client rule shows up. It is also the
 * strictest check that nothing here quietly needs a round trip.
 */

/** Set a position's dedup strategy or season condition through its Details block. */
async function setPositionDetails(
  page: Page,
  name: string,
  set: { dedup?: 'max' | 'sum'; condition?: string },
) {
  await visible(page).locator('ion-item h2').filter({ hasText: name }).first().click()
  await expect(page.getByTestId('m8-position-sheet')).toBeVisible()
  await page.getByTestId('m8-details').click()
  if (set.dedup) await page.getByTestId(`m8-dedup-${set.dedup}`).click()
  if (set.condition) await page.getByTestId(`m8-cond-${set.condition}`).click()
  await page.getByTestId('m8-position-close').click()
  await expect(page.getByTestId('m8-position-sheet')).toHaveCount(0)
  await writesLanded(page)
}

/** One group under one Vorlage — the least composition a case can need. */
async function seedOneGroup(page: Page) {
  await page.goto(PATH.templates)

  await createTemplate(page, 'group', 'Makro')
  await addPosition(page, 'Kamera')
  await addPosition(page, 'Makro-Objektiv')
  await backToList(page)

  await createTemplate(page, 'template', 'Fototage')
  await includeGroup(page, 'Makro')
  await backToList(page)
}

/** The owner's scenario: two photo groups sharing a camera, under one Vorlage. */
async function seedComposition(page: Page) {
  await page.goto(PATH.templates)

  await createTemplate(page, 'group', 'Makro')
  await addPosition(page, 'Kamera')
  await addPosition(page, 'Makro-Objektiv')
  await backToList(page)

  await createTemplate(page, 'group', 'Wildlife')
  await addPosition(page, 'Kamera')
  await addPosition(page, 'Teleobjektiv')
  await backToList(page)

  await createTemplate(page, 'template', 'Fototage')
  await includeGroup(page, 'Makro')
  await includeGroup(page, 'Wildlife')
  await backToList(page)
}

/** Hang an FR-27.7 preparation task off the Kamera position of a group. */
async function addTaskToPosition(page: Page, group: string, item: string, task: string) {
  await openGroupFromList(page, group)

  await visible(page).locator('ion-item').filter({ hasText: item }).first().click()
  const composer = page.getByTestId('m8-task-input').locator('input')
  await composer.fill(task)
  await composer.press('Enter')
  await expect(page.getByTestId('m8-task-row')).toContainText(task)
  await page.getByTestId('m8-position-close').click()
}

/** Add an FR-7.4 trip task to a template through M8's own section. */
async function addTripTask(page: Page, scope: 'template' | 'group', name: string, task: string) {
  await page.goto(PATH.templates)
  await visible(page).getByTestId(`m7-scope-${scope}`).click()
  await visible(page).locator('ion-item').filter({ hasText: name }).first().click()
  await expect(page.getByTestId('header-title')).toHaveText(name)

  const composer = visible(page).getByTestId('m8-trip-task-input')
  await fillIonic(composer, task)
  await composer.locator('input').press('Enter')
  await expect(visible(page).getByTestId(`m8-trip-task-${task}`)).toBeVisible()
}

/**
 * Walk M3 to step 3 with a name and nothing else — the FR-2.1b minimum.
 *
 * The wait between filling and clicking is load-bearing, not decoration:
 * `fill()` resolves once the input holds the text, while step 1's gate opens
 * only after Vue has handled `ionInput`. Clicking straight after the fill is a
 * race that loses under parallel load — Playwright finds the ion-button
 * "visible, enabled and stable", clicks the disabled control inside it, and
 * then waits out the full timeout. The gate's own aria state is the signal
 * that the model caught up (the same seam E2E-M3-01 uses).
 */
async function wizardToStepThree(page: Page, name: string) {
  await page.goto(PATH.newTrip)
  await page.getByTestId('wizard-name').locator('input').fill(name)
  await expect(page.getByTestId('wizard-next')).not.toHaveAttribute('aria-disabled', 'true')
  await page.getByTestId('wizard-next').click()
  await expect(page.getByTestId('wizard-step-2')).toBeVisible()
  await page.getByTestId('wizard-next').click()
  await expect(page.getByTestId('wizard-step-3')).toBeVisible()
}

test.describe('M3 step 3 — composed templates (§3.27)', () => {
  // Spec §2.4 forbids injecting preconditions, so each case builds a template,
  // its groups and their positions by driving M7/M8 — far more UI work than a
  // unit that only reads a screen. On WebKit that lands near the 30 s default,
  // and crossing it under parallel load produced failures at whatever step the
  // clock happened to run out on. Declaring the budget is the honest fix; the
  // alternative is a suite that fails by arithmetic rather than by defect.
  test.slow()

  test.beforeEach(async ({ seedMode }) => {
    await seedMode({ mode: 'local' })
  })

  test('E2E-M3-11: the scopes are separate sections, and a Vorlage resolves through its groups', async ({
    page,
  }) => {
    await seedComposition(page)
    await wizardToStepThree(page, 'Fototour 2026')

    // FR-27.6: two sections, each holding only its own scope. Asserted on the
    // row titles, not on the section text: under FR-27.12 a Vorlage's row also
    // *names its items*, so "Makro-Objektiv" legitimately appears under
    // Ferien-Vorlagen and a substring check would read that as a stray group.
    const vorlagen = visible(page).getByTestId('wizard-section-templates')
    const gruppen = visible(page).getByTestId('wizard-section-groups')
    await expect(vorlagen.locator('ion-item h3')).toHaveText(['Fototage'])
    await expect(gruppen.locator('ion-item h3')).toHaveText(['Makro', 'Wildlife'])

    // FR-27.2: the Vorlage owns no positions of its own — its count is what
    // the composition resolves to. Before include expansion this read "0".
    await expect(vorlagen).toContainText('3 items')

    await vorlagen.locator('ion-checkbox').first().click()

    // The camera arrives once, and the preview says which groups asked for it.
    await expect(visible(page).getByTestId('wizard-item-count')).toContainText('3 items')
    const merges = visible(page).getByTestId('wizard-merges')
    await expect(merges).toContainText('Kamera')
    await expect(merges).toContainText('Makro & Wildlife')

    // Both groups are already on board — the rows say so rather than letting
    // a second tap look like it added something.
    await expect(gruppen).toContainText('already included via “Fototage”')
  })

  test('E2E-M3-17: a group row says what is in it, and the chevron shows the rest', async ({
    page,
  }) => {
    await seedComposition(page)
    await wizardToStepThree(page, 'Fototour 2026')

    const gruppen = visible(page).getByTestId('wizard-section-groups')
    // C: the row answers the easy case without a tap — ordered by item name.
    await expect(gruppen).toContainText('Kamera · Makro-Objektiv')

    // A: the chevron opens the read-only sheet on the resolved content. The
    // testid carries the template's uuid, so the row is found by its name.
    await gruppen.locator('ion-item').filter({ hasText: 'Makro' }).first().locator('button').click()
    const sheet = page.getByTestId('group-peek-sheet')
    await expect(sheet.getByTestId('group-peek-name')).toHaveText('Makro')
    await expect(sheet.getByTestId('group-peek-line')).toHaveCount(2)

    // A look, not an editor: close is the only thing it offers.
    await expect(sheet.locator('button')).toHaveCount(1)
    await sheet.getByTestId('group-peek-close').click()
    await expect(page.locator('ion-modal.show-modal')).toHaveCount(0)

    // The draft survived — which is the whole point of not leaving for M8.
    await expect(visible(page).getByTestId('wizard-step-3')).toBeVisible()
  })

  test('E2E-M3-18: a row dropped in the review lands as skipped, not missing (FR-2.6/5.5)', async ({
    page,
  }) => {
    await seedComposition(page)
    await wizardToStepThree(page, 'Fototour 2026')
    await visible(page)
      .getByTestId('wizard-section-templates')
      .locator('ion-checkbox')
      .first()
      .click()
    await page.getByTestId('wizard-next').click()
    await expect(page.getByTestId('wizard-step-4')).toBeVisible()

    const before = await visible(page).getByTestId('wizard-review-row').count()
    const camera = visible(page)
      .getByTestId('wizard-review-row')
      .filter({ hasText: 'Kamera' })
      .first()
    await camera.getByTestId('wizard-review-drop').click()

    // Still on the review — the decision is visible rather than a row quietly
    // gone — and the count stops including what is no longer coming.
    await expect(visible(page).getByTestId('wizard-review-row')).toHaveCount(before)
    const dropped = await page.getByTestId('wizard-create').textContent()

    // Reversible, and *asserted* by taking it back rather than by the presence
    // of a button: a restore that did nothing would pass that.
    await camera.getByTestId('wizard-review-restore').click()
    await expect(camera.getByTestId('wizard-review-drop')).toBeVisible()
    await expect(page.getByTestId('wizard-create')).not.toHaveText(dropped ?? '')

    // Drop it again — this is the state the trip is created from.
    await camera.getByTestId('wizard-review-drop').click()
    await expect(page.getByTestId('wizard-create')).toHaveText(dropped ?? '')

    await page.getByTestId('wizard-create').click()
    await expectTripOpen(page, 'Fototour 2026')

    // On the trip it is *skipped*, not absent: FR-25.2 hides it with the done
    // rows, and revealing them shows it. A deleted row would teach the next
    // trip nothing (FR-5.5).
    await expect(visible(page).getByText('Kamera')).toHaveCount(0)
    await visible(page).getByTestId('m4-done-bar').click()
    await expect(visible(page).getByText('Kamera').first()).toBeVisible()
  })

  test('E2E-M3-12: a single item joins the trip, and one already there is only reported', async ({
    page,
  }) => {
    await seedComposition(page)
    // An inventory item no picked template carries. It enters the inventory
    // through a group (§2.4: the app's own paths only) that stays unpicked.
    await page.goto(PATH.templates)
    await createTemplate(page, 'group', 'Sonstiges')
    await addPosition(page, 'Drohne')
    await backToList(page)

    await wizardToStepThree(page, 'Fototour 2026')
    await visible(page)
      .getByTestId('wizard-section-templates')
      .locator('ion-checkbox')
      .first()
      .click()
    await expect(visible(page).getByTestId('wizard-item-count')).toContainText('3 items')

    // A single item the composition does not carry raises the count.
    await visible(page).getByTestId('wizard-item-search').fill('Droh')
    await visible(page).getByTestId('wizard-item-suggestions').getByText('Drohne').click()
    await expect(visible(page).getByTestId('wizard-item-chips')).toContainText('Drohne')
    await expect(visible(page).getByTestId('wizard-item-count')).toContainText('4 items')

    // One the picked Vorlage already brings is reported, and changes nothing.
    await visible(page).getByTestId('wizard-item-search').fill('Kam')
    await visible(page).getByTestId('wizard-item-suggestions').getByText('Kamera').click()
    await expect(visible(page).getByTestId('wizard-item-duplicates')).toContainText('Kamera')
    await expect(visible(page).getByTestId('wizard-item-count')).toContainText('4 items')

    // The chip is the state, and it is removable.
    await visible(page).getByTestId('wizard-item-chips').getByText('Drohne').click()
    await expect(visible(page).getByTestId('wizard-item-count')).toContainText('3 items')

    // Add it back and finish: the row has to reach the trip, which is the
    // half a count on a preview cannot prove.
    await visible(page).getByTestId('wizard-item-search').fill('Droh')
    await visible(page).getByTestId('wizard-item-suggestions').getByText('Drohne').click()
    await page.getByTestId('wizard-next').click()
    await expect(page.getByTestId('wizard-step-4')).toBeVisible()
    await page.getByTestId('wizard-create').click()
    await expectTripOpen(page, 'Fototour 2026')
    // By the row's test id, not by its heading text: during the wizard -> M4
    // transition both pages are briefly un-hidden, so a heading named "Drohne"
    // matches the step-4 preview *and* the packing row, and the assertion
    // fails as a strict-mode violation depending on which frame it lands in.
    // The row id is unique, and it is also the stronger claim.
    await expect(visible(page).getByTestId('m4-row-Drohne')).toBeVisible()
  })

  /**
   * E2E-M3-07 (FR-20.3/20.4): the preview reports the companions a ticked
   * template pulls in; step 4 names each with its main item, says which one
   * was already on the list, and offers the suggested one as an opt-in.
   *
   * The suggestion is the positive signal for its own absence: it is off until
   * ticked, and only the tick takes it (and the count) into the trip.
   */
  test('E2E-M3-07: companions are pulled in, deduplicated and offered as opt-in suggestions', async ({
    page,
  }) => {
    // Each companion is declared from its own editor, on the main item.
    await createMasterItem(page, 'Kamera')
    for (const name of ['Akku', 'Stativplatte', 'Ladegerät']) {
      await createMasterItem(page, name)
      await visible(page).getByTestId('m10-add-dependency').click()
      await visible(page).getByTestId('m10-dependency-main-Kamera').click()
      await expect(visible(page).getByTestId('m10-dependency-mode-Kamera')).toBeVisible()
      await writesLanded(page)
    }
    // Stativplatte is the one that needs its mode set.
    await page.goto(PATH.items)
    await visible(page).getByTestId('m9-row').filter({ hasText: 'Stativplatte' }).click()
    await visible(page).getByTestId('m10-dependency-mode-Kamera').click()
    await page.locator('ion-popover ion-select-popover ion-item', { hasText: 'Suggested' }).click()
    await expect(page.locator('ion-popover ion-select-popover')).toHaveCount(0)
    await writesLanded(page)

    await page.goto(PATH.templates)
    await createTemplate(page, 'template', 'Fototag')
    await addPosition(page, 'Kamera')
    await addPosition(page, 'Ladegerät')
    await backToList(page)

    await wizardToStepThree(page, 'Fototour 2026')
    await visible(page)
      .getByTestId('wizard-section-templates')
      .locator('ion-checkbox')
      .first()
      .click()
    // The template's own two positions; Ladegerät is a companion too, but already one of them.
    await expect(visible(page).getByTestId('wizard-item-count')).toContainText('2 items')
    await expect(visible(page).getByTestId('wizard-step-3')).toContainText(
      '+ 1 companion item (Akku)',
    )

    await page.getByTestId('wizard-next').click()
    const review = visible(page).getByTestId('wizard-step-4')
    await expect(review).toBeVisible()
    await expect(review).toContainText('Akku')
    await expect(review).toContainText('with Kamera')
    await expect(review).toContainText('Ladegerät: already on the list, not duplicated')
    const suggestion = review.locator('[data-testid^="wizard-companion-suggestion-"]')
    await expect(suggestion).toHaveCount(1)
    await expect(suggestion).toContainText('Stativplatte')
    await expect(suggestion).toContainText('suggested with Kamera')

    await suggestion.locator('ion-checkbox').click()
    await page.getByTestId('wizard-create').click()
    await expectTripOpen(page, 'Fototour 2026')
    // The row ids, for the same reason as in E2E-M3-12: the wizard is still fading.
    for (const name of ['Kamera', 'Akku', 'Stativplatte', 'Ladegerät']) {
      await expect(visible(page).getByTestId(`m4-row-${name}`)).toHaveCount(1)
    }
  })

  /**
   * E2E-M3-06 (FR-2.2/2.3/15.2): two groups ticked on step 3 — the footer
   * counts the deduplicated set, names the overlap with its strategy, and
   * lists what the trip's season excluded, with the reason.
   *
   * The two chips are the positive signals: each moves the count, so a footer
   * that ignored the dedup or the condition would read differently.
   */
  test('E2E-M3-06: the footer counts the deduped set, names the overlap and the excluded item @webkit', async ({
    page,
  }) => {
    await page.goto(PATH.templates)
    await createTemplate(page, 'group', 'Sommer')
    await addPosition(page, 'Kamera')
    await setPositionDetails(page, 'Kamera', { dedup: 'sum' })
    await addPosition(page, 'Sonnencreme')
    await backToList(page)

    await createTemplate(page, 'group', 'Winter')
    await addPosition(page, 'Kamera')
    await setPositionDetails(page, 'Kamera', { dedup: 'sum' })
    await addPosition(page, 'Handschuhe')
    await setPositionDetails(page, 'Handschuhe', { condition: 'winter' })
    await backToList(page)

    await page.goto(PATH.newTrip)
    await page.getByTestId('wizard-name').locator('input').fill('Alpentour 2026')
    await page.getByTestId('wizard-more').click()
    await chooseInSelect(page, 'wizard-season', 'Summer')
    await page.getByTestId('wizard-next').click()
    await expect(page.getByTestId('wizard-step-2')).toBeVisible()
    await page.getByTestId('wizard-next').click()
    await expect(page.getByTestId('wizard-step-3')).toBeVisible()

    const groups = visible(page).getByTestId('wizard-section-groups')
    await groups.locator('ion-item').filter({ hasText: 'Sommer' }).locator('ion-checkbox').click()
    await expect(visible(page).getByTestId('wizard-item-count')).toContainText('2 items')
    await expect(visible(page).getByTestId('wizard-merges')).toHaveCount(0)

    await groups.locator('ion-item').filter({ hasText: 'Winter' }).locator('ion-checkbox').click()
    // Kamera once (sum), Sonnencreme; Handschuhe is skipped for a summer trip.
    await expect(visible(page).getByTestId('wizard-item-count')).toContainText('2 items')
    await expect(visible(page).getByTestId('wizard-merges')).toContainText(
      'Kamera 2× — sum from Sommer & Winter',
    )
    const excluded = visible(page).getByTestId('wizard-step-3').locator('details')
    await expect(excluded).toContainText('1 excluded by conditions')
    await expect(excluded).toContainText('Handschuhe — skipped: season ≠ winter')
  })

  /**
   * E2E-M3-02 (FR-13.1/13.2): the series picker offers a series made inline
   * and prefills the *empty* attribute chips from its defaults — a chip the
   * user already set keeps its value.
   */
  test('E2E-M3-02: picking a series prefills empty attribute chips, and never overwrites a set one', async ({
    page,
  }) => {
    await createTripViaWizard(page, { name: 'Elba 2025', series: 'Elba' })
    await openSeries(page, 'Elba')
    await chooseInSelect(page, 'm16-season', 'Winter')

    await page.goto(PATH.newTrip)
    await page.getByTestId('wizard-more').click()
    const summary = visible(page).getByTestId('wizard-more-summary')
    await chooseInSelect(page, 'wizard-series', 'Elba')
    await expect(summary).toHaveText('Elba · Winter')
    await expect(visible(page).getByTestId('wizard-season')).toContainText('Winter')

    // Inline "New series…": the typed name is what the fold states.
    await chooseInSelect(page, 'wizard-series', 'New series')
    await visible(page).getByTestId('wizard-series-name').locator('input').fill('Korsika')
    await expect(summary).toHaveText('Korsika · Winter')

    // A chip set by hand before the pick survives it.
    await page.goto(PATH.newTrip)
    await page.getByTestId('wizard-more').click()
    await chooseInSelect(page, 'wizard-season', 'Summer')
    await chooseInSelect(page, 'wizard-series', 'Elba')
    await expect(visible(page).getByTestId('wizard-more-summary')).toHaveText('Elba · Summer')
  })

  /**
   * E2E-M3-08 (FR-14.1/14.2): step 4 shows the template's quantity and, on a
   * trip of a series that has packed the item before, a one-tap history
   * suggestion that takes the quantity over.
   *
   * The first trip is made with a hand-set 5; the second reads "<year>: 5 → use
   * 5" against the template's 1, and the hint is gone once taken — the
   * absence is what proves the tap changed the row.
   */
  test('E2E-M3-08: step 4 shows the template quantity and a one-tap history suggestion', async ({
    page,
  }) => {
    await setClock(page, '2026-11-19T09:00:00+01:00')
    await page.goto(PATH.templates)
    await createTemplate(page, 'group', 'Basis')
    await addPosition(page, 'Socken')
    await backToList(page)

    /** Walk M3 for a trip of the Elba series, up to step 4. */
    async function toReview(name: string, start: string, end: string) {
      await page.goto(PATH.newTrip)
      await page.getByTestId('wizard-name').locator('input').fill(name)
      await setDateRange(page, 'wizard-dates', { start, end })
      await page.getByTestId('wizard-more').click()
      await chooseInSelect(page, 'wizard-series', 'Elba')
      await page.getByTestId('wizard-next').click()
      await expect(page.getByTestId('wizard-step-2')).toBeVisible()
      await page.getByTestId('wizard-next').click()
      await expect(page.getByTestId('wizard-step-3')).toBeVisible()
      await visible(page)
        .getByTestId('wizard-section-groups')
        .locator('ion-checkbox')
        .first()
        .click()
      await page.getByTestId('wizard-next').click()
      await expect(page.getByTestId('wizard-step-4')).toBeVisible()
    }

    // The series has to exist before the picker can offer it.
    await createTripViaWizard(page, { name: 'Elba 2026', series: 'Elba' })
    await toReview('Elba 2027', '2027-08-01', '2027-08-08')
    const row = visible(page).getByTestId('wizard-review-row')
    await expect(visible(page).getByTestId('wizard-review-qty')).toHaveText('1')
    await expect(visible(page).getByTestId('wizard-history-hint')).toHaveCount(0)
    await row.locator('ion-input input').fill('5')
    await expect(visible(page).getByTestId('wizard-review-qty')).toHaveText('5')
    await page.getByTestId('wizard-create').click()
    await expectTripOpen(page, 'Elba 2027')
    await writesLanded(page)

    await toReview('Elba 2028', '2028-08-01', '2028-08-08')
    await expect(visible(page).getByTestId('wizard-review-qty')).toHaveText('1')
    await expect(visible(page).getByTestId('wizard-history-hint')).toContainText(': 5 → use 5')
    await visible(page).getByTestId('wizard-history-hint').click()
    await expect(visible(page).getByTestId('wizard-review-qty')).toHaveText('5')
    await expect(visible(page).getByTestId('wizard-history-hint')).toHaveCount(0)
    await page.getByTestId('wizard-create').click()
    await expectTripOpen(page, 'Elba 2028')
    await expect(visible(page).getByTestId('m4-row-Socken')).toContainText('5')
  })

  /**
   * E2E-M3-09 (FR-13.3): step 4 offers the series' destination checklist as an
   * opt-out extra; ticked it lands on the trip, unticked it stays behind.
   */
  test('E2E-M3-09: step 4 offers the series checklist, and an unticked offer stays behind', async ({
    page,
  }) => {
    await createTripViaWizard(page, { name: 'Elba 2026', series: 'Elba' })
    await openSeries(page, 'Elba')
    await visible(page).getByTestId('m16-checklist-input').locator('input').fill('Sonnencreme')
    await visible(page).getByTestId('m16-checklist-add').click()
    await expect(visible(page).getByTestId('m16-checklist-row')).toHaveCount(1)

    /** Walk M3 for a trip of the Elba series, up to step 4. */
    async function toReview(name: string) {
      await page.goto(PATH.newTrip)
      await page.getByTestId('wizard-name').locator('input').fill(name)
      await page.getByTestId('wizard-more').click()
      await chooseInSelect(page, 'wizard-series', 'Elba')
      await page.getByTestId('wizard-next').click()
      await expect(page.getByTestId('wizard-step-2')).toBeVisible()
      await page.getByTestId('wizard-next').click()
      await expect(page.getByTestId('wizard-step-3')).toBeVisible()
      await page.getByTestId('wizard-next').click()
      await expect(page.getByTestId('wizard-step-4')).toBeVisible()
    }

    await toReview('Elba 2027')
    const offer = visible(page).getByTestId('wizard-checklist-offer')
    await expect(offer).toContainText('Add 1 item from the destination checklist')
    await expect(visible(page).getByTestId('wizard-checklist-labels')).toHaveText('Sonnencreme')
    await expect(offer.locator('ion-checkbox')).toHaveJSProperty('checked', true)
    await page.getByTestId('wizard-create').click()
    await expectTripOpen(page, 'Elba 2027')
    await expect(visible(page).getByTestId('m4-row-Sonnencreme')).toBeVisible()
    await writesLanded(page)

    await toReview('Elba 2028')
    await visible(page).getByTestId('wizard-checklist-offer').locator('ion-checkbox').click()
    await expect(
      visible(page).getByTestId('wizard-checklist-offer').locator('ion-checkbox'),
    ).toHaveJSProperty('checked', false)
    await page.getByTestId('wizard-create').click()
    await expectTripOpen(page, 'Elba 2028')
    await expect(visible(page).getByTestId('m4-row-Sonnencreme')).toHaveCount(0)
  })

  // E2E-M3-21 (FR-1.4/FR-2.5): a per-person position on a trip with nobody on
  // it fans out to nothing. Step 2 accepts an empty roster — it says so, and
  // it is the state a fresh device starts the wizard in — so the preview is
  // the last place the difference is visible — without it the count simply
  // comes out lower than the group contains.
  test('E2E-M3-21: the preview names a per-person position an empty roster cannot place', async ({
    page,
  }) => {
    await page.goto(PATH.templates)
    await createTemplate(page, 'group', 'Camping')
    await addPosition(page, 'Zelt')
    await addPosition(page, 'Schlafsack')
    await visible(page).locator('ion-item h2').filter({ hasText: 'Schlafsack' }).first().click()
    await expect(page.getByTestId('m8-position-sheet')).toBeVisible()
    await page.getByTestId('m8-details').click()
    await page.getByTestId('m8-assign-person').click()
    await expect(page.getByTestId('m8-assign-person')).toHaveClass(/sel/)
    await page.getByTestId('m8-position-close').click()
    await expect(page.getByTestId('m8-position-sheet')).toHaveCount(0)
    await backToList(page)

    // Straight through step 2 without naming anybody, which is where a fresh
    // device leaves it (FR-2.5a configures defaults; none are configured).
    await wizardToStepThree(page, 'Zeltprobe')
    await visible(page).getByTestId('wizard-section-groups').locator('ion-checkbox').first().click()

    // The trip-global position is placed, the per-person one is named rather
    // than dropped — and not as an exclusion: no condition decided against it.
    await expect(visible(page).getByTestId('wizard-item-count')).toContainText('1 item')
    const waiting = visible(page).getByTestId('wizard-unassignable')
    await expect(waiting).toContainText('Schlafsack')
    await expect(waiting).toContainText('nobody is on the trip')

    // The falsifier, and the remedy the sentence names: one traveler back in
    // step 2 places the position and takes the block away. Without it the two
    // assertions above would also pass against a block that is always shown.
    await page.getByTestId('header-back').click()
    await expect(page.getByTestId('wizard-step-2')).toBeVisible()
    await page.getByTestId('wizard-add-traveler').click()
    await page.getByTestId('wizard-traveler-name').last().locator('input').fill('Andy')
    await page.getByTestId('wizard-next').click()
    await expect(page.getByTestId('wizard-step-3')).toBeVisible()

    await expect(visible(page).getByTestId('wizard-unassignable')).toHaveCount(0)
    await expect(visible(page).getByTestId('wizard-item-count')).toContainText('2 items')
  })

  test('E2E-M3-13: a position task is previewed and lands as a preparation on the generated row', async ({
    page,
  }) => {
    await seedOneGroup(page)
    await addTaskToPosition(page, 'Makro', 'Kamera', 'Akkus laden')
    await wizardToStepThree(page, 'Fototour 2026')

    // Nothing picked yet: the preview has no task to report.
    await expect(visible(page).getByTestId('wizard-task-count')).toHaveCount(0)

    await visible(page)
      .getByTestId('wizard-section-templates')
      .locator('ion-checkbox')
      .first()
      .click()
    await expect(visible(page).getByTestId('wizard-task-count')).toContainText('1 preparation task')

    await page.getByTestId('wizard-next').click()
    await expect(page.getByTestId('wizard-step-4')).toBeVisible()
    await page.getByTestId('wizard-create').click()
    await expectTripOpen(page, 'Fototour 2026')

    // FR-27.7 on the trip: an ordinary FR-7.3 preparation, on the row it came from,
    // counted in the header figure and listed in the trip's one task section
    // (FR-7.6), where the chip names the row it prepares.
    await expect(visible(page).getByTestId('m4-trip-tasks-progress')).toHaveText(
      'While packing 0/1',
    )
    const tasks = await openTripTasks(page)
    await expect(tasks.getByTestId('trip-task-Akkus laden')).toBeVisible()
    await expect(tasks.getByTestId('task-item-Kamera')).toBeVisible()

    // Only the position that carries the task gets one — the other row of the
    // composition stays clean.
    await expect(tasks.locator('ion-item')).toHaveCount(1)
  })

  /**
   * E2E-M3-26 (FR-13.4, ADR-106), the local leg: a trip generated into a
   * series carries the series' tasks on their own line, deduplicated against
   * the Vorlage's FR-7.4 tasks the same way those dedupe among themselves.
   *
   * The duplicate is the case: a chip saying two, or two „Book the hotel"
   * lines on M25, is what a concatenation without the dedup shows. The clock
   * is set so the vignette's day — a week before the start — lies ahead.
   */
  test("E2E-M3-26: a series' tasks are counted beside the trip tasks and land once each", async ({
    page,
  }) => {
    await setClock(page, '2026-10-05T09:00:00+02:00')
    await seedOneGroup(page)
    await addTripTask(page, 'template', 'Fototage', 'Book the hotel')
    await createTripViaWizard(page, { name: 'Samedan 2026', series: 'Samedan Sommer' })
    await openSeries(page, 'Samedan Sommer')
    await addSeriesTask(page, 'Book the hotel')
    await addSeriesTask(page, 'Renew the vignette', 7)

    await createTripViaWizard(page, {
      name: 'Samedan 2027',
      series: 'Samedan Sommer',
      startDate: '2026-11-02',
      endDate: '2026-11-08',
      onCompose: async (p) => {
        // Before the template is ticked both series tasks are new to the trip.
        await expect(visible(p).getByTestId('wizard-series-task-count')).toContainText(
          '2 tasks from the series “Samedan Sommer” carried over',
        )
        await visible(p)
          .getByTestId('wizard-section-templates')
          .locator('ion-checkbox')
          .first()
          .click()
        await expect(visible(p).getByTestId('wizard-trip-task-count')).toContainText(
          '1 task for the trip carried over',
        )
        await expect(visible(p).getByTestId('wizard-series-task-count')).toContainText(
          '1 task from the series “Samedan Sommer” carried over',
        )
      },
    })

    const before = await openTasks(page, 'before')
    await expect(before.getByTestId('trip-task-open-Book the hotel')).toHaveCount(1)
    await expect(before.getByTestId('trip-task-open-Renew the vignette')).toHaveCount(1)
    // The lead became a day on this trip: a week before 2 November.
    await expect(before.getByTestId('trip-task-due-Renew the vignette')).toHaveText('Mon, 26.10')
  })

  /**
   * E2E-M3-23 (FR-7.4): a Vorlage's trip tasks and its group's reach the trip
   * as its own tasks, the same chore once.
   *
   * The duplicate is the case: a count of three is what a concatenation
   * without the dedup shows. The position task beside them is the positive
   * signal for the other absence — M4's header counts exactly the one
   * preparation it owes, so the two trip tasks did not become preparation.
   */
  test('E2E-M3-23: trip tasks are previewed on their own line and land on M1, deduplicated', async ({
    page,
  }) => {
    await seedOneGroup(page)
    await addTaskToPosition(page, 'Makro', 'Kamera', 'Akkus laden')
    await addTripTask(page, 'template', 'Fototage', 'Water the plants')
    await addTripTask(page, 'group', 'Makro', 'Water the plants')
    await addTripTask(page, 'group', 'Makro', 'Empty the fridge')

    await wizardToStepThree(page, 'Fototour 2026')
    await expect(visible(page).getByTestId('wizard-trip-task-count')).toHaveCount(0)
    await visible(page)
      .getByTestId('wizard-section-templates')
      .locator('ion-checkbox')
      .first()
      .click()
    await expect(visible(page).getByTestId('wizard-trip-task-count')).toContainText(
      '2 tasks for the trip carried over',
    )
    await expect(visible(page).getByTestId('wizard-task-count')).toContainText('1 preparation task')

    await page.getByTestId('wizard-next').click()
    await expect(page.getByTestId('wizard-step-4')).toBeVisible()
    await page.getByTestId('wizard-create').click()
    await expectTripOpen(page, 'Fototour 2026')
    // Three tasks on the trip: the two deduplicated trip tasks and the
    // position's preparation. **M4 counts one of them** (FR-7.7): its figure
    // stands for the window under it — the preparations still due before the
    // trip — and the two chores of the trip itself are M25's. The three are
    // read off M1 below, which lists all of them; the pair is the case.
    await expect(visible(page).getByTestId('m4-trip-tasks-progress')).toHaveText(
      'While packing 0/1',
    )
    await tripAction(page, 'start')

    await page.goto(PATH.dashboard)
    const group = visible(page).getByTestId('trip-tasks-Fototour 2026')
    // Three lines rather than four is the dedup: the Vorlage and its group
    // both said „Water the plants".
    await expect(group.locator('[data-testid^="dashboard-trip-task-"]')).toHaveCount(3)
    await expect(group.getByTestId('dashboard-trip-task-Water the plants')).toHaveCount(1)
    await expect(group.getByTestId('dashboard-trip-task-Empty the fridge')).toBeVisible()
    // The preparation is on the same card, named by its row (FR-7.6).
    await expect(group.getByTestId('dashboard-trip-task-Akkus laden')).toBeVisible()
    await expect(group.getByTestId('task-item-Kamera')).toBeVisible()
    await expect(group.getByTestId('trip-tasks-status-Fototour 2026')).toHaveText('0 of 3 done')
  })
})
