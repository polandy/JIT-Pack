import type { Page } from '@playwright/test'

import { test, expect, fillIonic, visiblePage as visible } from './fixtures'
import {
  addPosition,
  backToTemplateList,
  createTemplate,
  createTripViaWizard,
  openQuickAdd,
  openTripView,
} from './fixtures'
import {
  addInExcursionComposer,
  addToExcursion,
  chooseInLineMenu,
  createExcursion,
  excursionLine,
  excursionMenu,
  openExcursions,
  openLineMenu,
  revealPackedLines,
  tickExcursionLine,
  undoFromSnackbar,
} from './helpers/m27'
import { holdOpensOneMenu, packRow, startTrip, tripWithRows } from './helpers/m4'
import { expectRowsInCards, unfoldsInPlace } from './helpers/cards'
import { browserDay, setClock, writesLanded } from './helpers/page'
import { PATH } from './routes'

/**
 * M27 — a trip's excursions (FR-31, ADR-077), on one device in Local Mode.
 *
 * An excursion is a small list of its own inside the trip: started from a
 * Gruppe, its lines borrow from the suitcase while it is open and are marked
 * *nicht im Gepäck* once it is not, each line keeps its own tick, a thing per
 * person follows who goes, and the list folds back into a Gruppe. The morning
 * reminder is the server's and is held by Go tables (`TestPlanExcursionDue_*`).
 */

const GROUP = 'Hüttentour'

/** The group an excursion starts from: two things, typed into M8 (trip_global). */
async function seedGroup(page: Page) {
  await page.goto(PATH.templates)
  await createTemplate(page, 'group', GROUP)
  await addPosition(page, 'Stirnlampe')
  await addPosition(page, 'Hüttenschlafsack')
  await backToTemplateList(page)
}

test.describe('M27 — a trip’s excursions (FR-31) @local @m27', () => {
  test.beforeEach(async ({ seedMode }) => {
    await seedMode({ mode: 'local' })
  })

  /**
   * E2E-M27-01: M27 is reached by its pill and opens empty; the FAB's sheet
   * creates an excursion from a Gruppe, and its list opens with the group's
   * lines. The suitcase row it already had is borrowed, the one it lacked is
   * added to the packing list — which says, on the row, which excursion
   * borrows it — and the act offers its one undo.
   */
  test('E2E-M27-01: an excursion from a group borrows what the suitcase has and adds what it lacks', async ({
    page,
  }) => {
    await seedGroup(page)
    await tripWithRows(page, ['Stirnlampe'], 'Sardinien')

    const m27 = await openExcursions(page)
    await expect(page.getByTestId('trip-view-excursions')).toHaveAttribute('aria-current', 'page')
    await expect(m27.getByTestId('m27-empty')).toBeVisible()

    await createExcursion(page, { name: 'Hüttentour Supramonte', group: GROUP })
    await expect(
      page.locator('ion-toast').filter({ hasText: '1 thing onto the packing list' }),
    ).toHaveCount(1)

    await expect(excursionLine(page, 'Stirnlampe')).toBeVisible()
    await expect(visible(page).getByTestId('excursion-source-Stirnlampe')).toHaveText(
      'from the luggage',
    )
    await expect(visible(page).getByTestId('excursion-source-Hüttenschlafsack')).toHaveText(
      'from the luggage',
    )
    await expect(visible(page).getByTestId('m27-figure')).toHaveText('0/2 packed')

    await openTripView(page, 'packing')
    await expect(visible(page).getByTestId('m4-row-Hüttenschlafsack')).toBeVisible()
    await expect(visible(page).getByTestId('m4-borrowed-Hüttenschlafsack')).toHaveText(
      'Hüttentour Supramonte',
    )

    await openExcursions(page)
    await expect(visible(page).getByTestId('m27-excursion-Hüttentour Supramonte')).toBeVisible()
    await expect(visible(page).getByTestId('m27-count-Hüttentour Supramonte')).toHaveText('0/2')
  })

  /**
   * E2E-M27-24: the three places the list has — *Kommende*, *Ohne Datum* and
   * the fold of past ones — each hold their rows in a card on the 16 px gutter
   * (ADR-116), at every width; opening the fold moves no row above it.
   */
  test('E2E-M27-24: every excursion stands in a card on the 16 px gutter, and nothing reaches past the page', async ({
    page,
  }) => {
    await tripWithRows(page, ['Stirnlampe'], 'Sardinien')
    const [past, soon] = [await browserDay(page, -3), await browserDay(page, 1)]
    for (const seed of [
      { name: 'Bootsausflug mit Übernachtung in der Gletscherhütte Sardinien' },
      { name: 'Stadtbummel', days: { start: past, end: past } },
      { name: 'Hüttentour', days: { start: soon, end: soon } },
    ]) {
      await openExcursions(page)
      await createExcursion(page, seed)
      // An excursion's own list is in this view already, so its pill leads nowhere from there.
      await openTripView(page, 'packing')
    }

    const m27 = await openExcursions(page)
    await unfoldsInPlace(
      m27.getByTestId('m27-past-toggle'),
      m27.getByTestId('m27-excursion-Hüttentour'),
      m27.getByTestId('m27-excursion-Stadtbummel'),
    )
    await expectRowsInCards(page, m27.getByTestId('m27-page'), 3)
  })

  /**
   * E2E-M27-02: a line's tick is its own. Ticking the excursion's head torch
   * packs nothing on the packing list, and packing the sleeping bag there
   * ticks nothing on the excursion (ADR-077).
   */
  test('E2E-M27-02: the excursion and the suitcase tick apart', async ({ page }) => {
    await seedGroup(page)
    await tripWithRows(page, ['Stirnlampe'], 'Sardinien')
    await openExcursions(page)
    await createExcursion(page, { name: 'Tageswanderung', group: GROUP })

    await tickExcursionLine(page, 'Stirnlampe')

    await openTripView(page, 'packing')
    await expect(visible(page).getByTestId('m4-row-Stirnlampe')).toBeVisible()
    await packRow(page, 'Hüttenschlafsack')

    await openExcursions(page)
    await visible(page).getByTestId('m27-excursion-Tageswanderung').click()
    // The suitcase's pack left the excursion's sleeping bag open …
    await expect(excursionLine(page, 'Hüttenschlafsack')).toBeVisible()
    await expect(excursionLine(page, 'Stirnlampe')).toHaveCount(0)
    // … and the excursion's own pack is there once the packed lines are shown.
    await revealPackedLines(page)
    await expect(
      excursionLine(page, 'Stirnlampe').getByTestId('row-check').locator('ion-checkbox'),
    ).toHaveJSProperty('checked', true)
  })

  /**
   * E2E-M27-03: on a trip under way the suitcase takes nothing new. The
   * excursion marks what is not in the luggage instead of writing to the
   * packing list; *Vor Ort besorgen* puts it on M6's Vor-Ort list under the
   * excursion's name, and buying it there reads back on the excursion.
   */
  test('E2E-M27-03: once under way, what the luggage lacks is marked and bought on the spot @shopping', async ({
    page,
  }) => {
    await seedGroup(page)
    await tripWithRows(page, ['Stirnlampe'], 'Sardinien')
    await startTrip(page)
    await openExcursions(page)
    await createExcursion(page, { name: 'Hüttentour Supramonte', group: GROUP })

    await expect(visible(page).getByTestId('excursion-missing-Hüttenschlafsack')).toBeVisible()
    await openTripView(page, 'packing')
    await expect(visible(page).getByTestId('m4-row-Stirnlampe')).toBeVisible()
    await expect(visible(page).getByTestId('m4-row-Hüttenschlafsack')).toHaveCount(0)

    await openExcursions(page)
    await visible(page).getByTestId('m27-excursion-Hüttentour Supramonte').click()
    await visible(page).getByTestId('excursion-buy-on-site-Hüttenschlafsack').click()
    // Now a purchase on the spot: the warning gives way to the row's own glyph.
    await expect(visible(page).getByTestId('excursion-missing-Hüttenschlafsack')).toHaveCount(0)
    await writesLanded(page)

    await openTripView(page, 'shopping')
    const heading = visible(page).getByTestId('m6-group-source-Hüttentour Supramonte')
    await expect(heading).toBeVisible()
    await heading
      .getByTestId('m6-row')
      .filter({ hasText: 'Hüttenschlafsack' })
      .locator('ion-checkbox')
      .click()
    await expect(heading).toHaveCount(0)
    await writesLanded(page)

    await openExcursions(page)
    await visible(page).getByTestId('m27-excursion-Hüttentour Supramonte').click()
    await expect(visible(page).getByTestId('excursion-source-Hüttenschlafsack')).toHaveText(
      'bought on the spot',
    )
  })

  /**
   * E2E-M27-04: the excursion's ＋ is M4's quick-add, and its *für wen* strip
   * is over the people going. *Alle* writes one line per participant, shown as
   * M4's cluster that names the thing once and opens onto a child per person,
   * each ticked alone.
   */
  test('E2E-M27-04: für alle writes a line per participant, read as one cluster', async ({
    page,
  }) => {
    await createTripViaWizard(page, { name: 'Sardinien', travelers: ['Andy', 'Sia'] })
    await openExcursions(page)
    await createExcursion(page, { name: 'Hüttentour' })

    await openQuickAdd(page, 'm27-add-fab')
    await visible(page).getByTestId('for-whom-all-quick-add').click()
    await expect(visible(page).getByTestId('quick-add-for-whom-summary')).toHaveText(
      'Will be added for 2 people, 1 each.',
    )
    await addInExcursionComposer(page, 'Schlafsack')
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('quick-add-input')).toBeHidden()

    const cluster = visible(page).getByTestId('m27-cluster-Schlafsack')
    await cluster.click()
    await expect(visible(page).locator('[data-testid^="m27-child-Schlafsack-"]')).toHaveCount(2)
    await tickExcursionLine(page, 'Schlafsack-Sia')
    await expect(
      excursionLine(page, 'Schlafsack-Andy').getByTestId('row-check').locator('ion-checkbox'),
    ).toHaveJSProperty('checked', false)
    await expect(cluster).toContainText('1/2')
  })

  /**
   * E2E-M27-05: who goes changes after the list was written. A joiner gets
   * a line of every *für alle* set, and the one toast undoes it.
   */
  test('E2E-M27-05: a joiner gets a line of a für-alle set, and the change undoes as one', async ({
    page,
  }) => {
    await createTripViaWizard(page, { name: 'Sardinien', travelers: ['Andy', 'Sia', 'Lio'] })
    await openExcursions(page)
    await createExcursion(page, { name: 'Hüttentour', who: ['Andy', 'Sia'] })
    await addToExcursion(page, 'Schlafsack', 'all')
    await visible(page).getByTestId('m27-cluster-Schlafsack').click()
    const children = visible(page).locator('[data-testid^="m27-child-Schlafsack-"]')
    await expect(children).toHaveCount(2)

    await excursionMenu(page, 'm27-edit')
    const sheet = page.getByTestId('m27-sheet')
    await sheet.getByTestId('who-m27-Lio').click()
    await sheet.getByTestId('m27-save').click()
    await expect(children).toHaveCount(3)
    await expect(visible(page).getByTestId('m27-child-Schlafsack-Lio')).toBeVisible()

    const toast = page.locator('ion-toast').filter({ hasText: 'Who goes changed' })
    await expect(toast).toHaveCount(1)
    await toast.locator('button').filter({ hasText: 'Undo' }).click()
    await expect(children).toHaveCount(2)
  })

  /**
   * E2E-M27-22: somebody leaves after packing. Their ticked line stays, and
   * its child row in the cluster says *nicht mehr dabei · Herausnehmen*; the
   * one who still goes has a ticked line too, so only who goes tells the two
   * apart. *Herausnehmen* takes the line off the excursion.
   */
  test('E2E-M27-22: a leaver’s packed line says it is left behind, and is taken out from its child row', async ({
    page,
  }) => {
    await createTripViaWizard(page, { name: 'Sardinien', travelers: ['Andy', 'Sia', 'Lio'] })
    await openExcursions(page)
    await createExcursion(page, { name: 'Hüttentour', who: ['Andy', 'Sia'] })
    await addToExcursion(page, 'Schlafsack', 'all')
    await visible(page).getByTestId('m27-cluster-Schlafsack').click()
    await tickExcursionLine(page, 'Schlafsack-Andy')
    await tickExcursionLine(page, 'Schlafsack-Sia')
    await revealPackedLines(page)
    const children = visible(page).locator('[data-testid^="m27-child-Schlafsack-"]')
    await expect(children).toHaveCount(2)
    // Before Sia leaves, neither packed child row has the fact.
    await expect(visible(page).locator('[data-testid^="excursion-left-behind-"]')).toHaveCount(0)

    await excursionMenu(page, 'm27-edit')
    const sheet = page.getByTestId('m27-sheet')
    await sheet.getByTestId('who-m27-Sia').click()
    await expect(sheet.getByTestId('who-m27-Sia')).toHaveAttribute('aria-pressed', 'false')
    await sheet.getByTestId('m27-save').click()
    await expect(page.locator('ion-toast').filter({ hasText: 'Who goes changed' })).toHaveCount(1)

    const sia = excursionLine(page, 'Schlafsack-Sia')
    await expect(sia.getByTestId('excursion-left-behind-Schlafsack-Sia')).toHaveText(
      /no longer coming/,
    )
    await expect(excursionLine(page, 'Schlafsack-Andy')).toBeVisible()
    await expect(visible(page).getByTestId('excursion-left-behind-Schlafsack-Andy')).toHaveCount(0)
    await expect(visible(page).getByTestId('excursion-take-out-Schlafsack-Andy')).toHaveCount(0)

    await sia.getByTestId('excursion-take-out-Schlafsack-Sia').click()
    await expect(excursionLine(page, 'Schlafsack-Sia')).toHaveCount(0)
    await expect(visible(page).getByTestId('excursion-left-behind-Schlafsack-Sia')).toHaveCount(0)
    // A cluster of one is a plain row again, named with its person.
    await expect(visible(page).getByRole('heading', { name: 'Schlafsack · Andy' })).toBeVisible()
  })

  /**
   * E2E-M27-14: an excursion's days are one range inside the trip's
   * (FR-31.1, G-17). The sheet offers no day before the trip starts or after
   * it ends, and the range picked is the one the card states.
   */
  test('E2E-M27-14: an excursion’s days are picked as one range, inside the trip’s', async ({
    page,
  }) => {
    // Before the trip, so the excursion lands among the upcoming rows, which
    // carry its dates: once its last day is past it folds behind the past
    // toggle (FR-31.10), and on the real clock that happened on 14 October.
    await setClock(page, '2026-10-01T09:00:00+02:00')
    await createTripViaWizard(page, {
      name: 'Engadin',
      startDate: '2026-10-09',
      endDate: '2026-10-18',
      travelers: ['Andy'],
    })
    await openExcursions(page)
    await visible(page).getByTestId('m27-fab').click()
    const sheet = page.getByTestId('m27-sheet')
    await expect(sheet.getByTestId('m27-sheet-title')).toBeVisible()

    await sheet.getByTestId('m27-dates').click()
    const picker = page.getByTestId('m27-dates-picker')
    await expect(picker).toBeVisible()
    // Both halves: the trip's own first and last day are offered, the days
    // around them are not — "every day disabled" would pass the second pair.
    await expect(picker.locator('[data-day="2026-10-09"]')).toBeEnabled()
    await expect(picker.locator('[data-day="2026-10-18"]')).toBeEnabled()
    await expect(picker.locator('[data-day="2026-10-08"]')).toBeDisabled()
    await expect(picker.locator('[data-day="2026-10-19"]')).toBeDisabled()
    await picker.locator('[data-day="2026-10-12"]').click()
    await picker.locator('[data-day="2026-10-13"]').click()
    await expect(picker.getByTestId('m27-dates-hint')).toHaveText('2 days')
    await picker.getByTestId('m27-dates-apply').click()
    await expect(picker).toBeHidden()

    await fillIonic(sheet.getByTestId('m27-name'), 'Hüttentour')
    await sheet.getByTestId('m27-save').click()
    await expect(visible(page).getByTestId('m27-excursion-page')).toBeVisible()
    await writesLanded(page)
    await page.goBack()
    await expect(visible(page).getByTestId('m27-page')).toBeVisible()
    const when = visible(page).getByTestId('m27-when-Hüttentour')
    // The device is in Zurich: day before month, in English too (NFR-4.12).
    await expect(when).toContainText('12.10')
    await expect(when).toContainText('13.10')
  })

  /**
   * E2E-M27-06: the list folds back into a Gruppe others can start from, and
   * deleting the excursion returns to M27 and leaves the packing list alone —
   * the sun hat the excursion put into the suitcase stays there.
   */
  test('E2E-M27-06: an excursion is saved as a group, and deleting it spares the packing list', async ({
    page,
  }) => {
    await tripWithRows(page, ['Stirnlampe'], 'Sardinien')
    await openExcursions(page)
    await createExcursion(page, { name: 'Bootsausflug' })
    await addToExcursion(page, 'Sonnenhut')
    await expect(excursionLine(page, 'Sonnenhut')).toBeVisible()

    await excursionMenu(page, 'm27-save-as-group')
    const prompt = page.locator('ion-alert')
    await prompt.locator('input[aria-label="name"]').fill('Boot')
    await prompt.locator('button').filter({ hasText: 'Save' }).click()
    await expect(page.locator('ion-toast').filter({ hasText: 'Group “Boot” saved' })).toHaveCount(1)

    await excursionMenu(page, 'm27-delete')
    await page
      .getByTestId('m27-delete-confirm')
      .locator('button')
      .filter({ hasText: 'Delete' })
      .click()
    await expect(visible(page).getByTestId('m27-empty')).toBeVisible()
    await openTripView(page, 'packing')
    await expect(visible(page).getByTestId('m4-row-Stirnlampe')).toBeVisible()
    await expect(visible(page).getByTestId('m4-row-Sonnenhut')).toBeVisible()

    await writesLanded(page)
    await page.goto(PATH.templates)
    await visible(page).getByTestId('m7-scope-group').click()
    await expect(
      visible(page).locator('ion-item').filter({ hasText: 'Boot' }).first(),
    ).toBeVisible()
  })

  /**
   * E2E-M27-23: a name typed the moment the prompt arrives is the name that is
   * saved. The field is focused as the prompt's enter animation ends, which is
   * when the alert focuses itself; the event fixes that order, so the case does
   * not depend on how fast the machine animates.
   */
  test('E2E-M27-23: a name typed while the prompt arrives is the name the group gets', async ({
    page,
  }) => {
    await tripWithRows(page, ['Stirnlampe'], 'Sardinien')
    await openExcursions(page)
    await createExcursion(page, { name: 'Bootsausflug' })
    await addToExcursion(page, 'Sonnenhut')

    const fieldTapped = page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          document.addEventListener(
            'ionAlertDidPresent',
            (event) => {
              const field = (event.target as HTMLElement).querySelector('input')!
              field.focus()
              field.select()
              resolve()
            },
            { once: true, capture: true },
          )
        }),
    )
    await excursionMenu(page, 'm27-save-as-group')
    await fieldTapped
    await page.keyboard.type('Boot')
    const prompt = page.getByTestId('m27-save-group')
    await expect(prompt.locator('input')).toHaveValue('Boot')
    await expect(prompt.locator('input')).toBeFocused()
    await prompt.locator('button').filter({ hasText: 'Save' }).click()
    await expect(prompt).toHaveCount(0)

    await writesLanded(page)
    await page.goto(PATH.templates)
    await visible(page).getByTestId('m7-scope-group').click()
    await expect(
      visible(page)
        .locator('ion-item')
        .filter({ hasText: /Boot(?!sausflug)/ }),
    ).toHaveCount(1)
  })

  /**
   * E2E-M27-07: something bought on the spot joins the trip. The rain cape the
   * hut tour could not borrow is bought through M6, then taken *Auf die
   * Packliste*: it is a packed row of the trip — shown when the packed rows
   * are revealed — and an item of the inventory.
   */
  test('E2E-M27-07: a thing bought on the spot joins the packing list and the inventory @shopping', async ({
    page,
  }) => {
    await tripWithRows(page, ['Stirnlampe'], 'Sardinien')
    await startTrip(page)
    await openExcursions(page)
    await createExcursion(page, { name: 'Hüttentour' })
    await addToExcursion(page, 'Regencape')
    await visible(page).getByTestId('excursion-buy-on-site-Regencape').click()
    await writesLanded(page)

    await openTripView(page, 'shopping')
    const heading = visible(page).getByTestId('m6-group-source-Hüttentour')
    await heading
      .getByTestId('m6-row')
      .filter({ hasText: 'Regencape' })
      .locator('ion-checkbox')
      .click()
    await expect(heading).toHaveCount(0)
    await writesLanded(page)

    await openExcursions(page)
    await visible(page).getByTestId('m27-excursion-Hüttentour').click()
    await visible(page).getByTestId('excursion-keep-Regencape').click()
    await expect(
      page.locator('ion-toast').filter({ hasText: 'is on the packing list and in the inventory' }),
    ).toHaveCount(1)
    await expect(visible(page).getByTestId('excursion-source-Regencape')).toHaveText(
      'bought on the spot · on the packing list',
    )
    await expect(visible(page).getByTestId('excursion-keep-Regencape')).toHaveCount(0)
    await writesLanded(page)

    await openTripView(page, 'packing')
    await visible(page).getByTestId('m4-done-bar').click()
    await expect(visible(page).getByTestId('m4-row-Regencape')).toBeVisible()

    await page.goto(PATH.items)
    await expect(visible(page).getByTestId('m9-row').filter({ hasText: 'Regencape' })).toHaveCount(
      1,
    )
  })

  /**
   * E2E-M27-08: a tap on a line opens M5's sheet for it — the amount, the
   * large packing control with its state, *Nicht einpacken*, and the *für wen*
   * strip over the people going, which turns the shared thing into one line
   * per person without closing the sheet. A hold opens the line's menu.
   */
  test('E2E-M27-08: a line opens M5’s sheet, packs there, and changes for whom', async ({
    page,
  }) => {
    await createTripViaWizard(page, { name: 'Sardinien', travelers: ['Andy', 'Sia'] })
    await openExcursions(page)
    await createExcursion(page, { name: 'Hüttentour' })
    await addToExcursion(page, 'Schlafsack')

    await excursionLine(page, 'Schlafsack').click()
    const sheet = page.getByTestId('m27-line-sheet')
    await expect(sheet.getByTestId('m27-line-name')).toHaveText('Schlafsack')
    await expect(sheet.getByTestId('m27-line-quantity')).toBeVisible()
    await sheet.getByTestId('m27-line-pack').locator('ion-checkbox').click()
    await expect(sheet.getByTestId('m27-line-pack')).toContainText('packed')

    await sheet.getByTestId('for-whom-all-m27-line').click()
    await expect(sheet.getByTestId('m27-line-name')).toHaveText('Schlafsack')
    await sheet.getByTestId('m27-line-close').click()
    await expect(page.getByTestId('m27-line-sheet')).toHaveCount(0)

    // The packed shared line stays in the rucksack (and off the open list, as a
    // packed row is on M4); each person has a line now.
    await visible(page).getByTestId('m27-cluster-Schlafsack').click()
    await expect(visible(page).locator('[data-testid^="m27-child-Schlafsack-"]')).toHaveCount(2)

    await excursionLine(page, 'Schlafsack-Andy').dispatchEvent('contextmenu')
    await expect(page.getByTestId('excursion-line-menu')).toBeVisible()
    await page
      .getByTestId('excursion-line-menu')
      .getByRole('button', { name: /cancel/i })
      .click()
    await expect(page.getByTestId('excursion-line-menu')).toHaveCount(0)
    // A touch hold fires the menu twice (the timer, then `contextmenu`): one sheet.
    await holdOpensOneMenu(page, excursionLine(page, 'Schlafsack-Andy'))
  })
  /**
   * E2E-M27-09: a name the inventory lacks is a line of the excursion alone
   * by default — no suitcase row, no inventory item. *Ins Inventar* makes it
   * one of both, undoably; and *Als Gruppe speichern* asks whether such lines
   * come along, leaving them out of the Gruppe and the inventory when told to.
   */
  test('E2E-M27-09: a line for this excursion alone stays out of the inventory until taken there', async ({
    page,
  }) => {
    await tripWithRows(page, ['Stirnlampe'], 'Sardinien')
    await openExcursions(page)
    await createExcursion(page, { name: 'Bootsausflug' })
    await addToExcursion(page, 'Schokoriegel', 'shared', 'local')
    await addToExcursion(page, 'Wasser', 'shared', 'local')
    await expect(visible(page).getByTestId('excursion-local-only-Schokoriegel')).toHaveText(
      'just for this excursion',
    )

    await openTripView(page, 'packing')
    await expect(visible(page).getByTestId('m4-row-Stirnlampe')).toBeVisible()
    await expect(visible(page).getByTestId('m4-row-Schokoriegel')).toHaveCount(0)

    await openExcursions(page)
    await visible(page).getByTestId('m27-excursion-Bootsausflug').click()
    await visible(page).getByTestId('excursion-adopt-Schokoriegel').click()
    await expect(
      page.locator('ion-toast').filter({ hasText: 'is in the inventory now' }),
    ).toHaveCount(1)
    await expect(visible(page).getByTestId('excursion-local-only-Schokoriegel')).toHaveCount(0)
    await expect(visible(page).getByTestId('excursion-source-Schokoriegel')).toHaveText(
      'from the luggage',
    )

    await excursionMenu(page, 'm27-save-as-group')
    const ask = page.getByTestId('m27-save-group-unlisted')
    await expect(ask).toContainText('Wasser')
    await expect(ask).not.toContainText('Schokoriegel')
    await ask.locator('button').filter({ hasText: 'Leave out' }).click()
    const prompt = page
      .locator('ion-alert')
      .filter({ has: page.locator('input[aria-label="name"]') })
    await prompt.locator('input[aria-label="name"]').fill('Boot')
    await prompt.locator('button').filter({ hasText: 'Save' }).click()
    await expect(page.locator('ion-toast').filter({ hasText: 'Group “Boot” saved' })).toHaveCount(1)
    await writesLanded(page)

    await openTripView(page, 'packing')
    await expect(visible(page).getByTestId('m4-row-Schokoriegel')).toBeVisible()
    await page.goto(PATH.items)
    const rows = visible(page).getByTestId('m9-row')
    await expect(rows.filter({ hasText: 'Schokoriegel' })).toHaveCount(1)
    await expect(rows.filter({ hasText: 'Wasser' })).toHaveCount(0)
  })
  /**
   * E2E-M27-10: a line's menu is M4's — its entries worded as M4's, the
   * suitcase's own ones (*Pack now*, late packer) absent — and each act is
   * announced in M4's snackbar with its one undo: the amount through M4's
   * popover, the skip and the removal.
   */
  test('E2E-M27-10: a line’s menu is M4’s, and every act in it is undone from the snackbar', async ({
    page,
  }) => {
    await tripWithRows(page, ['Stirnlampe'], 'Sardinien')
    await openExcursions(page)
    await createExcursion(page, { name: 'Bootsausflug' })
    await addToExcursion(page, 'Sonnenhut')

    const menu = await openLineMenu(page, 'Sonnenhut')
    for (const label of [/change the amount/i, /do not pack this/i, /buy there/i, /remove/i]) {
      await expect(menu.getByRole('button', { name: label })).toBeVisible()
    }
    await expect(menu.getByRole('button', { name: /^pack$/i })).toHaveCount(0)
    await expect(menu.getByRole('button', { name: /late packer/i })).toHaveCount(0)
    await chooseInLineMenu(page, /change the amount/i)

    const popover = page.getByTestId('m27-quantity-popover')
    await expect(popover.getByTestId('quantity-value')).toHaveText('1')
    await popover.getByTestId('quantity-more').click()
    await expect(popover.getByTestId('quantity-value')).toHaveText('2')
    await page.keyboard.press('Escape')
    await expect(popover.getByTestId('quantity-editor')).toHaveCount(0)
    await expect(excursionLine(page, 'Sonnenhut')).toContainText('0/2')
    await undoFromSnackbar(page, 'quantity 2')
    await expect(excursionLine(page, 'Sonnenhut')).not.toContainText('0/2')

    await openLineMenu(page, 'Sonnenhut')
    await chooseInLineMenu(page, /do not pack this/i)
    await expect(excursionLine(page, 'Sonnenhut')).toHaveCount(0)
    await undoFromSnackbar(page, 'stays at home')
    await expect(excursionLine(page, 'Sonnenhut')).toBeVisible()

    await openLineMenu(page, 'Sonnenhut')
    await chooseInLineMenu(page, /buy there/i)
    await undoFromSnackbar(page, 'is bought there')
    const back = await openLineMenu(page, 'Sonnenhut')
    await expect(back.getByRole('button', { name: /buy there/i })).toBeVisible()
    await chooseInLineMenu(page, /cancel/i)

    await openLineMenu(page, 'Sonnenhut')
    await chooseInLineMenu(page, /remove from the list/i)
    await expect(excursionLine(page, 'Sonnenhut')).toHaveCount(0)
    await undoFromSnackbar(page, 'removed from the list')
    await expect(excursionLine(page, 'Sonnenhut')).toBeVisible()
  })

  /**
   * E2E-M27-11: M4's bar on the excursion — the search narrows, and a search
   * with no match says so with M4's reset; the person strip filters by
   * several people at once, each a chip; fold-all folds the groups; a list
   * with nothing left says so as M4's does.
   */
  test('E2E-M27-11: search, the person filter, fold-all and M4’s empty states', async ({
    page,
  }) => {
    await createTripViaWizard(page, { name: 'Sardinien', travelers: ['Andy', 'Sia', 'Lio'] })
    await openExcursions(page)
    await createExcursion(page, { name: 'Hüttentour' })
    await addToExcursion(page, 'Schlafsack', 'all')
    await addToExcursion(page, 'Karte')
    const list = visible(page)

    await page.getByTestId('m27-search').click()
    await page.getByTestId('m27-search-input').fill('Kar')
    await expect(excursionLine(page, 'Karte')).toBeVisible()
    await expect(list.getByTestId('m27-cluster-Schlafsack')).toHaveCount(0)
    await page.getByTestId('m27-search-input').fill('Zelt')
    await expect(list.getByTestId('m27-empty-list')).toContainText('No matches')
    await list.getByTestId('m27-reset').click()
    await expect(excursionLine(page, 'Karte')).toBeVisible()

    await list.getByTestId('m4-traveler-progress-Andy').click()
    await list.getByTestId('m4-traveler-progress-Sia').click()
    await expect(list.locator('[data-testid^="m27-chip-person-"]')).toHaveCount(2)
    await list.getByTestId('m27-cluster-Schlafsack').click()
    await expect(list.locator('[data-testid^="m27-child-Schlafsack-"]')).toHaveCount(2)
    await list.getByTestId('m27-chip-reset').click()
    await expect(list.locator('[data-testid^="m27-child-Schlafsack-"]')).toHaveCount(3)

    await page.getByTestId('m27-fold-all').click()
    await expect(excursionLine(page, 'Karte')).toHaveCount(0)
    await expect(list.getByTestId('m27-group-none')).toContainText('open')
    await page.getByTestId('m27-fold-all').click()
    await expect(excursionLine(page, 'Karte')).toBeVisible()

    for (const who of ['Andy', 'Sia', 'Lio']) await tickExcursionLine(page, `Schlafsack-${who}`)
    await tickExcursionLine(page, 'Karte')
    await expect(list.getByTestId('m27-empty-list')).toContainText('All done')
  })

  /**
   * E2E-M27-12: the detail is on the route, as M5's is — a tap opens the
   * sheet with `?line=`, back closes it and stays on the list; on a desktop
   * width it is M5's side panel beside the list.
   */
  test('E2E-M27-12: a line’s detail is on the route, and a side panel on a desktop', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 400, height: 880 })
    await tripWithRows(page, ['Stirnlampe'], 'Sardinien')
    await openExcursions(page)
    await createExcursion(page, { name: 'Bootsausflug' })
    await addToExcursion(page, 'Sonnenhut')

    await excursionLine(page, 'Sonnenhut').getByRole('heading').click()
    await expect(page.getByTestId('m27-line-sheet')).toBeVisible()
    await expect(page).toHaveURL(/[?&]line=/)
    // Settled, not arrived: back during the sheet's enter animation would
    // race Ionic's transition queue (E2E-M5-13's reason).
    await expect(page.locator('ion-modal.show-modal')).toHaveCount(1)
    await page.waitForFunction(() =>
      document.getAnimations().every((a) => {
        if (a.playState !== 'running') return true
        const effect = a.effect
        const target = effect instanceof KeyframeEffect ? effect.target : null
        return target instanceof Element && target.closest('ion-spinner') !== null
      }),
    )
    // With the sheet open, back closes it rather than leaving the excursion.
    await page.goBack()
    await expect(page.getByTestId('m27-line-sheet')).toHaveCount(0)
    await expect(visible(page).getByTestId('m27-excursion-page')).toBeVisible()
    await expect(excursionLine(page, 'Sonnenhut')).toBeVisible()

    await page.setViewportSize({ width: 1100, height: 900 })
    await excursionLine(page, 'Sonnenhut').getByRole('heading').click()
    const panel = page.getByTestId('m27-line-panel')
    await expect(panel).toBeVisible()
    await expect(panel.getByTestId('m27-line-name')).toHaveText('Sonnenhut')
    await expect(page.getByTestId('m27-line-modal')).toHaveCount(0)
    await expect(visible(page).getByTestId('m27-header')).toBeVisible()
  })

  /**
   * E2E-M27-13: M4's browse verbs on a thing the excursion carries — *packen*
   * puts it into the rucksack, *nicht einpacken* leaves it at home, and the
   * row's undo takes each back.
   */
  test('E2E-M27-13: the inventory sheet packs and skips a carried thing, and takes each back', async ({
    page,
  }) => {
    await tripWithRows(page, ['Stirnlampe'], 'Sardinien')
    await openExcursions(page)
    await createExcursion(page, { name: 'Bootsausflug' })
    await addToExcursion(page, 'Stirnlampe')

    await openQuickAdd(page, 'm27-add-fab')
    await visible(page).getByTestId('quick-add-browse-open').click()
    const sheet = page.getByTestId('inventory-browse-sheet')
    const row = sheet.locator('[data-testid^="browse-row"]').filter({ hasText: 'Stirnlampe' })
    await row.getByTestId('browse-pack').click()
    await expect(row.getByTestId('browse-undo')).toBeVisible()
    await expect(excursionLine(page, 'Stirnlampe')).toHaveCount(0)
    await row.getByTestId('browse-undo').click()
    await expect(row.getByTestId('browse-pack')).toBeVisible()
    await expect(excursionLine(page, 'Stirnlampe')).toBeVisible()

    await row.getByTestId('browse-skip').click()
    await expect(excursionLine(page, 'Stirnlampe')).toHaveCount(0)
    await row.getByTestId('browse-undo').click()
    await expect(excursionLine(page, 'Stirnlampe')).toBeVisible()
  })

  /**
   * E2E-M27-21: M4's ✓ and ✕ on a thing the excursion does not carry yet add
   * its line with the decision made, as M4's sheet adds a row (FR-25.13f) —
   * neither lands on the open list, and the packed one is there, ticked, once
   * the packed lines are shown.
   */
  test('E2E-M27-21: the inventory sheet adds a free thing packed or skipped, not open', async ({
    page,
  }) => {
    await tripWithRows(page, ['Stirnlampe', 'Trinkflasche'], 'Sardinien')
    await openExcursions(page)
    await createExcursion(page, { name: 'Bootsausflug' })

    await openQuickAdd(page, 'm27-add-fab')
    await visible(page).getByTestId('quick-add-browse-open').click()
    const sheet = page.getByTestId('inventory-browse-sheet')
    const lamp = sheet.locator('[data-testid^="browse-row"]').filter({ hasText: 'Stirnlampe' })
    await lamp.getByTestId('browse-pack').click()
    await expect(lamp.getByTestId('browse-packed-now')).toBeVisible()
    const bottle = sheet.locator('[data-testid^="browse-row"]').filter({ hasText: 'Trinkflasche' })
    await bottle.getByTestId('browse-skip').click()
    await expect(bottle.getByTestId('browse-skipped-now')).toBeVisible()
    await expect(excursionLine(page, 'Stirnlampe')).toHaveCount(0)
    await expect(excursionLine(page, 'Trinkflasche')).toHaveCount(0)

    await sheet.getByTestId('browse-close').click()
    await expect(page.locator('ion-modal.show-modal')).toHaveCount(0)
    await revealPackedLines(page)
    await expect(
      excursionLine(page, 'Stirnlampe').getByTestId('row-check').locator('ion-checkbox'),
    ).toHaveJSProperty('checked', true)
  })
})
