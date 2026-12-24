import {
  addInComposer,
  test,
  expect,
  seed,
  createTripViaWizard,
  openQuickAdd,
  chooseTripRowAction,
  expectTripOpen,
  openTripRowMenu,
  tripAction,
  tripRowMenuActions,
  TRIP_ROW_ACTION,
  expectTripActionOffered,
  visiblePage,
  writesLanded,
} from './fixtures'
import { readFile } from 'node:fs/promises'
import { expectSheetBands, fillIonic, setDateField } from './helpers/ionic'
import { addOwnTask, openTasks } from './helpers/m4'
import { setClock } from './helpers/page'
import type { Page } from '@playwright/test'
import { PATH } from './routes'

/**
 * M2 — the trip list's row content (UI-Test-Spec §4, unit "M2 trip list").
 *
 * The suite runs in English, so the expected shapes are the `en` ones; the
 * German shapes are unit-owned in `lib/__tests__/format.spec.ts` — one
 * formatter serves every surface (UX-5).
 */

test.describe('M2 trip list @local @m2', () => {
  test.beforeEach(async ({ page }) => {
    await seed(page, { mode: 'local' })
  })

  // E2E-M2-12 (FR-2.1, UX-5): the temporal line is a locale-formatted
  // range, not interpolated ISO strings. Intl collapses the shared year,
  // so the assertion also fails if the formatter is bypassed for a hand
  // written `start – end`.
  test('E2E-M2-12: a dated trip renders its dates in the locale, not as ISO', async ({ page }) => {
    await createTripViaWizard(page, {
      name: 'Elba',
      startDate: '2026-08-22',
      endDate: '2026-09-05',
    })

    await page.goto(PATH.trips)
    // A fresh trip is *planning*. Under FR-2.8 the list opens there by
    // itself; the tap stays, so this case keeps testing the dates alone.
    await visiblePage(page).getByTestId('trips-filter-planned').click()
    const when = visiblePage(page).getByTestId('trip-row-Elba').getByTestId('trip-when')
    // Whitespace-tolerant: Intl is free to use thin spaces around the dash. The
    // device is in Zurich, so day before month in English too (NFR-4.12).
    await expect(when).toHaveText(/^22 Aug\s*–\s*5 Sept 2026$/)
  })
})

/**
 * E2E-M2-13 (FR-2.8): the opening segment is derived from what the list
 * holds. `local` because the walk needs a device whose whole trip world the
 * test built — in `single` the master partition is shared by the run.
 */
test.describe('M2 opening segment @local @m2', () => {
  test.beforeEach(async ({ page }) => {
    await seed(page, { mode: 'local' })
  })

  /**
   * The count under a segment's label. An assertion rather than a getter: in
   * Local Mode the list is hydrated from IndexedDB, so a plain read races the
   * hydration and answers for a screen that is not finished yet.
   */
  async function expectCount(
    page: import('@playwright/test').Page,
    segment: string,
    value: string,
  ) {
    await expect(
      visiblePage(page).getByTestId(`trips-filter-${segment}`).locator('.segment-count'),
    ).toHaveText(`(${value})`)
  }

  /** Planning → active → archived, the way the app does it (FR-9.3). */
  async function archiveTrip(page: import('@playwright/test').Page) {
    await tripAction(page, 'start')
    await expectTripActionOffered(page, 'archive')
    await tripAction(page, 'archive')
    await page.getByTestId('m4-pass-finish').click()
    await expect(visiblePage(page).getByTestId('m4-template-from-trip')).toBeVisible()
  }

  test('E2E-M2-13: an empty Active is left for the planned trip, and each segment states its count', async ({
    page,
  }) => {
    await createTripViaWizard(page, { name: 'Elba' })

    await page.goto(PATH.trips)

    // No tap on a segment anywhere in this case: the row being visible is
    // the assertion: the list leaves an empty *Active* for the planned trip.
    await expect(visiblePage(page).getByTestId('trip-row-Elba')).toBeVisible()
    await expectCount(page, 'active', '0')
    await expectCount(page, 'planned', '1')
    await expectCount(page, 'archived', '0')
  })

  test('E2E-M2-13b: with nothing active or planned, the list falls through to the archive', async ({
    page,
  }) => {
    await createTripViaWizard(page, { name: 'Kreta' })
    await archiveTrip(page)

    await page.goto(PATH.trips)

    await expect(visiblePage(page).getByTestId('trip-row-Kreta')).toBeVisible()
    await expectCount(page, 'archived', '1')
  })

  test('E2E-M2-13c: a segment the user chose is not taken away on the way back', async ({
    page,
  }) => {
    await createTripViaWizard(page, { name: 'Kreta' })
    await archiveTrip(page)
    await createTripViaWizard(page, { name: 'Elba' })

    // Opens on *Planned* — Active is empty — and the user goes to the archive.
    await page.goto(PATH.trips)
    await expect(visiblePage(page).getByTestId('trip-row-Elba')).toBeVisible()
    await visiblePage(page).getByTestId('trips-filter-archived').click()
    await expect(visiblePage(page).getByTestId('trip-row-Kreta')).toBeVisible()

    // Away and back: this is the re-entry the walk runs on, and *Archived*
    // holds a trip, so it is left alone. Through the trip and the ADR-011
    // chevron rather than the tab bar, which the desktop projects do not
    // render — the re-entry is the point, not which door it came through.
    await visiblePage(page).getByTestId('trip-row-Kreta').click()
    await expect(visiblePage(page).getByTestId('m4-header')).toBeVisible()
    await page.getByTestId('header-back').click()

    await expect(visiblePage(page).getByTestId('trip-row-Kreta')).toBeVisible()
    await expect(visiblePage(page).getByTestId('trip-row-Elba')).toHaveCount(0)
  })

  test('E2E-M2-13d: a caller naming the segment outranks the walk', async ({ page }) => {
    // M18's restore and M15's migration land where their own result is —
    // even when that is an empty segment (ADR-024).
    await createTripViaWizard(page, { name: 'Elba' })

    await page.goto(`${PATH.trips}?status=active`)

    // The count first: it is the settled signal, and an absence asserted
    // against a screen that is still loading passes for the wrong reason.
    await expectCount(page, 'planned', '1')
    await expect(visiblePage(page).getByTestId('trip-row-Elba')).toHaveCount(0)
  })
})

/**
 * M2's row actions (UI-Test-Spec §4, unit "M2 row actions").
 *
 * They are the hold / right-click row menu M4 and M7 use — the „long-press →
 * context menu" the spec names — and these cases open it through
 * `contextmenu` (E2E-M2-19).
 */
test.describe('M2 row actions @local @m2', () => {
  test.beforeEach(async ({ page }) => {
    await seed(page, { mode: 'local' })
  })

  const TRIP = 'Elba'
  const ITEM = 'Schnorchel'

  /** A planning trip with one packed row, so an export has progress to carry. */
  async function tripWithAPackedRow(page: Page) {
    await createTripViaWizard(page, { name: TRIP })
    await openQuickAdd(page)
    await addInComposer(page, ITEM)
    await expect(visiblePage(page).getByTestId(`m4-row-${ITEM}`)).toBeVisible()
    await visiblePage(page)
      .getByTestId(`m4-row-${ITEM}`)
      .getByTestId('row-check')
      .locator('ion-checkbox')
      .click()
    // The row leaves the working list once it is done (FR-25.2) — which is
    // this case's settled signal for the write having landed.
    await expect(visiblePage(page).getByTestId(`m4-row-${ITEM}`)).toHaveCount(0)
    await page.goto(PATH.trips)
    await expect(visiblePage(page).getByTestId(`trip-row-${TRIP}`)).toBeVisible()
  }

  // E2E-M2-06 (G-8/FR-17.3): without a session there is nobody to share
  // with, so the entry is absent rather than disabled. The positive half is
  // E2E-FLOW-01's, on the `server` project — this is the same list, read on
  // a device that has no second account.
  test('E2E-M2-06: a device with no second account is offered no Share', async ({ page }) => {
    await createTripViaWizard(page, { name: TRIP })
    await page.goto(PATH.trips)

    const offered = await tripRowMenuActions(page, TRIP)
    // Against a populated list: an empty menu would satisfy the absence.
    expect(offered).toContain('Export trip')
    expect(offered).not.toContain('Share')
  })

  // E2E-M2-07 (FR-18.3): the export asks progress-or-clean and the answer
  // reaches the file. Both branches, because one of them alone cannot tell
  // a working choice from a constant.
  test('E2E-M2-07: the export writes the trip, and the clean list leaves its progress out', async ({
    page,
  }) => {
    await tripWithAPackedRow(page)

    const withProgress = page.waitForEvent('download')
    await chooseTripRowAction(page, TRIP, 'export')
    await page.locator('ion-action-sheet').getByText('With pack progress').click()
    const carried = await withProgress
    expect(carried.suggestedFilename()).toBe('Elba.yaml')
    const full = await readFile((await carried.path())!, 'utf8')
    expect(full).toContain(`name: ${ITEM}`)
    expect(full).toContain('packed_count: 1')

    // The first choice's sheets are gone before the row is held again: one
    // still on screen would swallow the right-click.
    await expect(page.locator('ion-action-sheet')).toHaveCount(0)
    const clean = page.waitForEvent('download')
    await chooseTripRowAction(page, TRIP, 'export')
    await page.locator('ion-action-sheet').getByText('Clean list (unpacked)').click()
    const bare = await readFile((await (await clean).path())!, 'utf8')
    // The same trip, the same row — and no record of anyone having packed it.
    expect(bare).toContain(`name: ${ITEM}`)
    expect(bare).not.toContain('packed_count')
  })

  // E2E-M2-38 (FR-2.9): the file holds the trip's days and its dated tasks,
  // and only those; a trip with no dates has nothing to put in a calendar.
  test('E2E-M2-38: a dated trip saves its days and dated tasks as a calendar file', async ({
    page,
  }) => {
    // Before the trip: the composer files a new task by where today falls.
    await setClock(page, '2026-10-01T09:00:00+02:00')
    await createTripViaWizard(page, { name: 'Undated' })
    await createTripViaWizard(page, {
      name: TRIP,
      startDate: '2026-10-05',
      endDate: '2026-10-19',
    })
    await addOwnTask(page, 'Renew the passport')
    await addOwnTask(page, 'Buy a map')

    const before = await openTasks(page, 'before')
    await before.getByTestId('trip-task-open-Renew the passport').click()
    const sheet = page.getByTestId('task-sheet')
    await setDateField(page, 'task-sheet-due', '2026-10-02')
    await expect(sheet.getByTestId('task-sheet-due-current')).toBeVisible()
    await sheet.getByTestId('task-sheet-due-time').click()
    const field = sheet.getByTestId('task-sheet-due-time-field')
    await fillIonic(field, '14:00')
    await field.locator('input').press('Enter')
    await expect(sheet.getByTestId('task-sheet-due-time')).toHaveText('14:00')
    await sheet.getByTestId('task-sheet-close').click()
    await expect(sheet).toHaveCount(0)
    await writesLanded(page)

    await page.goto(PATH.trips)
    const written = page.waitForEvent('download')
    await chooseTripRowAction(page, TRIP, 'calendar')
    const download = await written
    expect(download.suggestedFilename()).toBe('Elba.ics')
    const ics = await readFile((await download.path())!, 'utf8')

    expect(ics).toContain(
      'DTSTART;VALUE=DATE:20261005\r\nDTEND;VALUE=DATE:20261020\r\nSUMMARY:Elba\r\n',
    )
    expect(ics).toContain('DTSTART:20261002T140000\r\nSUMMARY:Renew the passport\r\n')
    expect(ics).not.toContain('Buy a map')

    await expect(page.locator('ion-action-sheet')).toHaveCount(0)
    const offered = await tripRowMenuActions(page, 'Undated')
    expect(offered).toContain('Export trip')
    expect(offered).not.toContain('Add to calendar')
  })

  // E2E-M2-19 (FR-4.5/FR-9.1/FR-18.3): M2's row actions open the way M4's and
  // M7's do — a hold, or a right-click. The menu carries what the status
  // earns, choosing an entry acts, and the tap is still the way into the trip
  // once the sheet is gone: the release of a hold must not also navigate, and
  // the guard that stops it must not outlive the menu.
  test('E2E-M2-19: a right-click opens the row menu, its entry acts, and a tap still opens the trip', async ({
    page,
  }) => {
    await createTripViaWizard(page, { name: 'Kreta' })
    await createTripViaWizard(page, { name: 'Elba' })
    await page.goto(`${PATH.trips}?status=planned`)
    await expect(visiblePage(page).getByTestId('trip-row-Kreta')).toBeVisible()

    const sheet = await openTripRowMenu(page, 'Kreta')
    await expect(sheet.locator('.action-sheet-title')).toHaveText('Kreta')
    // Local Mode: no Share (G-8); planning: Start rather than Archive or Clone;
    // the trip's properties lead, being M2's alone.
    // G-14: the lifecycle step is an act, so delete stands alone after the
    // hairline, painted apart.
    await expectSheetBands(sheet, {
      acts: ['Trip properties', 'Export trip', 'Start trip'],
      destructive: ['Delete trip'],
    })
    await page.getByTestId(TRIP_ROW_ACTION.start).click()
    await expect(page.locator('ion-action-sheet')).toHaveCount(0)
    // FR-7.16: its packing is open, so the start asks on M4 first.
    await page.getByTestId('m4-close-sheet-start-only').click()
    await expect(page.getByTestId('m4-close-sheet')).toHaveCount(0)
    await expectTripOpen(page, 'Kreta')
    await writesLanded(page)

    // Started, so it leaves *Planned*.
    await page.goto(`${PATH.trips}?status=planned`)
    await expect(visiblePage(page).getByTestId('trip-row-Kreta')).toHaveCount(0)
    await expect(visiblePage(page).getByTestId('trips-filter-active')).toContainText('(1)')
    await expect(visiblePage(page).getByTestId('trip-row-Elba')).toBeVisible()

    // A menu closed without a choice leaves the row a door, not a dead end.
    const again = await openTripRowMenu(page, 'Elba')
    await again.getByRole('button', { name: 'Cancel' }).click()
    await expect(page.locator('ion-action-sheet')).toHaveCount(0)
    await visiblePage(page).getByTestId('trip-row-Elba').click()
    await expect(visiblePage(page).getByTestId('m4-header')).toBeVisible()
    await expectTripOpen(page, 'Elba')
  })

  /*
   * E2E-M2-34 (FR-2.7, FR-9.3): the steps that change the whole trip are M2's
   * alone — M4's ⋮ holds packing and nothing else — so both reach the screen
   * they lead to from here. The properties open the edit screen; *Finish trip*
   * opens the packing list in its closing pass, the one door into it, instead
   * of archiving past it.
   */
  test('E2E-M2-34: the trip’s properties and the finishing step are the row’s, and finishing opens the closing pass', async ({
    page,
  }) => {
    await createTripViaWizard(page, { name: TRIP })
    await page.goto(`${PATH.trips}?status=planned`)

    await chooseTripRowAction(page, TRIP, 'edit')
    await expect(visiblePage(page).getByTestId('trip-edit-name')).toBeVisible()

    await page.goto(`${PATH.trips}?status=planned`)
    await chooseTripRowAction(page, TRIP, 'start')
    await expect(page.locator('ion-action-sheet')).toHaveCount(0)
    await page.getByTestId('m4-close-sheet-start-only').click()
    await expect(page.getByTestId('m4-close-sheet')).toHaveCount(0)
    await expectTripOpen(page, TRIP)
    await writesLanded(page)

    await page.goto(`${PATH.trips}?status=active`)
    await visiblePage(page).getByTestId(`trip-hero-${TRIP}`).dispatchEvent('contextmenu')
    const menu = page.locator('ion-action-sheet').last()
    await expect(menu.getByTestId('m2-menu-edit')).toBeVisible()
    await menu.getByTestId('m2-menu-archive').click()

    // The pass, rendered — and not yet archived: *Fertig* is what archives.
    await expect(visiblePage(page).getByTestId('m4-pass-banner')).toBeVisible()
    await expect(page).not.toHaveURL(/closing=/)
    await page.goto(`${PATH.trips}?status=active`)
    await expect(visiblePage(page).getByTestId(`trip-hero-${TRIP}`)).toBeVisible()
  })
})

/**
 * M2's two row promises from UI-Spec M2 and E2E-M2-03/08: the *„Importiert"*
 * chip, reading the column M15 writes, and the participant avatars.
 */
test.describe('M2 — what the row says about a trip @local @m2', () => {
  test.beforeEach(async ({ page }) => {
    await seed(page, { mode: 'local' })
  })

  /**
   * E2E-M2-08 (FR-16.2): an imported trip says so, and one made in the app
   * does not.
   *
   * The imported trip is created through M15, which is the only writer of
   * `trips.imported` — a fixture setting the column directly would assert the
   * chip against a state the app cannot produce.
   */
  test('E2E-M2-08: an imported trip carries the chip and a hand-made one does not', async ({
    page,
  }) => {
    await createTripViaWizard(page, { name: 'Von Hand' })

    await page.goto(PATH.importSpreadsheet)
    await visiblePage(page)
      .getByTestId('import-paste')
      .locator('textarea')
      .fill(['Artikel,2016', 'Wanderschuhe,1'].join('\n'))
    await visiblePage(page).getByTestId('import-analyze').click()
    await visiblePage(page).getByTestId('import-next').click()
    await visiblePage(page).getByTestId('import-commit').click()

    // The commit lands on the archived segment, where the imported trip is.
    await expect(visiblePage(page).getByTestId('m2-imported-chip-2016')).toBeVisible()

    // …and the trip made in the app carries no chip. The positive signal
    // against it is the row itself, on the segment it lives on.
    await visiblePage(page).getByTestId('trips-filter-planned').click()
    await expect(visiblePage(page).getByTestId('trip-row-Von Hand')).toBeVisible()
    await expect(visiblePage(page).getByTestId('m2-imported-chip-Von Hand')).toHaveCount(0)
  })

  /**
   * E2E-M2-03's fourth part (FR-2.1/8.1): the trip's travellers on the row.
   *
   * These are the *roster*, not who is connected — the presence facepile is
   * G-10's and lives in the app bar. The row shows who the trip is for.
   */
  test('E2E-M2-03: the row shows the trip’s travellers, and folds the rest into a count', async ({
    page,
  }) => {
    await createTripViaWizard(page, {
      name: 'Zu viert',
      travelers: ['Andy', 'Sia', 'Leonardo', 'Mia'],
    })
    await page.goto(PATH.trips)

    const faces = visiblePage(page).getByTestId('m2-travelers-Zu viert')
    await expect(faces).toBeVisible()
    // Two faces and a +2, not four faces. Measured: three faces plus „+1" is
    // 64 px and wraps a long trip name onto a second line at 390 px; two plus
    // „+2" is 61 px and it stays on one.
    await expect(faces.getByTestId('m2-traveler-face')).toHaveCount(2)
    await expect(faces.getByTestId('m2-traveler-more')).toHaveText('+2')

    // A trip with nobody on it shows nothing rather than an empty pile — the
    // positive signal is the row, which is there either way.
    await createTripViaWizard(page, { name: 'Allein' })
    await page.goto(PATH.trips)
    await expect(visiblePage(page).getByTestId('trip-row-Allein')).toBeVisible()
    await expect(visiblePage(page).getByTestId('m2-travelers-Allein')).toHaveCount(0)
  })

  /*
   * E2E-M2-02 (FR-13.1): the list groups under series headers, and the
   * header leads to M16.
   *
   * The grouping is the built screen's, not the flat list of the concept
   * review (E2E-M2-15 struck).
   *
   * ~~destination~~: the header carries the series name and a trip count and
   * no destination, so the clause is corrected in the spec rather than
   * asserted here.
   */
  test('E2E-M2-02: trips sit under their series header, which leads to M16', async ({ page }) => {
    test.slow()
    await createTripViaWizard(page, { name: 'Ostern 25', series: 'Ostern' })
    await createTripViaWizard(page, { name: 'Ostern 26', series: 'Ostern' })
    await createTripViaWizard(page, { name: 'Einzelreise' })

    await page.goto(PATH.trips)
    const header = visiblePage(page).getByTestId('series-header-Ostern')
    await expect(header).toBeVisible()
    // The count is the group's, not the list's — the third trip is in no
    // series and must not be counted here.
    await expect(header).toContainText('2 trips')

    // Grouping, not merely a heading: the two series trips are inside the
    // header's own group and the loose one is not.
    const grouped = visiblePage(page)
      .locator('.trip-card')
      .filter({ has: page.getByTestId('trip-row-Ostern 26') })
    await expect(grouped.getByTestId('trip-row-Ostern 25')).toBeVisible()
    await expect(grouped.getByTestId('trip-row-Einzelreise')).toHaveCount(0)
    // …and the loose trip is on the screen, so its absence above is about
    // the group rather than about the trip.
    await expect(visiblePage(page).getByTestId('trip-row-Einzelreise')).toBeVisible()

    await header.click()
    await expect(visiblePage(page).getByTestId('m16-name')).toBeVisible()
  })

  /*
   * E2E-M2-16 (G-7): M2's empty state — E2E-G7-01 names all four list
   * screens and tests the Dashboard's. A number of its own rather than a
   * second definition of that id: the gate allows one. It carries no CTA,
   * for M7's reason: create is the FAB and it is on screen either way.
   */
  test('E2E-M2-16: M2 states that a segment is empty, and the FAB is the way out', async ({
    page,
  }) => {
    await page.goto(PATH.trips)
    const empty = visiblePage(page).getByTestId('m2-empty')
    await expect(empty).toBeVisible()
    await expect(visiblePage(page).getByTestId('trips-new')).toBeVisible()

    // It goes away when there is something to show — without this the case
    // would pass against an empty state that is always on screen.
    await createTripViaWizard(page, { name: 'Elba' })
    await page.goto(PATH.trips)
    await expect(visiblePage(page).getByTestId('trip-row-Elba')).toBeVisible()
    await expect(visiblePage(page).getByTestId('m2-empty')).toHaveCount(0)
  })
})

/** E2E-M2-35's trip: on its third of fifteen days. */
const ROAD_TRIP = 'Samedan'
const ON_THE_ROAD = { start: '2026-10-05', end: '2026-10-19', today: '2026-10-07' }

/**
 * M2's hero (FR-21.15, UI-Test-Spec §4, unit "M2 hero").
 *
 * The card FR-21.13 deferred: on M1 the hero replaced a card that stood
 * alone, and on M2 the same trip was a row inside a series group carrying a
 * sliding menu. What makes the case worth running rather than unit-testing is
 * exactly that half — the actions have to still be there after the lift.
 */
test.describe('M2 hero @local @m2', () => {
  test.beforeEach(async ({ page }) => {
    await seed(page, { mode: 'local' })
  })

  test('E2E-M2-17: the trip being packed is a card and keeps the row menu and its actions', async ({
    page,
  }) => {
    // Two running trips, so „the card" is a choice the screen makes rather
    // than the only trip it had.
    await createTripViaWizard(page, { name: 'Kreta', startDate: '2026-11-02' })
    await tripAction(page, 'start')
    await createTripViaWizard(page, { name: 'Elba', startDate: '2026-09-20', travelers: ['Andy'] })
    await tripAction(page, 'start')

    await page.goto(`${PATH.trips}?status=active`)
    const hero = visiblePage(page).getByTestId('trip-hero-Elba')
    await expect(hero).toBeVisible()
    // Who it is for: the faces the row carried, as the card's own line.
    await expect(hero.getByTestId('hero-meta')).toContainText('Andy')

    // Soonest departure, not M2's own newest-first order — which would have
    // named Kreta. And the trip is lifted out rather than repeated, while
    // the later departure stays a row.
    await expect(visiblePage(page).getByTestId('trip-row-Elba')).toHaveCount(0)
    await expect(visiblePage(page).getByTestId('trip-hero-Kreta')).toHaveCount(0)
    await expect(visiblePage(page).getByTestId('trip-row-Kreta')).toBeVisible()

    // The card answers a right-click with the rows' menu, like any row: it is
    // the trip a person holds most often.
    await hero.dispatchEvent('contextmenu')
    const menu = page.locator('ion-action-sheet')
    await expect(menu.getByTestId('m2-menu-archive')).toBeVisible()
    await menu.getByRole('button', { name: 'Cancel' }).click()
    await expect(menu).toHaveCount(0)

    // FR-18.3's export, from the card's menu — the lift kept the row's actions.
    await hero.dispatchEvent('contextmenu')
    const written = page.waitForEvent('download')
    await page.locator('ion-action-sheet').getByText('Export trip', { exact: true }).click()
    await page.locator('ion-action-sheet').getByText('Clean list (unpacked)').click()
    expect((await written).suggestedFilename()).toBe('Elba.yaml')

    // And the card is still the door into the trip, which is what a row was.
    await hero.click()
    await expect(visiblePage(page).getByTestId('m4-header')).toBeVisible()
  })

  /*
   * E2E-M2-35 (FR-21.15, UX-06): the card is M1's card — the same phase word
   * and day counter, read off M1 itself rather than off a constant both
   * could drift from — and it carries no row of glyphs: its actions are the
   * menu's words, reached on a desktop through the ⋮ beside the card.
   */
  test('E2E-M2-35: the card states M1’s phase and day and no glyph row; its ⋮ opens the menu’s words', async ({
    page,
  }) => {
    await setClock(page, `${ON_THE_ROAD.today}T09:00:00+02:00`)
    await createTripViaWizard(page, {
      name: ROAD_TRIP,
      startDate: ON_THE_ROAD.start,
      endDate: ON_THE_ROAD.end,
    })
    await tripAction(page, 'start')

    await page.goto(PATH.dashboard)
    const m1Head = visiblePage(page).getByTestId(`dashboard-trip-${ROAD_TRIP}`)
    await expect(m1Head.getByTestId('hero-counter')).toContainText('Day 3 of 15')
    // FR-7.10: the name has the card's full width and the day counter stands under it, not beside it.
    const nameBox = (await m1Head.getByTestId('hero-name').boundingBox())!
    const counterBox = (await m1Head.getByTestId('hero-counter').boundingBox())!
    const whenBox = (await m1Head.getByTestId('hero-when').boundingBox())!
    expect(nameBox.width).toBeGreaterThan(whenBox.width - 1)
    expect(counterBox.y).toBeGreaterThanOrEqual(nameBox.y + nameBox.height - 1)
    const m1Phase = (await m1Head.getByTestId('hero-phase').textContent()) ?? ''
    const m1Counter = (await m1Head.getByTestId('hero-counter').textContent()) ?? ''

    await page.goto(`${PATH.trips}?status=active`)
    const hero = visiblePage(page).getByTestId(`trip-hero-${ROAD_TRIP}`)
    await expect(hero.getByTestId('hero-phase')).toHaveText(m1Phase)
    await expect(hero.getByTestId('hero-counter')).toHaveText(m1Counter)
    // The card is on screen (above), so nothing in it being a button is a
    // fact about the card, not about a page that has not drawn yet.
    await expect(hero.locator('button, ion-button')).toHaveCount(0)

    await visiblePage(page).getByTestId(`m2-hero-more-${ROAD_TRIP}`).click()
    const menu = page.locator('ion-action-sheet')
    for (const words of ['Trip properties', 'Export trip', 'Finish trip', 'Delete trip']) {
      await expect(menu.getByText(words, { exact: true })).toBeVisible()
    }
    // The ⋮ is beside the link, not in it: the menu opened, the trip did not.
    await expect(page).toHaveURL(/\/tabs\/trips/)
  })

  /*
   * E2E-M2-35b (UX-06): a touch screen has the hold, so no ⋮. Chromium only:
   * touch is switched on through CDP, the one way to turn the media query
   * over inside a running page.
   */
  test('E2E-M2-35b: on a touch screen the card has no ⋮ — the hold is its menu', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'touch emulation goes through CDP')
    await createTripViaWizard(page, { name: ROAD_TRIP })
    await tripAction(page, 'start')
    await page.goto(`${PATH.trips}?status=active`)
    const more = visiblePage(page).getByTestId(`m2-hero-more-${ROAD_TRIP}`)
    // The positive half first: with a mouse the ⋮ is there.
    await expect(more).toBeVisible()

    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })

    await expect(more).toBeHidden()
    await visiblePage(page).getByTestId(`trip-hero-${ROAD_TRIP}`).dispatchEvent('contextmenu')
    await expect(
      page.locator('ion-action-sheet').getByText('Delete trip', { exact: true }),
    ).toBeVisible()
  })
})
