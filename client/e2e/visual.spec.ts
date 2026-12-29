import {
  addInComposer,
  test,
  expect,
  createTripViaWizard,
  openTripView,
  openQuickAdd,
  createControl,
  visiblePage,
  useReducedMotion,
  tripAction,
  openLocalSyncDetail,
} from './fixtures'
import { fillIonic } from './helpers/ionic'
import { setClock, writesLanded } from './helpers/page'
import type { Page } from '@playwright/test'
import { PATH } from './routes'
import { createItem } from './helpers/m9'
import { serveRelease } from './helpers/whatsNew'
import {
  addPrepTask,
  addTripNote,
  addOwnTask,
  openNotes,
  openTasks,
  openThread,
  replyInThread,
} from './helpers/m4'

/**
 * Visual baselines (ADR-013; UI-Test-Spec §3).
 *
 * These are the only cases in the suite that assert *appearance*. Every
 * other case asserts behaviour and is deliberately blind to how the screen
 * looks — which is why the four token PRs before this each had to ship a
 * hand-built screenshot artifact to show what changed.
 *
 * Run by `make visual`, never by `npm run test:e2e`: the `visual-*` projects
 * are excluded from the default run, and the images only mean anything
 * inside the digest-pinned Playwright image both sides use (ADR-013).
 *
 * **Two sources of randomness are removed here rather than masked.**
 * Masking the avatars would blind the baselines to the one component the
 * whole colour step was about; freezing the clock and the id source makes
 * the entire app deterministic instead, and costs nothing in production.
 */

/**
 * A baseline must contain no motion at all, and reduced motion is also how
 * FR-25.2's packed row is removed: on that path the leave hook finishes
 * synchronously instead of waiting for a `transitionend` a screenshot would
 * race.
 */
useReducedMotion(test)

/**
 * Ids are `crypto.randomUUID()`, and `UserAvatar` hashes its seed — the
 * traveler's id — into a palette colour. Left alone, every run paints the
 * avatars differently and every baseline fails on its second execution.
 *
 * **The clock is set, not frozen.** Every baseline starts at one instant,
 * {@link BASELINE_NOW}, through `setClock`: a day counter (*„Day 7"*, *„in 28
 * days"*) or a rendered year then reads the same on every run. It is set
 * with `setSystemTime` and keeps running from there — `setFixedTime`, which
 * stops it, kept a pack from ever reaching the store, so the row never left;
 * a clock that runs from a fixed start is as deterministic for a picture and
 * leaves the write path its timers.
 */
/** The instant every baseline starts at — a Monday morning in Zurich. */
const BASELINE_NOW = '2026-10-05T09:00:00+02:00'

async function freeze(page: Page) {
  await setClock(page, BASELINE_NOW)
  await page.addInitScript(() => {
    // The counter lives in `sessionStorage` rather than in this closure,
    // because `addInitScript` runs again on **every navigation** — a local
    // `let n = 0` restarts there, and the next row created hands back an id
    // an earlier one already has. E2E-VIS-12's three trips are created across
    // navigations, so all three would take the same id and the last one
    // silently overwrite the other two, leaving a dashboard with nothing
    // active on it and no error anywhere.
    const KEY = 'e2e-uuid-counter'
    const uuid = () => {
      const n = Number(sessionStorage.getItem(KEY) ?? '0') + 1
      sessionStorage.setItem(KEY, String(n))
      const hex = n.toString(16).padStart(12, '0')
      return `00000000-0000-4000-8000-${hex}` as `${string}-${string}-${string}-${string}-${string}`
    }
    Object.defineProperty(crypto, 'randomUUID', { value: uuid, configurable: true })
    // A note's stamp (FR-7.13, `domain/stamp.ts`) prints its time of day,
    // and the clock runs from BASELINE_NOW: a case that takes over a minute
    // would print 09:01 where the baseline holds 09:00. Pinned to one
    // instant's rendering, in the caller's own locale and options.
    const timeOf = Date.prototype.toLocaleTimeString
    const pinned = new Date(2026, 0, 1, 9, 0)
    Date.prototype.toLocaleTimeString = function (...args: Parameters<Date['toLocaleTimeString']>) {
      return timeOf.apply(pinned, args)
    }
    // The G-2 sheet prints the browser's storage estimate, and a Chromium
    // derives its quota from the *runner's* free disk: 6,144 MB on one
    // machine and 3,072 MB on the next, for the same bundle. Both numbers
    // then land in a baseline that only one machine can reproduce, and the
    // remainder of the budget decides whether a run goes red — g2-sheet.png
    // fails by 11 pixels for this and nothing else. Removed rather than
    // masked, like the ids above: the pair below renders exactly what the
    // recorded baseline holds, so the line keeps its own rendering in the
    // image and loses only the machine.
    if (navigator.storage) {
      navigator.storage.estimate = () => Promise.resolve({ usage: 104_858, quota: 6_442_555_802 })
    }
  })
}

/** Settled: fonts loaded, so no baseline is taken mid-swap. */
async function settled(page: Page) {
  await page.waitForFunction(() => document.fonts.ready.then(() => true))
}

async function packingList(page: Page, names: string[]) {
  await createTripViaWizard(page, { name: 'Samedan 2026', travelers: ['Andy', 'Mia'] })
  for (const name of names) {
    await openQuickAdd(page)
    await addInComposer(page, name)
    await expect(page.getByTestId(`m4-row-${name}`)).toBeVisible()
  }
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('quick-add-input')).toBeHidden()
  await settled(page)
}

// E2E-VIS-01: the four tab roots, which is where every screen rebuild lands.
for (const [name, path] of [
  ['dashboard', '/tabs/dashboard'],
  ['trips', '/tabs/trips'],
  ['templates', '/tabs/templates'],
  ['items', '/tabs/items'],
] as const) {
  test(`visual: ${name} tab root @local @visual`, async ({ page, seedMode }) => {
    await freeze(page)
    await seedMode({ mode: 'local' })
    await page.goto(path)
    await expect(visiblePage(page)).toBeVisible()
    await settled(page)
    await expect(page).toHaveScreenshot(`tab-${name}.png`)
  })
}

// E2E-VIS-02: M4 with rows — the product's core screen, and the one every
// token decision was judged against.
test('E2E-VIS-02: visual: M4 packing list @local @visual', async ({ page, seedMode }) => {
  await freeze(page)
  await seedMode({ mode: 'local' })
  await packingList(page, ['Zelt', 'Schlafsack', 'Stirnlampe', 'Regenjacke'])
  await expect(page).toHaveScreenshot('m4-list.png')
})

// E2E-VIS-03: the state FR-25.2 creates — some rows gone, the reveal bar up,
// and the same list with the done rows shown dimmed.
test('E2E-VIS-03: visual: M4 with packed rows hidden and revealed @local @visual', async ({
  page,
  seedMode,
}) => {
  await freeze(page)
  await seedMode({ mode: 'local' })
  await packingList(page, ['Zelt', 'Schlafsack', 'Stirnlampe'])

  await page
    .getByTestId('m4-row-Schlafsack')
    .getByTestId('row-check')
    .locator('ion-checkbox')
    .click()
  await expect(page.getByTestId('m4-row-Schlafsack')).toBeHidden()
  // The snackbar is on a timer, so it is dismissed rather than waited out —
  // a baseline that sometimes contains a toast is a baseline that fails at
  // random.
  await page.locator('ion-toast.pack-toast').evaluate((el: HTMLIonToastElement) => el.dismiss())
  await expect(page.locator('ion-toast.pack-toast')).toHaveCount(0)
  await settled(page)
  await expect(page).toHaveScreenshot('m4-done-hidden.png')

  await page.getByTestId('m4-done-bar').click()
  await expect(visiblePage(page).getByTestId('m4-row-Schlafsack')).toBeVisible()
  await settled(page)
  await expect(page).toHaveScreenshot('m4-done-revealed.png')
})

// E2E-VIS-04: the facet sheet — a layer over the list, and the surface the
// G-14 plane rules are most visible on.
test('E2E-VIS-04: visual: M4 filter sheet @local @visual', async ({ page, seedMode }) => {
  await freeze(page)
  await seedMode({ mode: 'local' })
  await packingList(page, ['Zelt', 'Schlafsack'])

  await page.getByTestId('m4-filter').click()
  await expect(page.getByTestId('filter-sheet')).toBeVisible()
  // Ionic paints a pressed button `ion-activated` and clears it on a 150 ms
  // timer after pointer-up (CLEAR_STATE_DEFERS), which the shot sometimes
  // beats: 48×48 px of state tint under the scrim, on the runner in one job
  // and not the other, visible at `threshold: 0`. The class going away is
  // the observable seam; the pointer is parked as well so no hover remains.
  await page.mouse.move(0, 0)
  await expect(page.getByTestId('m4-filter')).not.toHaveClass(/ion-activated/)
  // `md` mode also leaves a ripple disc in the button, removed on Ionic's own
  // timers after the class has gone: the same seam as E2E-VIS-13's.
  await expect(page.getByTestId('m4-filter').locator('.ripple-effect')).toHaveCount(0)
  await settled(page)
  await expect(page).toHaveScreenshot('m4-filter-sheet.png')
})

/** Close the M11 sheet and wait for the overlay to be *gone*, not merely detached. */
async function closeSheet(page: Page) {
  await page.getByTestId('m11-sheet-close').click()
  await expect(page.getByTestId('m11-sheet')).toHaveCount(0)
  await expect(page.locator('ion-modal.show-modal')).toHaveCount(0)
}

/**
 * One M11 state that carries everything the screen decides visually: a card
 * with a graded weight bar (amber at 91 % — an FR-10.3 role colour), a pair
 * with its imbalance line, a carrier avatar, and the unassigned bucket below.
 * The weight is real and arrives through the app's own paths, because a bar
 * with no load grades nothing.
 */
async function containers(page: Page) {
  await page.goto(PATH.items)
  await createItem(page, 'Zelt', { weight: '5000' })

  await createTripViaWizard(page, { name: 'Samedan 2026', travelers: ['Andy', 'Mia'] })

  await openQuickAdd(page)
  await page.getByTestId('quick-add-input').locator('input').fill('Zel')
  await page.getByTestId('quick-add-suggestion').filter({ hasText: 'Zelt' }).click()
  await expect(page.getByTestId('m4-row-Zelt')).toBeVisible()
  await addInComposer(page, 'Schlafsack')
  await expect(page.getByTestId('m4-row-Schlafsack')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('quick-add-input')).toBeHidden()

  await openTripView(page, 'luggage')
  await expect(createControl(page, 'm11-fab')).toBeVisible()
  await expect(visiblePage(page).getByTestId('m4-header')).toHaveCount(0)

  for (const [name, limit] of [
    ['Links', '5.5'],
    ['Rechts', '9'],
  ] as const) {
    await createControl(page, 'm11-fab').click()
    await expect(page.getByTestId('m11-sheet')).toBeVisible()
    await fillIonic(page.getByTestId('m11-name-input'), name)
    await page.getByTestId('m11-name-input').locator('input').press('Enter')
    await expect(page.getByTestId('m11-sheet-name')).toHaveText(name)
    await fillIonic(page.getByTestId('m11-max-input'), limit)
    // The commit seam is blur (G-5).
    await page.getByTestId('m11-max-input').locator('input').press('Tab')
    if (name === 'Links') {
      await page.getByTestId('m11-sheet').getByRole('button', { name: 'Andy', exact: true }).click()
    } else {
      await page
        .getByTestId('m11-sheet')
        .getByRole('button', { name: 'Links', exact: true })
        .click()
    }
    await closeSheet(page)
  }

  // 5 kg of 5.5 kg is 91 % — amber — and against an empty partner it is
  // also the imbalance the pair reports.
  await visiblePage(page).getByTestId('m11-unassigned-row').filter({ hasText: 'Zelt' }).click()
  await expect(page.getByTestId('m11-picker')).toBeVisible()
  await page.getByTestId('m11-picker-option').filter({ hasText: 'Links' }).click()
  await expect(page.getByTestId('m11-picker')).toHaveCount(0)
  await expect(page.locator('ion-modal.show-modal')).toHaveCount(0)
  await settled(page)
}

// E2E-VIS-05: the same list in Tag. One flavour spot-check rather than a
// second copy of every state: the flavour is decided in one token block, so
// one screen that uses brand, done, both planes and the elevation ink is
// enough to notice it moving. Doubling the set would double what a digest
// bump rewrites, for coverage of the same block.
test('E2E-VIS-05: visual: M4 in Tag @local @visual', async ({ page, seedMode }) => {
  await freeze(page)
  await seedMode({ mode: 'local', theme: 'day' })
  await packingList(page, ['Zelt', 'Schlafsack', 'Stirnlampe'])
  await expect(page.locator('html')).toHaveClass(/jitpack-day/)
  await expect(page).toHaveScreenshot('m4-list-day.png')
})

// E2E-VIS-06: M11, the first screen outside M4 to get a baseline. It earns
// one because it renders three things no other baseline does — a load bar
// whose fill carries an FR-10.3 grade colour, the paired/imbalance line, and
// the card list itself — and because the rebuild that introduced them was
// judged on exactly those pixels.
// E2E-VIS-13: M25 — the tasks in their two phases (FR-7.7). The screen
// beside the packing and shopping lists, and the one place where both kinds
// of task and both phases are visible at once: a preparation with the chip
// of its row under *Vor der Reise*, a chore of the trip under *Während der
// Reise*, and the provenance line under each. With FR-7.14: the *Fällig*
// block and the two-line rows; with FR-21.24 the composer closed behind the ＋.
test('E2E-VIS-13: visual: M25 a trip’s tasks @local @visual', async ({ page, seedMode }) => {
  await freeze(page)
  await seedMode({ mode: 'local' })
  await packingList(page, ['Kulturbeutel', 'Zelt'])
  await addPrepTask(page, 'Kulturbeutel', 'Salbe in der Apotheke holen')
  await addOwnTask(page, 'Pflanzen giessen')
  await addOwnTask(page, 'Am Bahnhof die Zugverbindung abklären', 'during')
  await openTasks(page, 'before')
  // FR-7.8: one task carries a tag, so the baseline shows all three kinds of
  // heading — a tag, what came from the packing list, and what has none.
  await visiblePage(page).getByTestId('trip-task-open-Pflanzen giessen').click()
  await page.getByTestId('tag-pick-search').locator('input').fill('Haus')
  await page.getByTestId('tag-pick-create').click()
  await expect(page.locator('ion-modal.show-modal')).toHaveCount(0)
  // FR-7.14: one task due today, so the *Fällig* block on top is in the
  // baseline — the preparation, named there by where it came from.
  await visiblePage(page).getByTestId('trip-task-open-Salbe in der Apotheke holen').click()
  await page.getByTestId('task-sheet').getByTestId('due-chip-today').click()
  await expect(visiblePage(page).getByTestId('m25-due')).toBeVisible()
  await page.getByTestId('task-sheet-close').click()
  await expect(page.locator('ion-modal.show-modal')).toHaveCount(0)
  // Reloaded before the shot: the tag's own snackbar is a transient, and a
  // layout baseline that photographs one is a baseline that moves when the
  // toast's lifetime does. What survives the reload is the grouping, which
  // is what this case is about.
  await writesLanded(page)
  await page.reload()
  await openTasks(page, 'before')
  await settled(page)
  await expect(page).toHaveScreenshot('m25-tasks.png')
})

// E2E-VIS-14: M26 — a trip's notes as threads (FR-7.13). The list: the
// fourth pill current, a titled thread's card with its words, its newest
// reply and its count, and an untitled one named by its first line — the two
// ways a thread is named, side by side. Then the titled thread's own view:
// its first note as a card with the code as a chip, the replies top to
// bottom, and the reply field fixed at the bottom.
test('E2E-VIS-14: visual: M26 a trip’s notes @local @visual', async ({ page, seedMode }) => {
  await freeze(page)
  await seedMode({ mode: 'local' })
  await packingList(page, ['Zelt'])
  await addTripNote(page, 'Pizzakurier 044 555 01 00\nab 18 Uhr')
  await addTripNote(page, 'Code 4711, links neben der Haustür', 'Schlüsselbox')
  await openThread(page, 'Schlüsselbox')
  for (const reply of ['Klemmt etwas, fest drücken', 'Parkplatz ist Nr. 12']) {
    await replyInThread(page, reply)
  }
  await writesLanded(page)
  // Reloaded before the shots, so what is photographed is the thread as
  // stored — not the optimistic writes — and no snackbar is in a baseline.
  await page.reload()
  const thread = visiblePage(page).getByTestId('m26-thread')
  await expect(thread.getByTestId(/^note-entry-words-/)).toHaveCount(3)
  await settled(page)
  await expect(page).toHaveScreenshot('m26-thread.png')

  await page.getByTestId('header-back').click()
  const notes = await openNotes(page)
  await expect(notes.getByTestId('note-thread-name')).toHaveCount(2)
  // The back button just pressed is the one M26 shows, and its press outlives
  // the navigation: `md` mode leaves a `.ripple-effect` disc in the button's
  // shadow root and removes it on Ionic's own timers (fade-out after 325 ms,
  // gone 200 ms later). A fast machine's shot catches the disc; CI, a step
  // slower, does not — 1700 px of difference. The disc leaving is the seam,
  // as `ion-activated` is for M4's filter sheet above; the pointer is parked
  // mid-page, since (0, 0) is this button's corner.
  const back = page.getByTestId('header-back')
  await page.mouse.move(195, 600)
  await expect(back).not.toHaveClass(/ion-activated/)
  await expect(back.locator('.ripple-effect')).toHaveCount(0)
  await settled(page)
  await expect(page).toHaveScreenshot('m26-notes.png')
})

test('E2E-VIS-06: visual: M11 container list @local @visual', async ({ page, seedMode }) => {
  await freeze(page)
  await seedMode({ mode: 'local' })
  await containers(page)
  await expect(page).toHaveScreenshot('m11-list.png')
})

// E2E-VIS-07: the container sheet. The M4 filter sheet already baselines the
// *plane*, so this is not a second copy of it: the sheet is the M5 grammar
// applied to a container, and the load line and pairing chips inside it exist
// on no other surface.
test('E2E-VIS-07: visual: M11 container sheet @local @visual', async ({ page, seedMode }) => {
  await freeze(page)
  await seedMode({ mode: 'local' })
  await containers(page)

  await visiblePage(page).getByTestId('m11-container-card').filter({ hasText: 'Links' }).click()
  await expect(page.getByTestId('m11-sheet')).toBeVisible()
  await expect(page.getByTestId('m11-sheet-load')).toBeVisible()
  await settled(page)
  await expect(page).toHaveScreenshot('m11-sheet.png')
})

/*
 * E2E-VIS-08: the G-2 detail sheet. It is the one surface reachable from
 * every screen in every mode, and it was covered by no baseline at all —
 * which is how its state glyph came to sit half a line above its title
 * without anything going red. E2E-G2-08 guards that one measurement; this
 * guards the rest of the header, the state line and the sheet's own plane.
 */
test('E2E-G2-08, E2E-VIS-08: visual: G-2 sync detail sheet @local @visual', async ({
  page,
  seedMode,
}) => {
  await freeze(page)
  await seedMode({ mode: 'local' })
  await page.goto(PATH.trips)
  await expect(visiblePage(page)).toBeVisible()

  await openLocalSyncDetail(page)
  // The storage block resolves asynchronously; baselining before it lands
  // would bake in whichever of its two states won the race.
  await expect(page.getByTestId('sync-detail-storage')).toBeVisible()
  await settled(page)
  await expect(page).toHaveScreenshot('g2-sheet.png')
})

/**
 * E2E-VIS-09: M16, the series and destination profile.
 *
 * FR-13.3's checklist input can render at **width 0**, because Ionic gives
 * `ion-select` `width: 100%` and as a flex item that is a basis of the whole
 * row. That is the class of defect a baseline exists for: every assertion
 * passes, the element is in the DOM with the right computed flex and height,
 * and only the pixel says the box is empty (invariant 9b, G-14).
 *
 * The row is deliberately in frame *with content on both sides* — a select
 * carrying a value and an input carrying text — because an empty row of the
 * same geometry would not show the collapse coming back.
 */
test('E2E-VIS-09: visual: M16 series profile @local @visual', async ({ page, seedMode }) => {
  await freeze(page)
  await seedMode({ mode: 'local' })
  await createTripViaWizard(page, { name: 'Elba 2026', series: 'Elba' })

  await page.goto(PATH.trips)
  await visiblePage(page).getByTestId('series-header-Elba').click()
  await expect(page.getByTestId('header-title')).toHaveText('Elba')

  // The FR-13.3 editor with something in it: the select beside the input is
  // the geometry the baseline is here for.
  await visiblePage(page).getByTestId('m16-notes').locator('textarea').fill('Fähre ab Piombino')
  await visiblePage(page).getByTestId('m16-checklist-input').locator('input').fill('Reisepässe')
  await visiblePage(page).getByTestId('m16-checklist-add').click()
  await expect(visiblePage(page).getByTestId('m16-checklist-row')).toHaveCount(1)

  // Where the page sits at capture time is not part of the screen's state:
  // `fill()` focuses a field, and the browser scrolls a focused field into
  // view on its own schedule, so a baseline recorded 102px down can meet a
  // run that stayed at the top (a 6 % diff on a docs-only commit). Blur
  // first, then put the scroller back, so the shot is of the top of the
  // screen every time rather than of whichever scroll won.
  await visiblePage(page)
    .locator('ion-content')
    .evaluate(async (el) => {
      ;(document.activeElement as HTMLElement | null)?.blur()
      const ionContent = el as unknown as { getScrollElement(): Promise<HTMLElement> }
      ;(await ionContent.getScrollElement()).scrollTop = 0
    })
  // The pointer still rests where the add button was; once the scroller is
  // back at the top, a row lands under it and wears Ionic's hover tint, so
  // it is parked off the content.
  await page.mouse.move(0, 0)

  await settled(page)
  await expect(page).toHaveScreenshot('m16-series.png')
})

// E2E-VIS-10: M1 with a trip on it. The four tab-root baselines are all
// *empty* states, so this is the picture with data of the screen every rebuild
// lands on — and the hero card (FR-21.13) is precisely the thing an empty
// dashboard cannot show.
test('E2E-VIS-10: visual: M1 with the hero card @local @visual', async ({ page, seedMode }) => {
  await freeze(page)
  await seedMode({ mode: 'local' })
  await packingList(page, ['Zelt', 'Schlafsack', 'Stirnlampe', 'Regenjacke'])
  // M1 lists what is *active*, and a trip out of the wizard is planned —
  // which is why the four tab-root baselines all show empty states.
  await tripAction(page, 'start')
  await page.goto(PATH.dashboard)
  await expect(page.getByTestId('hero-name')).toBeVisible()
  await settled(page)
  await expect(page).toHaveScreenshot('m1-hero.png')
})

// E2E-VIS-12: M1's other cards (FR-21.28, G-14) — the blocks under the hero,
// a following trip and the planned lookahead. That is where the screen can
// keep Ionic's card: another radius, another shadow and an inset of its own,
// which no stylesheet gate can see because it is not our stylesheet.
test('E2E-VIS-12: visual: M1 below the hero @local @visual', async ({ page, seedMode }) => {
  await freeze(page)
  await seedMode({ mode: 'local' })
  // Every trip carries a departure date: which one is the hero is
  // `byDepartureSoonestFirst`, and a dateless pair orders by nothing — the
  // trap E2E-M1-09 describes. The hero's trip has not left at BASELINE_NOW:
  // a trip on its days takes its cards into the hero (FR-7.10), and this
  // shot is of the cards below it.
  await createTripViaWizard(page, {
    name: 'Samedan 2026',
    startDate: '2026-10-20',
    travelers: ['Andy', 'Mia'],
  })
  for (const name of ['Zelt', 'Schlafsack']) {
    await openQuickAdd(page)
    await addInComposer(page, name)
    await expect(page.getByTestId(`m4-row-${name}`)).toBeVisible()
  }
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('quick-add-input')).toBeHidden()
  await tripAction(page, 'start')

  // A second *active* trip, so the list card under the hero is in the shot,
  // and a third left planned for the lookahead section below it.
  await createTripViaWizard(page, { name: 'Elba', startDate: '2026-11-02' })
  await tripAction(page, 'start')
  await createTripViaWizard(page, { name: 'Lofoten', startDate: '2027-05-01' })

  await page.goto(PATH.dashboard)
  await expect(visiblePage(page).getByTestId('dashboard-planned')).toBeVisible()
  await expect(visiblePage(page).getByTestId('dashboard-trip-Elba')).toBeVisible()
  await settled(page)
  await expect(page).toHaveScreenshot('m1-below-hero.png')
})

// E2E-VIS-11: M2 with the trip you are on at its head (FR-21.15). The `trips`
// tab-root baseline is an *empty* state, so the segment that carries the hero
// had no picture of itself — and the card is the one thing on that screen a
// stylesheet cannot be read for: it is a card inside a list of cards, which
// is exactly the collision G-14 exists for (invariant 9b).
test('E2E-VIS-11: visual: M2 with the hero card @local @visual', async ({ page, seedMode }) => {
  await freeze(page)
  await seedMode({ mode: 'local' })
  await createTripViaWizard(page, {
    name: 'Samedan Sommer',
    series: 'Samedan',
    startDate: '2026-07-10',
    travelers: ['Andy', 'Sia'],
  })
  // With rows on it, and one of them packed: a hero whose ring reads 0/0 is
  // a picture of the card and not of what the card says.
  await openQuickAdd(page)
  for (const name of ['Zelt', 'Schlafsack', 'Stirnlampe']) {
    await addInComposer(page, name)
    await expect(page.getByTestId(`m4-row-${name}`)).toBeVisible()
  }
  await page.keyboard.press('Escape')
  await visiblePage(page)
    .getByTestId('m4-row-Zelt')
    .getByTestId('row-check')
    .locator('ion-checkbox')
    .click()
  await expect(visiblePage(page).getByTestId('m4-row-Zelt')).toHaveCount(0)
  await tripAction(page, 'start')
  // A second trip in the same series, departing later, so the baseline shows
  // the hero *and* the group it was lifted out of — the two planes side by
  // side, which is the collision a stylesheet cannot be read for.
  await createTripViaWizard(page, {
    name: 'Samedan Herbst',
    series: 'Samedan',
    startDate: '2026-10-01',
  })
  await tripAction(page, 'start')

  await page.goto(`${PATH.trips}?status=active`)
  await expect(visiblePage(page).getByTestId('trip-hero-Samedan Sommer')).toBeVisible()
  await settled(page)
  await expect(page).toHaveScreenshot('m2-hero.png')
})

// E2E-VIS-17: M1's hero once the packing is finished (FR-7.10, ADR-074) — the
// phase in the date line, no ring, and the two blocks with a row each. The
// trip is undated on purpose: the day counter reads the wall clock, and a
// baseline that says *„in 3 Tagen"* is a baseline that goes stale by itself.
test('E2E-VIS-17: visual: M1 hero after the packing @local @visual @shopping', async ({
  page,
  seedMode,
}) => {
  await freeze(page)
  await seedMode({ mode: 'local' })
  await packingList(page, ['Zelt', 'Schlafsack'])
  await tripAction(page, 'start')
  await tripAction(page, 'closePacking')
  await page.getByTestId('m4-close-sheet-confirm').click()
  await expect(page.getByTestId('m4-close-sheet')).toHaveCount(0)
  await writesLanded(page)

  await page.goto(PATH.dashboard)
  const tasks = page.getByTestId('dashboard-tasks-Samedan 2026')
  await tasks.getByTestId('dashboard-tasks-Samedan 2026-add-input').fill('Post nachsenden')
  await tasks.getByTestId('dashboard-tasks-Samedan 2026-add-submit').click()
  const shop = page.getByTestId('dashboard-shopping-Samedan 2026')
  await shop.getByTestId('dashboard-shopping-Samedan 2026-add-input').fill('Blasenpflaster')
  await shop.getByTestId('dashboard-shopping-Samedan 2026-add-submit').click()
  await expect(tasks.getByTestId('dashboard-tasks-Samedan 2026-row')).toHaveCount(1)
  await expect(shop.getByTestId('dash-shop-row')).toHaveCount(1)
  // The two confirmations are toasts and lapse by themselves; a baseline taken
  // under them would photograph how far along their timers were.
  await expect(page.locator('ion-toast')).toHaveCount(0)
  await settled(page)
  await expect(page).toHaveScreenshot('m1-hero-packed.png')
})

/**
 * Grow the viewport until the screen has nothing left to scroll, so one
 * picture holds every section of it.
 *
 * `fullPage` cannot do this: Ionic scrolls inside `ion-content`, not the
 * document, so the document is exactly one viewport tall and a full-page
 * shot is the same picture as a plain one. Measured rather than fixed, and
 * checked afterwards — a scroller still holding a remainder is a shot that
 * silently lost its bottom.
 */
async function wholeScreen(page: Page) {
  const scroller = () =>
    visiblePage(page)
      .locator('ion-content')
      .evaluate(async (el) => {
        ;(document.activeElement as HTMLElement | null)?.blur()
        const ionContent = el as unknown as { getScrollElement(): Promise<HTMLElement> }
        const s = await ionContent.getScrollElement()
        s.scrollTop = 0
        return s.scrollHeight - s.clientHeight
      })
  const viewport = page.viewportSize()!
  await page.setViewportSize({ ...viewport, height: viewport.height + (await scroller()) })
  await expect.poll(scroller).toBe(0)
  // Parked off the content, so no row wears Ionic's hover tint.
  await page.mouse.move(0, 0)
}

// E2E-VIS-15: M10 on a saved item — the existing-item block with its section
// hints, and the delete card last with its usage count and outcome sentence
// (FR-24.3). An unreferenced item in Local Mode, so the sentence is the
// *removed for good* form and reads the same on every run.
test('E2E-VIS-15: visual: M10 item editor @local @visual', async ({ page, seedMode }) => {
  await freeze(page)
  await seedMode({ mode: 'local' })
  await page.goto(PATH.items)
  await createItem(page, 'Zelt', { tags: ['Camping'], weight: '2400' })
  await expect(visiblePage(page).getByTestId('m10-delete-outlook')).toBeVisible()
  await wholeScreen(page)
  await settled(page)
  await expect(page).toHaveScreenshot('m10-editor.png')
})

// E2E-VIS-16: M17 as Local Mode shows it — every section the mode renders,
// down to *About*, and none of the server's (G-8). The screen is a stack of
// G-14 cards and lists, so its look is set by the tokens alone.
test('E2E-VIS-16: visual: M17 settings in Local Mode @local @visual', async ({
  page,
  seedMode,
}) => {
  await freeze(page)
  await seedMode({ mode: 'local' })
  // Whether the build under test has a version and news to list is not this picture's subject.
  await serveRelease(page, 'dev')
  await page.goto(PATH.settings)
  await expect(visiblePage(page).getByTestId('settings-section-about')).toBeVisible()
  await wholeScreen(page)
  await settled(page)
  // The one line masked rather than pinned: it is `git describe` of the
  // build, so it names a different commit on every run, and the build stamps
  // it into the bundle before any init script could reach it.
  await expect(page).toHaveScreenshot('m17-settings.png', {
    mask: [visiblePage(page).getByTestId('settings-app-version')],
  })
})
