import {
  addInComposer,
  test,
  expect,
  createTripViaWizard,
  openQuickAdd,
  tripAction,
  expectTripOpen,
  visiblePage as visible,
} from './fixtures'
import type { Locator, Page } from '@playwright/test'
import { PATH } from './routes'
import { openTripView } from './helpers/trips'
import { addBuyRowOnM4, addOwnTask, openTasks, packRow } from './helpers/m4'
import { setDateField } from './helpers/ionic'
import { browserDay, expectFiguresPaired, setClock, writesLanded } from './helpers/page'

/**
 * M1 — Dashboard (UI-Test-Spec §4, unit "M1 dashboard").
 *
 * The **populated** dashboard: the visual baseline is taken on a fresh Local
 * Mode with no trips, so this is where it renders. Every case here needs an
 * *active* trip — the wizard leaves one in `planning`, which M1 does not show
 * at all, so the trip is started through M4's own menu.
 *
 * Local Mode throughout: what M1 aggregates is read out of the stores, and
 * the two clauses of its spec that need a server (delegation highlighting,
 * live badge counts — E2E-M1-03) describe a surface that is not built.
 */

const TRIP = { name: 'Samedan Sommer', endDate: '2026-12-31', travelers: ['Andy'] }

/** E2E-M1-06's departure day, a summer one: Zurich is UTC+2 on it. */
const DEPARTURE_DAY = '2026-07-06'

/** A small phone, where M1's hero is too narrow for two figures side by side (FR-7.4). */
const PHONE = { width: 360, height: 780 }

/** Four rows: the smallest list on which "three and a remainder" is visible. */
const ITEMS = ['Zelt', 'Schlafsack', 'Kocher', 'Stirnlampe']

/** Adds rows through the quick-add, which is the only add path M4 has. */
async function quickAdd(page: Page, names: string[]) {
  await openQuickAdd(page)
  for (const name of names) {
    await addInComposer(page, name)
    await expect(page.getByTestId(`m4-row-${name}`)).toBeVisible()
  }
  await page.keyboard.press('Escape')
}

/** An active trip with the given rows on it, left on M4. */
/**
 * Into the trip through the hero, then onto its packing list: the hero opens
 * the view the trip was left on (FR-29.7), which is whatever the case did last.
 */
async function openHeroOnPacking(page: Page, hero: Locator) {
  await hero.click()
  await expect(page.getByTestId('trip-view-packing')).toBeVisible()
  await openTripView(page, 'packing')
  await expectTripOpen(page, TRIP.name)
}

async function activeTripWith(page: Page, items: string[]) {
  await createTripViaWizard(page, TRIP)
  await tripAction(page, 'start')
  await quickAdd(page, items)
}

test.describe('M1 dashboard @local @m1', () => {
  test.beforeEach(async ({ seedMode }) => {
    await seedMode({ mode: 'local' })
  })

  /**
   * E2E-M1-01 (FR-6.1), with the built half of E2E-M1-04 (FR-6.3/G-4).
   *
   * The card counts what is open and previews **three** of it, which is the
   * one number on this screen that can be wrong without looking wrong:
   * a preview of everything and a preview of the first three are the same
   * picture on a short list. Four rows is the smallest list that tells them
   * apart, and the "+1 more" line is where the remainder has to show up.
   *
   * The empty state is asserted absent beside it — not for its own sake but
   * because it is the positive signal that the trip is *active*: M1 filters
   * on the status, so a wizard trip nobody started renders exactly the same
   * screen as no trip at all.
   */
  test('E2E-M1-01: the active trip is the hero, counting what is open and previewing three of it', async ({
    page,
  }) => {
    await activeTripWith(page, ITEMS)
    await page.goto(PATH.dashboard)

    const card = visible(page).getByTestId(`dashboard-trip-${TRIP.name}`)
    await expect(card).toBeVisible()
    await expect(visible(page).getByTestId('dashboard-empty')).toHaveCount(0)

    // The counts are the hero's two lines, not one summary sentence
    // (FR-21.13): the share in words beside the ring, and what is still
    // owed under it.
    await expect(card.getByTestId('hero-progress')).toHaveText('0/4 packed')
    await expect(card.getByTestId('hero-detail')).toHaveText('4 open')
    await expect(card.getByTestId('progress-ring')).toHaveAttribute('aria-label', '0%')

    // Three of the four, and the fourth counted rather than dropped.
    // *Which* three is deliberately not asserted: the preview is the first
    // three of the store's own array, whose order after a reload is
    // IndexedDB's key order over random ids — so "the next 3" in the spec
    // names an ordering neither this screen nor the store defines (asserting
    // it flakes).
    await expect(card.locator('[data-testid^="dashboard-preview-"]')).toHaveCount(3)
    const previewed = await card
      .locator('[data-testid^="dashboard-preview-"]')
      .evaluateAll((nodes) =>
        nodes.map((n) => n.getAttribute('data-testid')!.replace('dashboard-preview-', '')),
      )
    expect(ITEMS).toEqual(expect.arrayContaining(previewed))
    await expect(card.getByTestId(`dashboard-more-${TRIP.name}`)).toHaveText('+1 more')

    // E2E-M1-04's built half: the card is the way into the trip. (Landing
    // *at the item* is not built — the preview rows are not links.) The
    // click lands on a preview row, and it is the router that opens the
    // trip, not a full page load: a mark left on the window outlives only
    // the former.
    await page.evaluate(() => Object.assign(window, { jpSameDocument: true }))
    await card.click()
    await expectTripOpen(page, TRIP.name)
    expect(await page.evaluate(() => 'jpSameDocument' in window)).toBe(true)
  })

  /*
   * E2E-M1-09 (FR-21.13): one hero, and it is the trip departing soonest.
   *
   * The promise is a *singular*, so a screen with one trip cannot check it —
   * it would be green whether the rule said "the one" or "every one". Two
   * active trips is the smallest list that tells those apart.
   *
   * Both carry a departure date, and that is the case rather than the
   * fixture: with two dateless trips, which one is the hero is an ordering
   * *nothing defines* — Chromium and WebKit's IndexedDB hand the rows back
   * in different orders. The screen orders them (`byDepartureSoonestFirst`),
   * not the assertion.
   */
  test('E2E-M1-09: the trip departing soonest is the hero; the next is a card @webkit', async ({
    page,
  }) => {
    await createTripViaWizard(page, { ...TRIP, name: 'Elba 2026', startDate: '2026-11-02' })
    await tripAction(page, 'start')
    await createTripViaWizard(page, { ...TRIP, name: 'Samedan 2026', startDate: '2026-09-20' })
    await tripAction(page, 'start')
    await page.goto(PATH.dashboard)

    const heroes = visible(page).getByTestId('hero-name')
    await expect(heroes).toHaveCount(1)
    await expect(heroes).toHaveText('Samedan 2026')

    // The positive signal beside the absence: the later trip is on the
    // screen, as a card, so "no second hero" is a shape rather than a
    // missing trip.
    const later = visible(page).getByTestId('dashboard-trip-Elba 2026')
    await expect(later).toBeVisible()
    await expect(later.getByTestId('hero-name')).toHaveCount(0)
  })

  /**
   * E2E-M1-02 (FR-7.3/7.6): a row's preparation is a task of the trip on M1
   * too — it is listed in the *Tasks* card, named by the chip of the row it
   * prepares, and reported without anything to tick, because M1 takes no
   * actions. Resolving it where it lives is what clears
   * the card, which is the positive signal that the card reads the trip's tasks
   * rather than a copy of them.
   *
   * One card, not a *Prep to do* card of its own grouped by item (FR-7.6):
   * the chip is what carries the item.
   */
  test('E2E-M1-02: a row’s preparation is listed among the trip’s tasks, with nothing to tick', async ({
    page,
  }) => {
    const PREP = 'Akku laden'
    await activeTripWith(page, ['Kamera'])

    await visible(page).getByTestId('m4-row-Kamera').click()
    await expect(page.getByTestId('m5-sheet')).toBeVisible()
    await page.getByTestId('m5-task-input').locator('input').fill(PREP)
    await page.getByTestId('m5-task-add').click()
    await expect(page.getByTestId(`m5-task-${PREP}`)).toBeVisible()
    await page.getByTestId('m5-close').click()
    await expect(page.getByTestId('m5-sheet')).toHaveCount(0)

    await page.goto(PATH.dashboard)

    const card = visible(page).getByTestId('dashboard-trip-tasks')
    // The name is the section's head and the number its count (G-13), and
    // the block under it is the app's card rather than Ionic's (G-14,
    // FR-21.28) — M1 was the last screen drawing a card of its own.
    const head = visible(page).getByTestId('dashboard-trip-tasks-head')
    await expect(head).toContainText('Tasks')
    await expect(head).toContainText('1')
    await expect(card).toHaveClass(/jp-card/)
    // The task itself, and the chip that says which row owes it.
    await expect(card.getByTestId(`dashboard-trip-task-${PREP}`)).toBeVisible()
    await expect(card.getByTestId('task-item-Kamera')).toBeVisible()
    // Reported, not operated: nothing on the card can be ticked.
    await expect(card.locator('ion-checkbox')).toHaveCount(0)

    // Resolved where it lives, the card has nothing left to list — and says
    // so, which is where the merged card differs from the *Prep to do* one it
    // replaced: a trip whose tasks are all done is reported as done (FR-7.4),
    // not dropped. The task line going is the signal that the card reads the
    // the trip's tasks rather than a copy of them.
    await card.getByTestId('task-item-Kamera').click()
    await expect(page.getByTestId('m5-sheet')).toBeVisible()
    await page.getByTestId(`m5-task-${PREP}`).click()
    await page.getByTestId('m5-close').click()
    await expect(page.getByTestId('m5-sheet')).toHaveCount(0)
    await writesLanded(page)
    await page.goto(PATH.dashboard)
    await expect(visible(page).getByTestId(`dashboard-trip-${TRIP.name}`)).toBeVisible()
    const after = visible(page).getByTestId('dashboard-trip-tasks')
    await expect(after.getByTestId(`dashboard-trip-task-${PREP}`)).toHaveCount(0)
    await expect(after.getByTestId(`trip-tasks-status-${TRIP.name}`)).toHaveText('✓ All tasks done')
  })

  /**
   * E2E-M1-08 (FR-6.1): the lookahead — a trip that is planned but not yet
   * started is on the dashboard, and it is on it *as* something planned.
   *
   * Both halves matter and neither is enough alone. Asserting the section only
   * would pass on a screen that had simply stopped filtering by status and
   * listed the trip twice; asserting the absence of the active card only would
   * pass on a screen that showed the trip nowhere at all. Starting the trip at
   * the end is the positive signal behind that absence: the same trip changes
   * sides, so the section is keyed on the status rather than on being a
   * leftover.
   */
  test('E2E-M1-08: a planned trip is listed as planned, and starting it moves it', async ({
    page,
  }) => {
    await createTripViaWizard(page, { name: 'Elba', startDate: '2027-05-01' })
    await page.goto(PATH.dashboard)

    const planned = visible(page).getByTestId('dashboard-planned')
    const plannedHead = visible(page).getByTestId('dashboard-planned-head')
    await expect(plannedHead).toContainText('Planned')
    await expect(plannedHead).toContainText('1')
    // G-14/FR-21.28: the app's card, the one the hero above it is.
    await expect(planned).toHaveClass(/jp-card/)
    // The one thing this card says about the trip besides its name: when it
    // leaves, through the app's single temporal formatter.
    await expect(planned.getByTestId('dashboard-planned-Elba')).toContainText('from')
    // Not also a trip card, and not the empty state — a planned trip is
    // neither running nor nothing.
    await expect(visible(page).getByTestId('dashboard-trip-Elba')).toHaveCount(0)
    await expect(visible(page).getByTestId('dashboard-empty')).toHaveCount(0)

    // The row leads to the trip, the way an active card does.
    await planned.getByTestId('dashboard-planned-Elba').click()
    await expectTripOpen(page, 'Elba')

    await tripAction(page, 'start')
    await page.goto(PATH.dashboard)
    await expect(visible(page).getByTestId('dashboard-trip-Elba')).toBeVisible()
    await expect(visible(page).getByTestId('dashboard-planned')).toHaveCount(0)
  })
})

/**
 * M1's three promises from UI-Spec M1: the Late-Packer section, a task's chip
 * that leads to its row, and the delegation section read off
 * `packer_user_id`.
 */
test.describe('M1 — the three promises @local @m1', () => {
  test.beforeEach(async ({ seedMode }) => {
    await seedMode({ mode: 'local' })
  })

  // E2E-M1-06 (FR-5.1): the Late-Packer section, on the departure day and on
  // no other. Half past midnight in Zurich is still yesterday in UTC — the
  // hour the section once read the wrong day in — so the clock is set there.
  test('E2E-M1-06: the last things to pack appear on the departure day only', async ({ page }) => {
    await setClock(page, `${DEPARTURE_DAY}T00:30:00+02:00`)
    await createTripViaWizard(page, { name: 'Abfahrt heute', startDate: DEPARTURE_DAY })
    await tripAction(page, 'start')
    await quickAdd(page, ['Zahnbürste', 'Zelt'])

    // Flagged through M5's own toggle, which is the only path the app has.
    await visible(page).getByTestId('m4-row-Zahnbürste').click()
    await expect(page.getByTestId('m5-sheet')).toBeVisible()
    // The flag lives behind M5's *Details ▾* (§3.25's progressive disclosure).
    await page.getByTestId('m5-details').click()
    await page.getByTestId('m5-late').click()
    await page.getByTestId('m5-close').click()

    await page.goto(PATH.dashboard)
    const late = visible(page).getByTestId('dashboard-late')
    await expect(late).toBeVisible()
    await expect(late.getByTestId('dashboard-late-Zahnbürste')).toBeVisible()
    // Only the flagged row — a section listing everything is a second copy of
    // the trip card above it.
    await expect(late.getByTestId('dashboard-late-Zelt')).toHaveCount(0)

    // And the row leads to itself, which is what a list of things to do now is for.
    await late.getByTestId('dashboard-late-Zahnbürste').click()
    await expect(page.getByTestId('m5-sheet')).toBeVisible()
  })

  // E2E-M1-06b (FR-5.1): the same trip on a day that is not its departure day
  // shows no section. The positive signal is the trip card, which is on screen
  // either way — an absence read off a page that failed to load says nothing.
  test('E2E-M1-06b: a trip departing later contributes no last-things section', async ({
    page,
  }) => {
    await createTripViaWizard(page, { name: 'Abfahrt später', startDate: '2027-06-01' })
    await tripAction(page, 'start')
    await quickAdd(page, ['Zahnbürste'])
    await visible(page).getByTestId('m4-row-Zahnbürste').click()
    await expect(page.getByTestId('m5-sheet')).toBeVisible()
    await page.getByTestId('m5-details').click()
    await page.getByTestId('m5-late').click()
    await page.getByTestId('m5-close').click()

    await page.goto(PATH.dashboard)
    await expect(visible(page).getByTestId('dashboard-trip-Abfahrt später')).toBeVisible()
    await expect(visible(page).getByTestId('dashboard-late')).toHaveCount(0)
  })

  // E2E-M1-07 (FR-7.3/7.6): the chip on a task is the way into the row that
  // owes it. UI-Spec M1 promises the jump; under FR-7.6 the chip carries it
  // rather than a card of item names.
  test('E2E-M1-07: the chip on a task opens the row it names', async ({ page }) => {
    await activeTripWith(page, ['Kamera'])
    await visible(page).getByTestId('m4-row-Kamera').click()
    await expect(page.getByTestId('m5-sheet')).toBeVisible()
    await page.getByTestId('m5-task-input').locator('input').fill('Akku laden')
    await page.getByTestId('m5-task-add').click()
    await page.getByTestId('m5-close').click()

    await page.goto(PATH.dashboard)
    await visible(page).getByTestId('task-item-Kamera').click()

    // The row's own sheet, not merely the trip: the chip names a row.
    await expect(page.getByTestId('m5-sheet')).toBeVisible()
    await expect(page.getByTestId(`m5-task-Akku laden`)).toBeVisible()
  })

  // E2E-M1-03b (FR-6.1, G-8): the delegation section is *absent* in a mode
  // with no accounts, rather than present and empty. The identity half is
  // E2E-M1-03, in the `server` project — one browser cannot delegate.
  test('E2E-M1-03b: Local Mode carries no delegation section, and still lists everything', async ({
    page,
  }) => {
    await activeTripWith(page, ['Zelt'])
    await page.goto(PATH.dashboard)
    // The positive signal: the aggregation is there and unfiltered, which is
    // the whole reason FR-6.1's personal *filter* was struck.
    await expect(visible(page).getByTestId('dashboard-preview-Zelt')).toBeVisible()
    await expect(visible(page).getByTestId('dashboard-delegated')).toHaveCount(0)
  })

  // --- FR-7.4: the trip's own tasks, written in M4 and reported here ---

  /**
   * E2E-M1-10 (FR-7.4): M1 reports every active trip's open tasks of its own,
   * read-only, and leads into the trip where they are written.
   *
   * Two trips, one with tasks and one without: the second's absence from the
   * card is only an assertion because the first is on it. A resolved task
   * leaves the list while the trip's own check counts it, which says the list
   * filters by state rather than having missed the row.
   */
  test('E2E-M1-10: M1 lists open tasks of the trip read-only and leads into the trip', async ({
    page,
  }) => {
    await createTripViaWizard(page, { ...TRIP, name: 'Elba 2026', startDate: '2026-11-02' })
    await tripAction(page, 'start')
    await activeTripWith(page, ['Zelt'])
    await addOwnTask(page, 'Water the plants', 'during')
    await addOwnTask(page, 'Empty the fridge', 'during')
    // Ticked on M25 (FR-7.7), for the road: the trip is under way, so a new
    // task is not for before it (FR-7.14).
    const tasks = await openTasks(page, 'during')
    await tasks.getByTestId('trip-task-Empty the fridge').locator('ion-checkbox').click()
    await expect(tasks.getByTestId('trip-task-Empty the fridge')).toHaveCount(0)
    await writesLanded(page)

    await page.goto(PATH.dashboard)
    const card = visible(page).getByTestId('dashboard-trip-tasks')
    const group = card.getByTestId(`trip-tasks-${TRIP.name}`)
    await expect(group.getByTestId(`trip-tasks-status-${TRIP.name}`)).toHaveText('1 of 2 done')
    await expect(group.getByTestId('dashboard-trip-task-Water the plants')).toBeVisible()
    await expect(group.getByTestId('dashboard-trip-task-Empty the fridge')).toHaveCount(0)
    await expect(card.getByTestId('trip-tasks-Elba 2026')).toHaveCount(0)
    // Elba is the hero here, so this trip is a following card, which keeps
    // its line; the hero's figure is E2E-M1-11.
    await expect(visible(page).getByTestId(`dashboard-tasks-${TRIP.name}`)).toHaveText(
      'Tasks: 1 open',
    )

    // Reported, not operated: no control on the card.
    await expect(card.locator('ion-checkbox, ion-input, input, button')).toHaveCount(0)

    // Into the trip where it was left — the tasks (FR-29.7); its packing list
    // carries them too.
    await group.getByTestId(`trip-tasks-open-${TRIP.name}`).click()
    await expect(visible(page).getByTestId('m25-page')).toBeVisible()
    await expect(page.getByTestId('header-meta')).toHaveText(TRIP.name)
    await openTripView(page, 'packing')
    await expectTripOpen(page, TRIP.name)
    await expect(visible(page).getByTestId('m4-trip-tasks')).toBeVisible()
    // The way on to where these tasks live (FR-7.7).
    await expect(visible(page).getByTestId('m4-trip-tasks-all')).toBeVisible()
  })

  /**
   * E2E-M1-11 (FR-7.4): packing and tasks are two answers, asserted both ways
   * on one trip.
   *
   * „The share did not change" is green on a card that never rendered one, so
   * every packing assertion here is a before/after pair on the same locator,
   * and each direction moves exactly one of the two figures.
   */
  test('E2E-M1-11: the task check and the packing share move independently @webkit', async ({
    page,
  }) => {
    await activeTripWith(page, ['Zelt'])
    await packRow(page, 'Zelt')
    await page.goto(PATH.dashboard)

    const hero = visible(page).getByTestId(`dashboard-trip-${TRIP.name}`)
    const share = hero.getByTestId('hero-progress')
    const tasks = hero.getByTestId(`dashboard-tasks-${TRIP.name}`)

    // Fully packed, and no task of the trip's own: no second figure at all.
    await expect(share).toHaveText('1/1 packed')
    await expect(tasks).toHaveCount(0)

    // An open task leaves the trip fully packed.
    await openHeroOnPacking(page, hero)
    await addOwnTask(page, 'Water the plants', 'during')
    await page.goto(PATH.dashboard)
    await expect(tasks).toHaveText('0/1 tasks')
    await expect(share).toHaveText('1/1 packed')
    // Fully packed carries no detail, one open task does: the pair still aligns.
    await expectFiguresPaired(hero)
    // And on a phone, where the two columns do not fit, it stacks rather than
    // cutting a sentence short.
    const viewport = page.viewportSize()!
    await page.setViewportSize(PHONE)
    await expectFiguresPaired(hero)
    await page.setViewportSize(viewport)

    // Resolving it changes the task check and nothing else.
    await openHeroOnPacking(page, hero)
    const section = await openTasks(page, 'during')
    await section.getByTestId('trip-task-Water the plants').locator('ion-checkbox').click()
    await expect(section.getByTestId('trip-task-Water the plants')).toHaveCount(0)
    await writesLanded(page)
    await page.goto(PATH.dashboard)
    await expect(tasks).toHaveText('1/1 tasks')
    await expect(share).toHaveText('1/1 packed')

    // The reverse: unpacking moves the share, the task check stays done. The
    // trip opens on the tasks it was left on (FR-29.7).
    await openHeroOnPacking(page, hero)
    await visible(page).getByTestId('m4-done-bar').click()
    await visible(page)
      .getByTestId('m4-row-Zelt')
      .getByTestId('row-check')
      .locator('ion-checkbox')
      .click()
    await writesLanded(page)
    await page.goto(PATH.dashboard)
    await expect(share).toHaveText('0/1 packed')
    await expect(tasks).toHaveText('1/1 tasks')
  })
})

/**
 * FR-30.7: a trip's shopping list on the dashboard, and workable there — the
 * one card on M1 that is. A running trip always has its card, opened on the
 * destination list; a planned trip has one while something is left to buy,
 * opened on the list before departure. The card also leads onto M6 (FR-30.5).
 */
test.describe('M1 — the shopping list on the dashboard @local @m1', () => {
  test.beforeEach(async ({ seedMode }) => {
    await seedMode({ mode: 'local' })
  })

  test('E2E-M1-12: each trip shows its shopping card on the list that is now, and leads onto M6 @shopping', async ({
    page,
  }) => {
    await createTripViaWizard(page, TRIP)
    await tripAction(page, 'start')
    await addBuyRowOnM4(page, 'Sonnencreme', 'Buy there')

    // Two planned trips: one with something to buy before departure, one without.
    await createTripViaWizard(page, { name: 'Elba 2027', startDate: '2027-07-01' })
    await addBuyRowOnM4(page, 'Adapter', 'Buy before')
    await createTripViaWizard(page, { name: 'Ruhig 2027', startDate: '2027-08-01' })
    await writesLanded(page)

    await page.goto(PATH.dashboard)
    const running = visible(page).getByTestId(`dashboard-shopping-${TRIP.name}`)
    await expect(running.getByTestId('dash-shop-tab-local')).toHaveAttribute('aria-pressed', 'true')
    await expect(running.getByTestId('dash-shop-row')).toHaveText([/Sonnencreme/])
    await expect(running.getByTestId('dash-shop-row')).toContainText(['Packing list'])

    const planned = visible(page).getByTestId('dashboard-shopping-Elba 2027')
    await expect(planned).toContainText('Shopping · Elba 2027')
    await expect(planned.getByTestId('dash-shop-tab-before')).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(planned.getByTestId('dash-shop-row')).toHaveText([/Adapter/])
    // UX-02: the lookahead lists, it takes no entry — the running card beside
    // it is the positive signal that the field exists at all.
    await expect(running.getByTestId('dash-shop-add')).toBeVisible()
    await expect(planned.getByTestId('dash-shop-add')).toHaveCount(0)
    // Nothing to buy on the quiet one, so it has no card — asserted beside its
    // row in the planned list, which is rendered.
    await expect(visible(page).getByTestId('dashboard-planned-Ruhig 2027')).toBeVisible()
    await expect(visible(page).getByTestId('dashboard-shopping-Ruhig 2027')).toHaveCount(0)

    await running.getByTestId('dash-shop-more').click()
    const m6 = visible(page).getByTestId('m6-page')
    await expect(m6).toBeVisible()
    await expect(page.getByTestId('trip-view-shopping')).toHaveAttribute('aria-current', 'page')
  })

  test('E2E-M1-13: the card checks off, undoes and adds — and M4 and M6 agree @shopping', async ({
    page,
  }) => {
    await createTripViaWizard(page, TRIP)
    await tripAction(page, 'start')
    await addBuyRowOnM4(page, 'Sonnencreme', 'Buy there')
    await writesLanded(page)
    await page.goto(PATH.dashboard)
    const card = visible(page).getByTestId(`dashboard-shopping-${TRIP.name}`)

    // Added on the dashboard: an entry of the list it shows.
    await card.getByTestId('dash-shop-add-input').fill('Milch')
    await card.getByTestId('dash-shop-add-submit').click()
    await expect(card.getByTestId('dash-shop-row')).toHaveText([/Milch/, /Sonnencreme/])

    // Checked off, then taken back from the card itself.
    await card
      .getByTestId('dash-shop-row')
      .filter({ hasText: 'Milch' })
      .locator('ion-checkbox')
      .click()
    await expect(card.getByTestId('dash-shop-undo')).toContainText('“Milch” bought')
    await card.getByTestId('dash-shop-undo-button').click()
    await expect(card.getByTestId('dash-shop-row')).toHaveText([/Milch/, /Sonnencreme/])

    // The packing row bought at the destination is packed (FR-3.3), which
    // M1's own share says before anything else is opened.
    await card
      .getByTestId('dash-shop-row')
      .filter({ hasText: 'Sonnencreme' })
      .locator('ion-checkbox')
      .click()
    await expect(card.getByTestId('dash-shop-row')).toHaveText([/Milch/])
    await expect(visible(page).getByTestId(`dashboard-trip-${TRIP.name}`)).toContainText(
      '1/1 packed',
    )
    await writesLanded(page)

    // And M6 reads the same list: Milch open, Sonnencreme under the reveal.
    await card.getByTestId('dash-shop-more').click()
    const m6 = visible(page).getByTestId('m6-page')
    const local = m6.getByTestId('m6-local')
    await expect(local.getByTestId('m6-row')).toHaveText([/Milch/])
    await local.getByTestId('m6-bought-bar').click()
    await expect(local.getByTestId('m6-bought-row')).toHaveText([/Sonnencreme/])
  })
})

/**
 * FR-7.10 with ADR-074 (UX-02): the hero moves on by the date as
 * well as by the stamp. On the road it works the day — *Heute* first, the
 * tasks last — and an unfinished packing is one line at its foot; a trip that
 * has not left yet keeps the packing hero. The dates are counted from the
 * browser's own day (`browserDay`), so neither case reads a fixed calendar.
 */
test.describe('M1 — the hero on the road @local @m1', () => {
  test.beforeEach(async ({ seedMode }) => {
    await seedMode({ mode: 'local' })
  })

  test('E2E-M1-28: on its third day a half-packed trip opens on the day, the packing one line below @shopping @planner', async ({
    page,
  }) => {
    const name = 'Unterwegs'
    await createTripViaWizard(page, {
      name,
      startDate: await browserDay(page, -2),
      endDate: await browserDay(page, 5),
      travelers: ['Andy'],
    })
    await tripAction(page, 'start')
    await quickAdd(page, ['Zelt', 'Kocher'])
    await packRow(page, 'Zelt')

    await page.goto(PATH.dashboard)
    const hero = visible(page).getByTestId(`dashboard-trip-${name}`)
    await expect(hero.getByTestId('hero-phase')).toContainText('On site')
    await expect(hero.getByTestId('hero-progress')).toHaveCount(0)

    // The day leads, the tasks close: read off the blocks' places in the hero.
    const today = hero.getByTestId(`dashboard-today-${name}`)
    const shopping = hero.getByTestId(`dashboard-shopping-${name}`)
    const tasks = hero.getByTestId(`dashboard-tasks-${name}`)
    await expect(tasks.getByTestId(`dashboard-tasks-${name}-add-input`)).toBeVisible()
    const [dayBox, shopBox, taskBox] = await Promise.all(
      [today, shopping, tasks].map((block) => block.boundingBox()),
    )
    expect(dayBox!.y).toBeLessThan(shopBox!.y)
    expect(shopBox!.y).toBeLessThan(taskBox!.y)
    // The tasks are the hero's now; the overview card above leaves this trip out.
    await expect(visible(page).getByTestId(`trip-tasks-${name}`)).toHaveCount(0)

    const figure = hero.getByTestId('dashboard-packing-figure')
    await expect(figure).toContainText('1/2 packed')
    await expect(figure).toContainText('1 open')
    await hero.getByTestId('dashboard-open-packing').click()
    await expect(page.getByTestId('trip-view-packing')).toHaveAttribute('aria-current', 'page')
  })

  /**
   * E2E-M1-32 (FR-7.10, TODO 2026-10-09): the day plan's own empty state, in
   * the hero, has no field above it (the day plan's lines need a time the
   * field cannot take) — so it sits tighter than a block's that has one, not
   * at the same padding as Shopping's or Tasks's.
   */
  test('E2E-M1-32: the day plan’s empty line in the hero sits tighter than a block with a field @shopping @planner', async ({
    page,
  }) => {
    const name = 'Nichts mehr heute'
    await createTripViaWizard(page, {
      name,
      startDate: await browserDay(page, -2),
      endDate: await browserDay(page, 5),
      travelers: ['Andy'],
    })
    await tripAction(page, 'start')

    await page.goto(PATH.dashboard)
    const hero = visible(page).getByTestId(`dashboard-trip-${name}`)
    const todayEmpty = hero.getByTestId(`dashboard-today-${name}-empty`)
    await expect(todayEmpty).toHaveText('Nothing more planned for today.')
    await expect(todayEmpty).toHaveClass(/fieldless/)

    // Shopping and Tasks keep a field above their own empty line, so neither
    // takes the tighter padding — the scoping, not a global rule change.
    const shoppingEmpty = hero.getByTestId(`dashboard-shopping-${name}-empty`)
    const tasksEmpty = hero.getByTestId(`dashboard-tasks-${name}-empty`)
    await expect(shoppingEmpty).toBeVisible()
    await expect(shoppingEmpty).not.toHaveClass(/fieldless/)
    await expect(tasksEmpty).toBeVisible()
    await expect(tasksEmpty).not.toHaveClass(/fieldless/)
  })

  test('E2E-M1-29: a trip that leaves next week still opens on its packing', async ({ page }) => {
    const name = 'Nächste Woche'
    await createTripViaWizard(page, {
      name,
      startDate: await browserDay(page, 7),
      endDate: await browserDay(page, 14),
      travelers: ['Andy'],
    })
    await tripAction(page, 'start')
    await quickAdd(page, ['Zelt'])
    await writesLanded(page)

    await page.goto(PATH.dashboard)
    const hero = visible(page).getByTestId(`dashboard-trip-${name}`)
    await expect(hero.getByTestId('hero-progress')).toBeVisible()
    await expect(hero.getByTestId('hero-phase')).toContainText('Packing')
    await expect(hero.getByTestId('dashboard-packing-figure')).toHaveCount(0)
    await expect(hero.getByTestId(`dashboard-tasks-${name}-add-input`)).toHaveCount(0)
  })

  /**
   * E2E-M1-30 (FR-7.11, UX-15): what is due by tomorrow is the head's second
   * line, said for as long as it is true — not a toast that rose once, for
   * three seconds, over the hero. The count leads to its block, unfolding it
   * for the visit when it was folded.
   */
  test('E2E-M1-30: the head says what is due, its count leads to the block, and no toast rises on arrival', async ({
    page,
  }) => {
    // On the road, so the hero holds the Aufgaben block (E2E-M1-28's trip).
    const name = 'Fällig auf M1'
    await createTripViaWizard(page, {
      name,
      startDate: await browserDay(page, -2),
      endDate: await browserDay(page, 5),
      travelers: ['Andy'],
    })
    await tripAction(page, 'start')
    await quickAdd(page, ['Zelt'])
    await addOwnTask(page, 'Leave a key', 'during')
    await addOwnTask(page, 'Renew the passport', 'during')

    const road = await openTasks(page, 'during')
    const sheet = page.getByTestId('task-sheet')
    for (const [task, offset] of [
      ['Leave a key', -1],
      ['Renew the passport', 1],
    ] as const) {
      await road.getByTestId(`trip-task-open-${task}`).click()
      await expect(sheet).toBeVisible()
      await setDateField(page, 'task-sheet-due', await browserDay(page, offset))
      await sheet.getByTestId('task-sheet-close').click()
      await expect(sheet).toHaveCount(0)
    }
    await writesLanded(page)

    // A fresh app start on M1 — where the hint used to rise.
    await page.goto(PATH.dashboard)
    const meta = page.getByTestId('header-meta')
    await expect(meta).toHaveText('2 tasks due (1 overdue)')
    // The line is drawn once the rows are here, which is when the toast was
    // raised: with the line standing, a toast would already be in the DOM.
    await expect(page.locator('ion-toast')).toHaveCount(0)
    await expect(meta.locator('.late')).toHaveText('(1 overdue)')

    // Folded and out of sight, the block is still where the count leads.
    const block = visible(page).getByTestId(`dashboard-tasks-${name}`)
    await block.getByTestId(`dashboard-tasks-${name}-fold`).click()
    await expect(block).toHaveAttribute('data-folded', 'true')
    await page.getByTestId('due-line-tasks').click()
    await expect(block).toHaveAttribute('data-folded', 'false')
    await expect(block).toBeInViewport()
    await expect(block.getByTestId(`due-dashboard-tasks-${name}-Leave a key`)).toHaveText('Overdue')

    // Done, it leaves the count; the head says the rest.
    await block.getByTestId(`dashboard-tasks-${name}-row-check`).first().click()
    await expect(meta).toHaveText('1 task due')
  })

  /**
   * E2E-M1-31 (FR-7.11, UX-15): a trip a week out keeps its packing hero,
   * which holds no *Aufgaben* block (E2E-M1-29) — so the due line's count
   * has nothing on M1 to bring forward and opens the trip's tasks instead.
   */
  test('E2E-M1-31: where M1 shows no block, the due line’s count opens the trip’s tasks', async ({
    page,
  }) => {
    const name = 'Nächste Woche fällig'
    await createTripViaWizard(page, {
      name,
      startDate: await browserDay(page, 7),
      endDate: await browserDay(page, 14),
      travelers: ['Andy'],
    })
    await tripAction(page, 'start')
    await quickAdd(page, ['Zelt'])
    // Started, the trip takes tasks for the road only (FR-7.14).
    await addOwnTask(page, 'Book the train', 'during')

    const road = await openTasks(page, 'during')
    const sheet = page.getByTestId('task-sheet')
    await road.getByTestId('trip-task-open-Book the train').click()
    await expect(sheet).toBeVisible()
    await setDateField(page, 'task-sheet-due', await browserDay(page, 1))
    await sheet.getByTestId('task-sheet-close').click()
    await expect(sheet).toHaveCount(0)
    await writesLanded(page)

    await page.goto(PATH.dashboard)
    await expect(page.getByTestId('header-meta')).toHaveText('1 task due')
    // The hero is the packing one, read off its ring: beside it a task figure,
    // but no block wearing the anchor the count could bring forward.
    const hero = visible(page).getByTestId(`dashboard-trip-${name}`)
    await expect(hero.getByTestId('hero-progress')).toBeVisible()
    await expect(visible(page).getByTestId(`dashboard-tasks-${name}`)).toBeVisible()
    await expect(visible(page).locator('[id^="due-tasks-"]')).toHaveCount(0)

    await page.getByTestId('due-line-tasks').click()
    await expect(page).toHaveURL(/\/tasks$/)
    await expect(visible(page).getByTestId('m25-due')).toContainText('Book the train')
  })
})
