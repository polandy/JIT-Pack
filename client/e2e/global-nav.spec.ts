import { readFile } from 'node:fs/promises'

import {
  chooseBarEntry,
  addInComposer,
  test,
  expect,
  createTripViaWizard,
  expectTripOpen,
  openTripFromList,
  openTripView,
  openQuickAdd,
  tripAction,
  expectTripActionOffered,
  visiblePage,
  setClock,
  openLocalSyncDetail,
  pageSettled,
  SUBPIXEL_NOISE_PX,
} from './fixtures'
import type { Page } from '@playwright/test'
import { PATH } from './routes'
import { holdAnimations, releaseAnimations, SLIDING } from './helpers/heldAnimation'
import { navigateWhileWriting } from './helpers/navigation'
import { backToInventory, createItem, openViewSheet } from './helpers/m9'
import { addOwnTask, addTripNote, openTasks, openThread } from './helpers/m4'
import { openListComposer } from './helpers/composer'
import { createExcursion, openExcursions } from './helpers/m27'

/**
 * Global navigation and the app bar (UI-Test-Spec §3: G-1, G-9, G-12).
 *
 * These exist because every one of them broke in a way the per-screen
 * suites could not see: the URL changed while the previous screen stayed
 * on the display, `‹ back` left the packing list showing, and one
 * screen's search icon went on filtering that screen after the user had
 * left it. A green M3 and M4 unit said nothing about any of it.
 *
 * The shape of every assertion is therefore the same and is the point:
 * **assert what is rendered, never only the URL.** A route change that
 * does not repaint is precisely the class of defect being guarded.
 */

const TRIP = { name: 'Samedan Sommer', endDate: '2026-12-31' }

/** A home indicator's height, set through Ionic's variable because a headless browser reports none. */
const SAFE_AREA_BOTTOM = 34

async function setSafeAreaBottom(page: Page) {
  await page.evaluate(
    (px) => document.documentElement.style.setProperty('--ion-safe-area-bottom', `${px}px`),
    SAFE_AREA_BOTTOM,
  )
}

/** Frames between two quick taps: before a page change is drawn, in the middle of it, and about where it ends. */
const TAP_PACES = [1, 6, 11, 17]
/** Frames without any page coming or going, after which no page change is left. */
const QUIET_FRAMES = 30
/** What each view's page is known by. */
const VIEW_PAGE = { packing: 'm4-header', tasks: 'm25-page', notes: 'm26-page' } as const

/** Taps the trip's views, or the browser's Back, `frames` apart inside the page; returns once the outlet has come to rest. */
async function tapViewsQuickly(page: Page, views: readonly string[], frames: number) {
  await page.evaluate(
    async ({ views, frames, quiet }) => {
      const pass = async (count: number) => {
        for (let n = 0; n < count; n += 1) await new Promise(requestAnimationFrame)
      }
      let moved = true
      new MutationObserver(() => (moved = true)).observe(
        document.querySelector('ion-router-outlet')!,
        { childList: true, subtree: true, attributeFilter: ['class'] },
      )
      for (const view of views) {
        if (view === 'Back') history.back()
        else {
          const tile = () =>
            document.querySelector<HTMLElement>(`[data-testid="trip-view-${view}"]`)
          // The tiles go for a frame or two when the screen is built again; nobody taps one that is not there.
          while (!tile()) await pass(1)
          tile()!.click()
        }
        await pass(frames)
      }
      while (moved) {
        moved = false
        await pass(quiet)
      }
    },
    { views, frames, quiet: QUIET_FRAMES },
  )
}

const DESKTOP = { width: 1100, height: 900 }
const MOBILE = { width: 400, height: 860 }
const TABLET = { width: 744, height: 1133 } // iPad mini portrait, logical points

/**
 * An element, but only where it sits on a screen the user can see.
 *
 * A locator rather than a read, deliberately: `expect` retries this while
 * Ionic finishes its transition, where a one-shot read would assert
 * against whichever frame it happened to catch — the timing dependency
 * the project forbids anywhere in its suites.
 */
function onVisibleScreen(page: Page, testid: string) {
  return visiblePage(page).getByTestId(testid)
}

/**
 * The *path* the app settled on, never the whole URL.
 *
 * `toHaveURL(/\/tabs\/trips$/)` also matches a URL whose **query** ends
 * that way — and a route can carry `?from=/tabs/trips`, so E2E-G9-12 would
 * pass against a build that never left the page it came from.
 * A predicate keeps Playwright's retry while comparing the one part that
 * identifies the screen.
 */
function atPath(page: Page, path: string) {
  return expect(page).toHaveURL((url) => url.pathname === path)
}

/**
 * Close the bar's ⋮ the way a reader does — through its own *Cancel*.
 *
 * Not `Escape`: Ionic ignores a key until the sheet has finished presenting,
 * and a case that has only waited for an entry to render has waited for the
 * markup rather than for the overlay. On a loaded CI shard the key went
 * nowhere and the sheet outlived the assertion after it (E2E-G12-07, twice).
 * A click waits for the button to be actionable, which is that same moment
 * stated as a state instead of hoped for.
 */
async function dismissMenu(page: Page) {
  const sheet = page.locator('ion-action-sheet')
  await sheet.getByRole('button', { name: 'Cancel' }).click()
  await expect(sheet).toHaveCount(0)
}

/**
 * Every page the outlet is currently showing. Ionic marks the ones it has
 * stacked away with `ion-page-hidden`, so a healthy outlet shows exactly
 * one and a leaked stack shows more — which is the only way to see the
 * ADR-012 defect from outside, since the URL is right either way.
 */
/** The phone the view bar is laid out for (ADR-111): the Pixel 9 Pro, in CSS pixels. */
const PIXEL_9_PRO = { width: 410, height: 914 }

/** The narrowest phone the view bar still keeps every tile in view at (ADR-111). */
const NARROW_PHONE_WIDTH = 360

const ANCHOR_RUN = ['trips', 'templates', 'items', 'trips', 'dashboard', 'trips'] as const

function visiblePages(page: Page) {
  return visiblePage(page)
}

test.describe('Global navigation @local @g9 @g1 @g12', () => {
  test.beforeEach(async ({ seedMode }) => {
    await seedMode({ mode: 'local' })
  })

  // E2E-G9-09 (G-9): the desktop rail. The regression it guards leaves the
  // outgoing screen painted while the URL has already moved on.
  test('E2E-G9-09: the desktop rail navigates, and the target screen is the one rendered @smoke', async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP)
    await page.goto(PATH.dashboard)
    await expect(page.getByTestId('rail-trips')).toBeVisible()

    await page.getByTestId('rail-trips').click()

    await expect(page).toHaveURL(/\/tabs\/trips$/)
    await expect(onVisibleScreen(page, 'trips-new')).toBeVisible()
  })

  /**
   * E2E-G9-17 (G-9/ADR-012): an anchor switch survives being interrupted
   * by the next one.
   *
   * A plain `<router-link>` anchor makes every switch a **push** — and a
   * push interrupted mid-transition leaves both pages live. Measured:
   * tapping items → trips → templates → items → trips without waiting leaves
   * M7's page at z-index 101 over M2's at 100, while the URL says
   * `/tabs/trips`; every tap on the screen the user is looking at goes to
   * the one two anchors ago. Waiting for each transition hides it
   * completely, which is why E2E-G9-09 and E2E-G1-01 — one settled switch
   * each — could not see it.
   *
   * The case therefore taps as a person does, without waiting, and asserts
   * a **settled** outcome afterwards: the number of pages the outlet is
   * showing. Not a race — the count is read once the URL has arrived, and
   * an interrupted push leaves its extra page there for good.
   */
  test('E2E-G9-17: switching anchors on the rail leaves one page in the outlet', async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP)
    await page.goto(PATH.items)
    await expect(visiblePages(page)).toHaveCount(1)

    // No settling between taps — that is the case. `noWaitAfter` keeps
    // Playwright from doing the waiting the user does not do either.
    for (const anchor of ANCHOR_RUN) {
      await page.getByTestId(`rail-${anchor}`).click({ noWaitAfter: true })
      await page.waitForFunction((a) => location.pathname === `/tabs/${a}`, anchor)
    }
    await expect(page).toHaveURL(/\/tabs\/trips$/)
    await expect(visiblePages(page)).toHaveCount(1)

    // The positive signal the count stands against: the screen the URL
    // names is not merely alone, it still answers a tap. With a leaked page
    // this click is intercepted by a page two anchors old.
    await chooseBarEntry(page, 'm2-spreadsheet-import')
    await expect(page).toHaveURL(/\/import(\?|$)/)
  })

  // E2E-G1-06 (G-1): the same rule on the other side of the breakpoint.
  // One rule expressed in two templates needs two cases — the bar and the
  // rail render from one anchor list but navigate through their own markup.
  test('E2E-G1-06: switching anchors on the tab bar leaves one page in the outlet', async ({
    page,
  }) => {
    await page.setViewportSize(MOBILE)
    await page.goto(PATH.items)
    await expect(visiblePages(page)).toHaveCount(1)

    for (const anchor of ANCHOR_RUN) {
      await page.getByTestId(`tab-${anchor}`).click({ noWaitAfter: true })
      await page.waitForFunction((a) => location.pathname === `/tabs/${a}`, anchor)
    }
    await expect(page).toHaveURL(/\/tabs\/trips$/)
    await expect(visiblePages(page)).toHaveCount(1)

    await chooseBarEntry(page, 'm2-spreadsheet-import')
    await expect(page).toHaveURL(/\/import(\?|$)/)
  })

  // E2E-G1-01 (G-1): below the breakpoint the same four anchors are the
  // bottom bar. Mobile had no way between them at all.
  test('E2E-G1-01: the mobile tab bar carries the four anchors and navigates @smoke', async ({
    page,
  }) => {
    await page.setViewportSize(MOBILE)
    await page.goto(PATH.dashboard)

    await expect(page.getByTestId('rail-trips')).toBeHidden()
    for (const anchor of ['dashboard', 'trips', 'templates', 'items']) {
      await expect(page.getByTestId(`tab-${anchor}`)).toBeVisible()
    }

    await page.getByTestId('tab-items').click()
    await expect(page).toHaveURL(/\/tabs\/items$/)
    await expect(page.getByTestId('tab-items')).toBeVisible()
  })

  /*
   * E2E-G1-02 (G-1, ADR-116): no screen inside a trip shows the tab bar, nor
   * does the wizard — so every one of them owes a way out, taken here from a
   * cold start on its own address.
   */
  test('E2E-G1-02: the tab bar hides on every trip view and the wizard, and nowhere else @shopping @planner @meals', async ({
    page,
  }) => {
    test.slow()
    await page.setViewportSize(MOBILE)
    const trip = await createTripViaWizard(page, TRIP)
    await openExcursions(page)
    await createExcursion(page, { name: 'Muottas Muragl' })
    const excursion = new URL(page.url()).pathname
    await page.goto(trip)
    await addTripNote(page, 'Der Schlüssel liegt beim Nachbarn', 'Schlüsselbox')
    await openThread(page, 'Schlüsselbox')
    await expect(page).toHaveURL(/\/notes\/[^/]+$/)
    const thread = new URL(page.url()).pathname

    const live = visiblePage(page)
    const bar = page.locator('nav.tab-bar')
    const back = page.getByTestId('header-back')
    const m4 = { path: trip, shows: 'm4-header' }
    const m2 = { path: PATH.trips, shows: 'trips-filter-planned' }
    const screens = [
      { path: trip, parent: m2 },
      ...[
        'excursions',
        'shopping',
        'tasks',
        'notes',
        'ideas',
        'dayplan',
        'meals',
        'containers',
        'analytics',
        'edit',
        'clone',
        'review',
        'template',
        'members',
        'conflicts',
      ].map((view) => ({ path: `${trip}/${view}`, parent: m4 })),
      { path: excursion, parent: { path: `${trip}/excursions`, shows: 'm27-page' } },
      { path: thread, parent: { path: `${trip}/notes`, shows: 'm26-page' } },
      { path: PATH.newTrip, parent: m2 },
    ]

    for (const { path, parent } of screens) {
      await test.step(path.replace(trip, '/trips/:tripId'), async () => {
        await page.goto(path)
        // The bar's back first: an absent tab bar means nothing before the frame stands.
        await expect(back).toBeVisible()
        await expect(bar).toHaveCount(0)
        await back.click()
        await expect(live.getByTestId(parent.shows)).toBeVisible()
        expect(new URL(page.url()).pathname).toBe(parent.path)
        // Out of the trip the bar is back at once, not only after a reload.
        if (parent === m2) await expect(bar).toBeVisible()
      })
    }

    for (const path of [PATH.dashboard, PATH.trips, PATH.templates, PATH.items, PATH.settings]) {
      await page.goto(path)
      await expect(bar).toBeVisible()
    }
  })

  // E2E-G1-08 (G-1, FR-9.4): with no bar to stand on, a bottom toast still clears the device's edge.
  test('E2E-G1-08: a bottom toast on a trip view stands on screen and above the safe area', async ({
    page,
  }) => {
    await page.setViewportSize(MOBILE)
    await createTripViaWizard(page, TRIP)
    await openExcursions(page)
    await setSafeAreaBottom(page)
    await createExcursion(page, { name: 'Muottas Muragl' })

    const toast = page.locator('ion-toast')
    await expect(toast).toHaveAttribute('data-presented', 'true')
    await expect(page.locator('nav.tab-bar')).toHaveCount(0)
    const box = await toast.evaluate((el) => {
      const rect = el.shadowRoot!.querySelector('.toast-wrapper')!.getBoundingClientRect()
      return { top: rect.top, bottom: rect.bottom, height: rect.height, screen: innerHeight }
    })
    expect(box.height).toBeGreaterThan(0)
    expect(box.top).toBeGreaterThan(box.screen / 2)
    expect(box.bottom).toBeLessThanOrEqual(box.screen - SAFE_AREA_BOTTOM + SUBPIXEL_NOISE_PX)
  })

  /*
   * E2E-G1-09 (G-1, ADR-116): the bar carried the bottom safe area; without it
   * the FAB, the thread's composer, the selection bar, the wizard's footer and a
   * page's end carry it themselves, and no strip is left empty under a footer.
   */
  test('E2E-G1-09: without a tab bar the foot of the screen keeps clear of the safe area', async ({
    page,
  }) => {
    const height = 600
    await page.setViewportSize({ width: MOBILE.width, height })
    const trip = await createTripViaWizard(page, TRIP)
    await addOwnTask(page, 'Wasser abstellen')
    await addTripNote(page, 'Der Schlüssel liegt beim Nachbarn', 'Schlüsselbox')
    const floor = height - SAFE_AREA_BOTTOM + SUBPIXEL_NOISE_PX
    const live = visiblePage(page)

    await page.goto(`${trip}/excursions`)
    await expect(live.getByTestId('m27-page')).toBeVisible()
    await setSafeAreaBottom(page)
    const fab = live.getByTestId('m27-fab')
    await expect
      .poll(async () => fab.evaluate((el) => el.getBoundingClientRect().bottom))
      .toBeLessThanOrEqual(floor)

    const before = await openTasks(page, 'before')
    await pageSettled(page)
    await before.getByTestId('trip-task-open-Wasser abstellen').click({ button: 'right' })
    const selection = await live.getByTestId('m25-bulkbar').boundingBox()
    expect(selection!.y).toBeGreaterThan(height / 2)
    expect(selection!.y + selection!.height).toBeLessThanOrEqual(floor)

    await openTripView(page, 'notes')
    await openThread(page, 'Schlüsselbox')
    await pageSettled(page)
    const composer = await live.getByTestId('note-thread-composer').evaluate((el) => ({
      bottom: el.getBoundingClientRect().bottom,
      send: el.querySelector('ion-button')!.getBoundingClientRect().bottom,
    }))
    expect(composer.send).toBeLessThanOrEqual(floor)
    expect(Math.abs(composer.bottom - height)).toBeLessThanOrEqual(SUBPIXEL_NOISE_PX)

    await page.goto(PATH.newTrip)
    await expect(page.getByTestId('wizard-step-1')).toBeVisible()
    await setSafeAreaBottom(page)
    const footer = await page.getByTestId('wizard-footer').evaluate((el) => ({
      bottom: el.getBoundingClientRect().bottom,
      next: el.querySelector('ion-button')!.getBoundingClientRect().bottom,
    }))
    expect(footer.next).toBeLessThanOrEqual(floor)
    expect(Math.abs(footer.bottom - height)).toBeLessThanOrEqual(SUBPIXEL_NOISE_PX)

    await page.goto(`${trip}/edit`)
    await expect(live.getByTestId('trip-edit-name')).toBeVisible()
    await setSafeAreaBottom(page)
    const end = await live.locator('ion-content').evaluate(async (el) => {
      const content = el as HTMLElement & {
        getScrollElement: () => Promise<HTMLElement>
        scrollToBottom: (ms: number) => Promise<void>
      }
      await content.scrollToBottom(0)
      const scroller = await content.getScrollElement()
      return {
        scrolled: scroller.scrollTop,
        last: Math.max(...[...el.children].map((child) => child.getBoundingClientRect().bottom)),
      }
    })
    expect(end.scrolled).toBeGreaterThan(0)
    expect(end.last).toBeLessThanOrEqual(floor)
  })

  // E2E-G9-10 (ADR-011): back is the way out of a drill-down, so it has
  // to *land*. It moved the URL and left the packing list on screen.
  test('E2E-G9-10: back from the packing list renders the trip list', async ({ page }) => {
    await page.setViewportSize(DESKTOP)
    await createTripViaWizard(page, TRIP)

    await page.getByTestId('header-back').click()

    await expect(page).toHaveURL(/\/tabs\/trips$/)
    await expect(onVisibleScreen(page, 'trips-new')).toBeVisible()
    // Nothing of the screen just left may still be on the bar (G-12).
    await expect(page.getByTestId('m4-search')).toHaveCount(0)
    await expect(page.getByTestId('m4-filter')).toHaveCount(0)
  })

  // E2E-G9-11 (G-12, ADR-011): M11 is reached from the packing list's
  // app-bar cluster and left by back. The M11 unit exercises the screen;
  // this owns getting *to* and *from* it — the class of defect the working
  // agreement added this file for, after four navigation bugs that both
  // green screen suites had missed.
  test('E2E-G9-11: the luggage button reaches the containers and back returns', async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP)
    await createTripViaWizard(page, TRIP)

    await openTripView(page, 'luggage')
    await expect(onVisibleScreen(page, 'm11-fab')).toBeVisible()
    // The bar belongs to the screen now shown, not the one that left (G-12).
    await expect(page.getByTestId('m4-search')).toHaveCount(0)
    await expect(page.getByTestId('m4-filter')).toHaveCount(0)

    // The head switches with the screen too (G-9, ADR-050): the registry is
    // keyed per path, and a stale entry would leave M11's name standing on
    // the packing list after back. M11's second line names the trip it
    // belongs to.
    await expect(page.getByTestId('header-title')).toHaveText('Luggage')
    await expect(page.getByTestId('header-meta')).toHaveText(TRIP.name)

    await page.getByTestId('header-back').click()
    await expect(onVisibleScreen(page, 'm4-fab')).toBeVisible()
    await expect(page.getByTestId('m11-fab')).toHaveCount(0)
    // …and the head comes back with it, rather than leaving the page unnamed.
    await expect(page.getByTestId('header-title')).toHaveText('Packing list')
    await expect(page.getByTestId('header-meta')).toHaveText(TRIP.name)
  })

  // E2E-G12-01 (G-12, FR-25.11k): the magnifier searches the screen the
  // user is on, never the one they have left.
  test('E2E-G12-01: the magnifier searches the current screen', async ({ page }) => {
    await page.setViewportSize(DESKTOP)
    await createTripViaWizard(page, TRIP)
    await page.getByTestId('header-back').click()
    await expect(onVisibleScreen(page, 'trips-new')).toBeVisible()

    // The wizard leaves a *planning* trip, and the list opens on Active.
    await page.getByTestId('trips-filter-planned').click()
    await expect(page.getByTestId('trip-row-Samedan Sommer')).toBeVisible()

    await page.getByTestId('search').click()
    const field = onVisibleScreen(page, 'trips-search-input')
    await expect(field).toBeVisible()

    await field.fill('Samedan')
    await expect(page.getByTestId('trip-row-Samedan Sommer')).toBeVisible()

    await field.fill('Kajakwoche')
    await expect(page.getByTestId('trip-row-Samedan Sommer')).toHaveCount(0)
  })

  // E2E-G12-10 (G-12): "/" reaches the search of the screen being looked at.
  // Ionic keeps the screens left behind mounted, so the tabs are switched in
  // the app, never by a reload.
  test('E2E-G12-10: "/" opens the search of the screen on view, and no other', async ({ page }) => {
    await page.setViewportSize(DESKTOP)
    await page.goto(PATH.items)
    await createItem(page, 'Zelt', { tags: ['Camping'] })
    await backToInventory(page)

    // M9's field is always there: the key only has to focus it.
    const inventory = onVisibleScreen(page, 'items-search-input')
    await expect(inventory).not.toBeFocused()
    await page.keyboard.press('/')
    await expect(inventory).toBeFocused()
    await expect(inventory).toHaveValue('')
    // Inside a field the key is a character like any other.
    await page.keyboard.press('/')
    await expect(inventory).toHaveValue('/')
    await inventory.blur()

    await page.getByTestId('rail-trips').click()
    await expect(onVisibleScreen(page, 'trips-new')).toBeVisible()
    await page.keyboard.press('/')
    const trips = onVisibleScreen(page, 'trips-search-input')
    await expect(trips).toBeFocused()
    await expect(trips).toHaveValue('')

    // A field already open takes the focus and is not closed.
    await trips.blur()
    await page.keyboard.press('/')
    await expect(trips).toBeFocused()
    await trips.blur()

    await page.getByTestId('rail-templates').click()
    await expect(onVisibleScreen(page, 'm7-fab')).toBeVisible()
    await page.keyboard.press('/')
    await expect(onVisibleScreen(page, 'templates-search-input')).toBeFocused()

    await page.getByTestId('rail-trips').click()
    await createTripViaWizard(page, TRIP)
    await page.keyboard.press('/')
    await expect(onVisibleScreen(page, 'm4-search-input')).toBeFocused()
  })

  // E2E-G12-02: the same mechanism on a second screen, so "current
  // context" is a property of the pattern rather than of one page.
  //
  // The second screen is not M9: FR-24.6 keeps the inventory's field out of
  // the magnifier — the one exception to G-12, and a screen without the action
  // cannot carry the case for it. M7 is the nearest equivalent: a master-data
  // list with a header search, reached as a tab.
  test('E2E-G12-02: the magnifier travels to the template list, and a tab root holds search and ⋮ alone', async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP)
    await page.goto(PATH.templates)

    await page.getByTestId('search').click()
    await expect(onVisibleScreen(page, 'templates-search-input')).toBeVisible()
    // The trip list's field belongs to the trip list, not to this screen.
    await expect(page.getByTestId('trips-search-input')).toHaveCount(0)

    // And the inventory, which registers no action at all, offers its field
    // without one — the exception, asserted where the rule is.
    await page.goto(PATH.items)
    await expect(page.getByTestId('search')).toHaveCount(0)

    // UX-05 (ADR-050): a tab root carries search and the ⋮ before
    // the sync glyph, nothing else — at the reference width and the narrow one.
    // A tagged item, so M9 has a tag to manage and a sheet with tags in it.
    await createItem(page, 'Zelt', { tags: ['Camping'] })
    await backToInventory(page)
    const ROOT_BARS: [string, string[], string[]][] = [
      [PATH.dashboard, [], []],
      [PATH.trips, ['search', 'header-overflow'], ['m2-portable-import', 'm2-spreadsheet-import']],
      [PATH.templates, ['search', 'header-overflow'], ['m7-portable-import']],
      [PATH.items, ['header-overflow'], ['m9-manage-tags', 'm9-cleanup']],
    ]
    for (const width of [412, 360]) {
      await page.setViewportSize({ width, height: 900 })
      for (const [path, bar, menu] of ROOT_BARS) {
        await page.goto(path)
        await expect(page.getByTestId('header-logo')).toBeVisible()
        // Read from the toolbar in document order: what stands before G-2.
        await expect
          .poll(() =>
            page.evaluate(() => {
              const toolbar = document.querySelector('ion-header ion-toolbar')!
              const sync = toolbar.querySelector('[data-testid="sync-indicator"]')!
              return [...toolbar.querySelectorAll('ion-buttons[slot="end"] > [data-testid]')]
                .filter((el) => el.compareDocumentPosition(sync) & Node.DOCUMENT_POSITION_FOLLOWING)
                .map((el) => el.getAttribute('data-testid'))
            }),
          )
          .toEqual(bar)
        if (menu.length === 0) continue
        // Every action that left the bar is a word behind the ⋮.
        await page.getByTestId('header-overflow').click()
        const sheet = page.locator('ion-action-sheet')
        for (const id of menu) await expect(sheet.getByTestId(id)).toBeVisible()
        await sheet.getByRole('button', { name: 'Cancel' }).click()
        await expect(sheet).toHaveCount(0)
      }
    }
    await expect(page.getByTestId('m2-portable-import')).toHaveCount(0)

    // M9's sort and shown properties left the bar for the view sheet's head;
    // the selection starts on a row's hold (E2E-M9-31).
    const view = await openViewSheet(page)
    await expect(view.getByTestId('m9-sort-alphabetical')).toBeVisible()
    await expect(view.getByTestId('m9-property-weight')).toBeVisible()
    await expect(view.getByTestId('m9-filter-tag-Camping')).toBeVisible()
  })

  // E2E-M4-32: a cold boot straight into M4. The teleported app-bar
  // actions crashed the render mid-patch, and an empty list read as lost
  // data — the rows were in IndexedDB the whole time.
  test('E2E-M4-32: a reload straight into the packing list still shows its rows @smoke', async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP)
    const path = await createTripViaWizard(page, TRIP)
    await openQuickAdd(page)
    await addInComposer(page, 'Zelt')
    await expect(page.getByTestId('m4-row-Zelt')).toBeVisible()

    // Wait for the *state*, never for a duration: the indicator returns
    // to "on this device" when the IndexedDB write has actually landed
    // (FR-19.2), which is the thing a reload depends on.
    await expect(page.getByTestId('sync-indicator')).toHaveAttribute('data-state', 'local')
    await page.goto(path)

    await expect(page.getByTestId('m4-row-Zelt')).toBeVisible()
    await expect(page.getByTestId('m4-progress')).toContainText('0/1')
  })

  // E2E-M3-15 (FR-2.1b): a trip needs only its year. The wizard's step 1
  // must let you through with a name alone — the year is preselected —
  // and the trip then reads by its year where a date would have stood.
  test('E2E-M3-15: a trip can be created with no dates at all', async ({ page }) => {
    await page.setViewportSize(DESKTOP)
    await setClock(page, '2026-10-05T09:00:00+02:00')
    await page.goto(PATH.newTrip)

    await page.getByTestId('wizard-name').locator('input').fill('Samedan irgendwann')
    // No date touched anywhere: straight through the wizard.
    // Reach through to the inner button: `toBeEnabled()` on the ion-button
    // host checks nothing, since a disabled IonButton keeps its host element
    // enabled and only disables the button inside it (see smoke.spec.ts).
    await expect(page.getByTestId('wizard-next').locator('button')).toBeEnabled()
    await page.getByTestId('wizard-next').click()
    await expect(page.getByTestId('wizard-step-2')).toBeVisible()
    await page.getByTestId('wizard-next').click()
    await page.getByTestId('wizard-next').click()
    await page.getByTestId('wizard-create').click()

    await expect(page.getByTestId('m4-header')).toBeVisible()

    // In the list it is named by its year, since nothing finer is known.
    await page.getByTestId('header-back').click()
    await page.getByTestId('trips-filter-planned').click()
    const row = page.getByTestId('trip-row-Samedan irgendwann')
    await expect(row).toBeVisible()
    await expect(row.getByTestId('trip-when')).toHaveText('2026')
  })

  // E2E-M3-16 (FR-2.1c): step 1 shows what it requires and the dates, folds
  // the rest away, but never hides *state*: a set value appears on the
  // folded row.
  test('E2E-M3-16: the dates are open, the other optional fields folded, and say so when set', async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP)
    await page.goto(PATH.newTrip)

    // The dates are not behind the fold; series and attributes are — absent,
    // not merely invisible.
    await expect(page.getByTestId('wizard-dates')).toBeVisible()
    await expect(page.getByTestId('wizard-series')).toHaveCount(0)
    await expect(page.getByTestId('wizard-more-summary')).toHaveText('Series · attributes')

    await page.getByTestId('wizard-more').click()
    await page.getByTestId('wizard-series').click()
    await page.locator('ion-popover ion-item', { hasText: 'New series' }).click()
    await expect(page.locator('ion-popover')).toHaveCount(0)
    await page.getByTestId('wizard-series-name').locator('input').fill('Samedan')
    await page.getByTestId('wizard-more').click()

    // Folded again — with what was set now stated on the row itself.
    await expect(page.getByTestId('wizard-series')).toHaveCount(0)
    await expect(page.getByTestId('wizard-more-summary')).toHaveText('Samedan')
  })

  // E2E-G2-02 (G-2/FR-19.6): Local Mode's state is said once, in words, on the
  // trip list — not as a glyph in every bar (ADR-111) — and it opens the detail.
  test('E2E-G2-02: the trip list says Local Mode in words and opens its detail', async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP)
    await page.goto(PATH.trips)

    // In the bar, but hidden: all it would say is what the chip says.
    const glyph = page.getByTestId('sync-indicator')
    await expect(glyph).toHaveAttribute('data-state', 'local')
    await expect(glyph).toBeHidden()
    await expect(visiblePage(page).getByTestId('m2-local-only')).toHaveText('Only on this device')
    await visiblePage(page).getByTestId('m2-local-only').click()

    const sheet = page.getByTestId('sync-detail-sheet')
    await expect(sheet).toBeVisible()
    await expect(sheet.getByTestId('sync-detail-title')).toHaveText('On this device')
    await expect(sheet.getByTestId('sync-detail-explain')).toContainText('no server')
    // Local Mode has one writer, so the conflict log must not be offered.
    await expect(sheet.getByTestId('sync-detail-conflicts')).toHaveCount(0)
    // NFR-4.11: the storage section is the point of the Local Mode detail.
    await expect(sheet.getByTestId('sync-detail-storage')).toBeVisible()

    await sheet.getByTestId('sync-detail-close').click()
    await expect(page.locator('ion-modal.show-modal')).toHaveCount(0)
  })

  // E2E-G2-03 (FR-19.6/NFR-4.11): the one-tap backup. In Local Mode this
  // file is the only copy of everything, so the assertion is the download
  // itself plus the sheet then saying a backup exists.
  test('E2E-G2-03: the storage detail backs the device up in one tap', async ({ page }) => {
    await page.setViewportSize(DESKTOP)
    await createTripViaWizard(page, TRIP)
    // The write has to have landed before it can be in a backup (FR-19.2).
    await expect(page.getByTestId('sync-indicator')).toHaveAttribute('data-state', 'local')

    const sheet = await openLocalSyncDetail(page)
    await expect(sheet.getByTestId('sync-detail-backup-age')).toHaveText('Never backed up')

    const downloadPromise = page.waitForEvent('download')
    await sheet.getByTestId('sync-detail-backup').click()
    const download = await downloadPromise
    expect(download.suggestedFilename()).toMatch(/^jitpack-backup-\d{4}-\d{2}-\d{2}\.yaml$/)

    // Read the file, not just its name: "holds every trip and template" is the
    // promise, and a correctly named empty file would keep every other
    // assertion here green while losing the user's data.
    const path = await download.path()
    const backup = await readFile(path, 'utf8')
    expect(backup).toContain('kind: trip')
    expect(backup).toContain(TRIP.name)

    // The stamp is what the FR-19.6 reminder reads later, so it is part of
    // the behaviour rather than an implementation detail.
    await expect(sheet.getByTestId('sync-detail-backup-age')).toHaveText('Last backup today')
  })

  // E2E-G2-18 (FR-19.10): the full copy holds the device's rows, read from the file rather than from its name.
  test('E2E-G2-18: the storage detail saves a full copy of the device', async ({ page }) => {
    await page.setViewportSize(DESKTOP)
    await createTripViaWizard(page, TRIP)
    await expect(page.getByTestId('sync-indicator')).toHaveAttribute('data-state', 'local')

    const sheet = await openLocalSyncDetail(page)
    const downloadPromise = page.waitForEvent('download')
    await sheet.getByTestId('sync-detail-full-copy').click()
    const download = await downloadPromise
    expect(download.suggestedFilename()).toMatch(/^jitpack-device-\d{4}-\d{2}-\d{2}\.json$/)

    const copy = JSON.parse(await readFile(await download.path(), 'utf8')) as {
      format: string
      rows: { table: string; row: { name?: string } }[]
    }
    expect(copy.format).toBe('jitpack-device')
    expect(copy.rows.some((r) => r.table === 'trips' && r.row.name === TRIP.name)).toBe(true)
    // The YAML reminder is not stamped: only the YAML moves the data to a server (FR-19.8).
    await expect(sheet.getByTestId('sync-detail-backup-age')).toHaveText('Never backed up')
  })

  // E2E-G2-20 (FR-19.11): a write the device refuses turns G-2 to *not saved*, and the change lives only in the tab.
  test('E2E-G2-20: a refused write shows not saved, and the change is gone after a reload', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const put = IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put = function (...args: Parameters<IDBObjectStore['put']>) {
        if (sessionStorage.getItem('e2e-refuse-rows') && this.name === 'rows') {
          throw new DOMException('refused by the test', 'QuotaExceededError')
        }
        return put.apply(this, args)
      }
    })
    await page.goto(PATH.trips)
    await expect(page.getByTestId('sync-indicator')).toHaveAttribute('data-state', 'local')
    await page.evaluate(() => sessionStorage.setItem('e2e-refuse-rows', '1'))

    // Inline rather than createTripViaWizard: that helper waits for writes that, here, never land.
    await page.goto(PATH.newTrip)
    await page.getByTestId('wizard-name').locator('input').fill(TRIP.name)
    for (const step of [2, 3, 4]) {
      await page.getByTestId('wizard-next').click()
      await expect(page.getByTestId(`wizard-step-${step}`)).toBeVisible()
    }
    await page.getByTestId('wizard-create').click()
    await expectTripOpen(page, TRIP.name)
    await expect(page.getByTestId('sync-indicator')).toHaveAttribute('data-state', 'unsaved')
    await page.getByTestId('sync-indicator').click()
    const sheet = page.getByTestId('sync-detail-sheet')
    await expect(sheet.getByTestId('sync-detail-glyph')).toHaveClass(/\bunsaved\b/)
    await expect(sheet.getByTestId('sync-detail-explain')).toContainText('refused to save a change')

    // The trip was on screen above; once the device's rows are loaded again, it is not.
    await navigateWhileWriting(page, PATH.trips)
    await expect(page.getByTestId('sync-indicator')).toHaveAttribute('data-state', 'local')
    await expect(visiblePage(page).getByText(TRIP.name)).toHaveCount(0)
  })

  // E2E-G2-19 (FR-19.12): a second tab waits instead of writing over the first, and takes over once it closes.
  test('E2E-G2-19: a second tab says the app is open elsewhere, then takes over', async ({
    page,
    context,
  }) => {
    await page.goto(PATH.trips)
    await expect(page.getByTestId('sync-indicator')).toHaveAttribute('data-state', 'local')

    const second = await context.newPage()
    await second.goto(PATH.trips)
    await expect(second.getByTestId('other-tab-notice')).toBeVisible()
    await expect(second.getByTestId('sync-indicator')).toHaveCount(0)

    await page.close()
    await expect(second.getByTestId('other-tab-notice')).toHaveCount(0)
    await expect(second.getByTestId('sync-indicator')).toHaveAttribute('data-state', 'local')
  })

  /*
   * E2E-G2-08 (G-2): the sheet's state glyph is centred on its title.
   *
   * It was not: `.head` aligned the 38px circle to the top of the title
   * *block*, and the h1 inside carried a 20px top margin nothing had asked
   * for — `.jp-sheet-title` names a type role and no spacing at all. The
   * circle therefore rode half a line high on every screen that can open the
   * sheet, in every mode.
   *
   * Geometry rather than a visual baseline, deliberately: a baseline reports
   * that a pixel moved, this reports which rule broke. The baseline added
   * beside it guards the rest of the sheet.
   */
  test('E2E-G2-08: the sheet glyph starts on the same line as its title', async ({ page }) => {
    // The width every design decision is made against; the offset is
    // width-independent, but the number below is not a desktop artefact.
    await page.setViewportSize(MOBILE)
    await page.goto(PATH.trips)
    const sheet = await openLocalSyncDetail(page)
    await expect(sheet.getByTestId('sync-detail-glyph')).toBeVisible()
    // The display face is self-hosted: measuring before it resolves would
    // measure the fallback's line box. A settled state, not a wait.
    await page.evaluate(() => document.fonts.ready)

    const offset = await sheet.evaluate((el) => {
      const glyph = el.querySelector('[data-testid="sync-detail-glyph"]')!.getBoundingClientRect()
      const title = el.querySelector('h1')!
      // The first line's own box, which is what the eye pairs the circle
      // with — not the h1's border box, which includes any leading.
      const range = document.createRange()
      range.selectNodeContents(title)
      const line = range.getClientRects()[0]!
      return glyph.top - line.top
    })

    // FR-21.12: the shared head sets the lead against the *top* of the
    // title, as the concept prototype draws it — a 38px glyph beside a 27px
    // line cannot also be centred on it. The defect this catches: a stray h1
    // margin pushes the line down and nothing else does.
    expect(Math.abs(offset)).toBeLessThanOrEqual(2)
  })

  /*
   * E2E-G2-09 (G-7): the master log's empty state is inset like every other
   * empty state in the app.
   *
   * `.empty-state` here was copied from the house pattern without its
   * `padding` and `text-align`, which nothing noticed while the only string
   * it held was short enough to fit one line and shrink-to-fit looked
   * centred. The master log's sentence names three things and wraps, and the
   * wrapped paragraph then ran from edge to edge under a centred icon.
   *
   * Driven in Local Mode and by URL rather than through the sheet: the mode
   * has no server, so `fetchMasterConflicts` answers `[]` and the empty state
   * is reached without a backend and without depending on a shared database
   * being empty. The button that leads here is server-only by design (G-8).
   */
  test('E2E-G2-09: the empty master conflict log is inset from both edges', async ({ page }) => {
    await page.setViewportSize(MOBILE)
    await page.goto(PATH.masterConflicts)

    const empty = page.getByTestId('conflict-empty')
    await expect(empty).toBeVisible()
    const paragraph = empty.locator('p')
    // The long sentence is the whole point: a short one would fit one line
    // and pass whatever the inset.
    await expect(paragraph).toContainText('inventory')
    await page.evaluate(() => document.fonts.ready)

    const box = (await paragraph.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(16 - SUBPIXEL_NOISE_PX)
    expect(MOBILE.width - (box.x + box.width)).toBeGreaterThanOrEqual(16 - SUBPIXEL_NOISE_PX)
  })

  /*
   * E2E-G7-02 (G-7, U-8): every empty state is the same object, so the inset
   * above is a property of all of them rather than of one screen.
   *
   * Read from the *rendered* box rather than from the source: a vitest gate
   * already refuses a screen that declares its own `.empty-state` rule, and
   * what it cannot see is a global stylesheet overriding the component from
   * outside. Two unrelated screens agreeing is what says the rule survived
   * the cascade — and the numbers are named, because an equality on its own
   * would be just as happy with two screens that both inset by nothing.
   */
  test('E2E-G7-02: two unrelated screens inset their empty state identically', async ({ page }) => {
    await page.setViewportSize(MOBILE)

    const insetOf = async (path: string, testid: string) => {
      await page.goto(path)
      const empty = visiblePage(page).getByTestId(testid)
      await expect(empty).toBeVisible()
      return empty.evaluate((node) => {
        const style = getComputedStyle(node)
        return { top: style.paddingTop, left: style.paddingLeft, right: style.paddingRight }
      })
    }

    const master = await insetOf(PATH.masterConflicts, 'conflict-empty')
    const inventory = await insetOf(PATH.items, 'm9-empty')

    expect(master).toEqual({ top: '48px', left: '24px', right: '24px' })
    expect(inventory).toEqual(master)
  })

  // E2E-G8-02: the dev sample-trip seed is a development affordance, not
  // Demo Mode returning. This suite runs the production build, where it
  // must not exist at all.
  test('E2E-G8-02: no dev seeding affordance exists in a production build', async ({ page }) => {
    await page.setViewportSize(DESKTOP)
    await page.goto(PATH.trips)

    await expect(page.getByTestId('trips-new')).toBeVisible()
    await expect(page.getByTestId('dev-sample-trip')).toHaveCount(0)
  })

  /*
   * FR-2.7's screen is reached from M4's G-12 cluster, so getting there and
   * back is a global-pattern behaviour rather than something the M22 unit can
   * speak for. The rule exists because four navigation defects survived two
   * green screen suites: a route that changes without repainting, and a back
   * chevron that leaves the previous screen on the display.
   */
  test('E2E-M22-06: the trip editor is reached from the trip’s menu and gives the trip back', async ({
    page,
  }) => {
    await page.setViewportSize(MOBILE)
    const trip = await createTripViaWizard(page, TRIP)

    await tripAction(page, 'edit')
    // The painted screen, not the URL: a route change that does not repaint
    // keeps every URL assertion green.
    await expect(onVisibleScreen(page, 'trip-edit-name')).toBeVisible()
    await expect(page.getByTestId('header-title')).toHaveText('Trip properties')

    await page.getByTestId('header-back').click()
    // Back leads to the trip — the ADR-011 declared parent, not whatever the
    // history happens to hold: the editor is opened from M2's menu, and it
    // still gives back the trip rather than the list.
    await expect(page).toHaveURL(new RegExp(`${trip}$`))
    await expect(onVisibleScreen(page, 'm4-fab')).toBeVisible()
    // And the head names the trip again rather than the editor it just left.
    // The head is keyed by route path because Ionic keeps the outgoing page
    // mounted through the transition, so "which name is showing" is the
    // question that keying answers — and this is the moment it is asked.
    await expectTripOpen(page, TRIP.name)
    await expectTripActionOffered(page, 'edit')
    await expect(onVisibleScreen(page, 'trip-edit-name')).toHaveCount(0)
  })
  /*
   * E2E-G1-04 (G-1, ADR-011): the gear is offered on every screen (on M4 as
   * the ⋮'s last word, ADR-111), so /tabs/settings cannot name one parent that is true — a
   * declared /tabs/dashboard carries the user out of their trip. The route
   * records where it was entered from.
   */
  test('E2E-G1-04: the gear opened inside a trip gives the trip back', async ({ page }) => {
    await page.setViewportSize(MOBILE)
    const trip = await createTripViaWizard(page, TRIP)

    // On a trip view with a ⋮ the gear is its last word (ADR-111).
    await page.getByTestId('header-overflow').click()
    await page.locator('ion-action-sheet').getByTestId('header-settings').click()
    await expect(onVisibleScreen(page, 'settings-language')).toBeVisible()

    await page.getByTestId('header-back').click()

    await atPath(page, trip)
    // Rendered, not routed: M4's own FAB is the positive signal that the
    // packing list is the screen on the display, and the settings control
    // is the negative one — a screen that stayed would still show it.
    await expect(onVisibleScreen(page, 'm4-fab')).toBeVisible()
    await expect(page.getByTestId('settings-language')).toHaveCount(0)
  })

  /*
   * E2E-G1-05: the other half, and the one that keeps the rule from being a
   * blanket "back = history". A cold start straight into settings has no
   * origin at all — the case ADR-011 decoupled back from history for — and
   * the declared parent has to answer.
   */
  test('E2E-G1-05: settings opened cold falls back to its declared parent', async ({ page }) => {
    await page.setViewportSize(MOBILE)
    await page.goto(PATH.settings)
    await expect(onVisibleScreen(page, 'settings-language')).toBeVisible()

    await page.getByTestId('header-back').click()

    await atPath(page, '/tabs/dashboard')
    await expect(onVisibleScreen(page, 'dashboard')).toBeVisible()
  })

  /*
   * E2E-G1-07 (G-1, ADR-012): the gear leaves one page behind it, not two.
   *
   * E2E-G1-04 taps the same gear and cannot see this, because it arrives
   * on the trip straight out of the wizard: one page in the outlet, and one
   * page is too shallow for Ionic to disagree with itself about which one is
   * leaving. Reached the way a user reaches a trip — from the list — the
   * outlet holds two, and a leak brings the settings form up over a
   * still-live packing list that goes on taking taps meant for it.
   *
   * `m4-fab` is read off the whole page and asserted *hidden*, not absent:
   * scoping it to the visible screen would assert nothing, because a leaked
   * page is visible, and asserting absence would fail on a correct build
   * too, because Ionic keeps the page it stacked away mounted. `oneLivePage`
   * catches this after the fact and without naming the gear; this says which
   * control owes it.
   */
  test('E2E-G1-07: the gear opened from a listed trip leaves one page in the outlet', async ({
    page,
  }) => {
    await page.setViewportSize(MOBILE)
    await createTripViaWizard(page, TRIP)
    await openTripFromList(page, TRIP.name)
    await expect(onVisibleScreen(page, 'm4-fab')).toBeVisible()

    await page.getByTestId('header-overflow').click()
    await page.locator('ion-action-sheet').getByTestId('header-settings').click()

    await expect(onVisibleScreen(page, 'settings-language')).toBeVisible()
    await expect(visiblePages(page)).toHaveCount(1)
    await expect(page.getByTestId('m4-fab')).toBeHidden()
  })

  /*
   * E2E-G9-12 (Navigation_Concept §7, the "flows" class): a flow returns to
   * the origin it was entered from. M18 is entered from M2, M7 and Settings
   * while declaring /tabs/settings — without the recorded origin, the
   * chevron from the trip list lands in Settings.
   */
  test('E2E-G9-12: the portable import entered from the trip list returns to it', async ({
    page,
  }) => {
    await page.setViewportSize(MOBILE)
    await page.goto(PATH.trips)
    await chooseBarEntry(page, 'm2-portable-import')
    await expect(onVisibleScreen(page, 'portable-paste')).toBeVisible()

    await page.getByTestId('header-back').click()

    await atPath(page, '/tabs/trips')
    await expect(onVisibleScreen(page, 'trips-new')).toBeVisible()
    // Not `onVisibleScreen`: the declared parent was Settings, and a page
    // left mounted mid-transition is briefly not hidden either. The
    // settings control existing anywhere at all is the discriminator.
    await expect(page.getByTestId('settings-language')).toHaveCount(0)
  })

  /**
   * E2E-G9-13 (Navigation_Concept §7): the same contract for the *other*
   * import. M15 is entered from M2 and from M9's empty state and declares
   * one parent like M18 does, so it is the same shape.
   */
  test('E2E-G9-13: the spreadsheet import entered from the trip list returns to it', async ({
    page,
  }) => {
    await page.setViewportSize(MOBILE)
    await page.goto(PATH.trips)
    await chooseBarEntry(page, 'm2-spreadsheet-import')
    await expect(onVisibleScreen(page, 'import-paste')).toBeVisible()
    // M15 names itself and puts its step on the head's second line, not into
    // a composed "Import · step 1/4" title (ADR-050).
    await expect(page.getByTestId('header-title')).toHaveText('Import spreadsheet')
    await expect(page.getByTestId('header-meta')).toHaveText('Step 1 of 4')

    await page.getByTestId('header-back').click()

    await atPath(page, '/tabs/trips')
    await expect(onVisibleScreen(page, 'trips-new')).toBeVisible()
    // The declared parent is the inventory, so that is where a chevron
    // without the origin lands; its empty state existing anywhere at all is
    // the discriminator, for the same mid-transition reason as G9-12.
    await expect(page.getByTestId('m9-empty')).toHaveCount(0)
  })

  /**
   * E2E-G9-14 (FR-24.3, M23): the same contract for the newest screen of
   * this class. M23 is reached from Settings and declares `/tabs/settings`
   * as its parent, so the interesting half is the app bar — the screen owns
   * no title of its own and relies entirely on the one header bar naming it
   * (ADR-011), which is exactly the promise a route added without a
   * `titleKey` breaks silently.
   */
  test('E2E-G9-14: the hidden-rows screen is named by the app bar and returns to settings', async ({
    page,
  }) => {
    await page.setViewportSize(MOBILE)
    await page.goto(PATH.settings)
    await expect(onVisibleScreen(page, 'settings-retired')).toBeVisible()

    await onVisibleScreen(page, 'settings-retired').click()

    await atPath(page, '/master/retired')
    await expect(onVisibleScreen(page, 'm23-segment')).toBeVisible()
    // The screen renders no heading of its own, so this is the only place
    // the user is told what they are looking at.
    await expect(page.getByTestId('header-title')).toHaveText('Hidden master data')

    await page.getByTestId('header-back').click()

    await atPath(page, '/tabs/settings')
    await expect(onVisibleScreen(page, 'settings-language')).toBeVisible()
    // And the bar goes back to naming Settings rather than keeping the
    // title of the screen that has been left.
    await expect(page.getByTestId('header-title')).toHaveText('Settings')
  })

  /**
   * E2E-G9-22 (FR-24.12, M24): the same contract for the cleanup screen. It is
   * reached from M9's ⋮ — a word, not a glyph — named only by the app bar,
   * and its back returns to the inventory, which the bar names again.
   */
  test('E2E-G9-22: the cleanup screen is reached from the inventory’s ⋮ and returns to it', async ({
    page,
  }) => {
    await page.setViewportSize(MOBILE)
    await page.goto(PATH.items)
    await createItem(page, 'Kartenspiel')
    await backToInventory(page)

    await page.getByTestId('header-overflow').click()
    await page.getByText('Tidy up', { exact: true }).click()

    await atPath(page, PATH.inventoryCleanup)
    await expect(onVisibleScreen(page, 'm24-rule-untagged')).toBeVisible()
    await expect(page.getByTestId('header-title')).toHaveText('Tidy up')

    await page.getByTestId('header-back').click()

    await atPath(page, PATH.items)
    await expect(onVisibleScreen(page, 'm9-fab')).toBeVisible()
    await expect(page.getByTestId('header-title')).toHaveText('Inventory')
  })

  /*
   * E2E-G9-15 (G-9): the gear is on every screen except the one it opens.
   * On M17 it would point at the page the user is already on (UX-16).
   */
  test('E2E-G9-15: the settings gear is everywhere but on settings itself', async ({ page }) => {
    await page.setViewportSize(MOBILE)
    await page.goto(PATH.dashboard)
    await expect(onVisibleScreen(page, 'dashboard')).toBeVisible()
    await expect(page.getByTestId('header-settings')).toBeVisible()

    await page.getByTestId('header-settings').click()

    // Rendered, not routed: the settings screen is on the display, and the
    // gear — which would only reopen it — is gone from the bar.
    await expect(onVisibleScreen(page, 'settings-language')).toBeVisible()
    await expect(page.getByTestId('header-settings')).toHaveCount(0)
  })

  /*
   * E2E-G12-05 (G-12): the destinations wear literal glyphs.
   *
   * The regression it guards is one generic icon standing for several
   * places, which is what makes dropping the labels affordable in the
   * first place. Asserted as pairwise distinctness of the glyph each
   * button actually renders — including against the inventory anchor,
   * because the trip's three neighbours are not the only icons the reader
   * is holding in their head.
   */
  test('E2E-G12-05: shopping, luggage, analytics and the inventory wear four different glyphs @shopping', async ({
    page,
  }) => {
    await createTripViaWizard(page, TRIP)

    const glyph = async (testid: string) => {
      const icon = page.getByTestId(testid).locator('ion-icon').first()
      await expect(icon).toBeVisible()
      // The chosen glyph, read off the element Ionic renders from. A
      // rendered-pixel comparison would be the visual suite's job; what
      // this case has to see is that four destinations did not reach for
      // one icon.
      return icon.evaluate((el) => (el as unknown as { icon?: string }).icon ?? '')
    }

    // The shopping list wears its glyph on the trip's view bar, above its
    // word (ADR-111). Read off the element Ionic renders.
    const glyphs = [await glyph('trip-view-shopping')]

    // The other two are words in the bar's ⋮ (ADR-111), and
    // carry the same glyph there — which is the point: a reader who learned
    // the icon in one shape must not meet a different one in the other.
    await page.getByTestId('header-overflow').click()
    await expect(page.locator('ion-action-sheet')).toBeVisible()
    glyphs.push(await glyph('trip-view-luggage'), await glyph('trip-view-analytics'))
    await dismissMenu(page)
    // The rail is the fourth reader of the same vocabulary.
    await page.goto(PATH.items)
    glyphs.push(await glyph('rail-items'))

    for (const g of glyphs) expect(g).not.toBe('')
    expect(new Set(glyphs).size).toBe(glyphs.length)
  })

  /*
   * E2E-G12-06 (G-12): an icon with no label still has a name.
   *
   * The spec sentence says "every unlabelled navigation icon", and read
   * against the app that is a smaller set than it sounds: the four anchors
   * carry visible labels in both presentations, and the trip's views carry
   * their word on the view bar or in the ⋮ (ADR-111). What is left unlabelled
   * is the bar's own cluster, which needs a `title` as well as an
   * `aria-label`, or a pointer hovering it is told nothing.
   */
  test('E2E-G12-06: every unlabelled icon names itself, and a plain tap just navigates @shopping', async ({
    page,
  }) => {
    await createTripViaWizard(page, TRIP)

    for (const testid of ['m4-search', 'm4-filter', 'header-overflow']) {
      const el = page.getByTestId(testid)
      await expect(el).toBeVisible()
      const title = (await el.getAttribute('title')) ?? ''
      expect(title, testid).not.toBe('')
      // The two names agree: a hover and a screen reader must not be told
      // different things about the same button. Read as the *accessible*
      // name rather than off the attribute — Ionic relays `aria-label` into
      // its shadow button, so the host element carries none (PR #228).
      await expect(el, testid).toHaveAccessibleName(title)
    }

    // One tap on a view's tile, and it is the navigation.
    await openTripView(page, 'shopping')
    await expect(onVisibleScreen(page, 'm6-page')).toBeVisible()
  })

  /*
   * E2E-G12-07 (G-12, ADR-050, ADR-111): the trip's destinations are named —
   * the ones it is worked in as labelled tiles on the screen, the other two
   * as words in the bar's ⋮ — and every one of them is reachable from every
   * one. The tiles stand in two rows of equal columns, so every view is in
   * sight at a phone's width and none is scrolled to (ADR-111).
   */
  test("E2E-G12-07: the trip's views are named, and reachable from each other @shopping @planner @meals @webkit", async ({
    page,
  }) => {
    // Both dates, so the day plan and the meals stand among the tiles too: eight, the bar's longest shape.
    const tripUrl = await createTripViaWizard(page, { ...TRIP, startDate: '2026-12-20' })

    // Named, and every tile says its word on screen, not only the one you stand on (ADR-111).
    for (const [id, name] of [
      ['trip-view-ideas', 'Ideas'],
      ['trip-view-packing', 'Packing list'],
      ['trip-view-shopping', 'Shopping'],
      ['trip-view-tasks', 'Tasks'],
      ['trip-view-notes', 'Notes'],
      ['trip-view-excursions', 'Excursions'],
    ] as const) {
      await expect(page.getByTestId(id)).toHaveAccessibleName(name)
    }
    await expect(page.getByTestId('trip-view-packing')).toHaveText('Packing list')
    await expect(page.getByTestId('trip-view-shopping')).toHaveText('Shopping')

    // Measured rather than assumed, at the Pixel 9 Pro's 410 px and at 360:
    // two rows, every tile wholly in view, and a bar that does not scroll —
    // eight views, and nine standing on the luggage (ADR-111).
    const viewport = page.viewportSize()!
    const tileIds = [
      'trip-view-ideas',
      'trip-view-packing',
      'trip-view-shopping',
      'trip-view-tasks',
      'trip-view-notes',
      'trip-view-excursions',
      'trip-view-dayplan',
      'trip-view-meals',
    ]
    const twoRows = async (ids: readonly string[]) => {
      const boxes = await Promise.all(
        ids.map(async (id) => (await page.getByTestId(id).boundingBox())!),
      )
      expect(new Set(boxes.map((box) => Math.round(box.y))).size).toBe(2)
      // WebKit clips the head at a whole pixel, so a second row ending at 242.27 px reads 0.27 px short.
      for (const id of ids) await expect(page.getByTestId(id)).toBeInViewport({ ratio: 0.99 })
      const bar = page.getByTestId('trip-views')
      expect(await bar.evaluate((nav) => nav.scrollWidth <= nav.clientWidth)).toBe(true)
    }
    for (const width of [PIXEL_9_PRO.width, NARROW_PHONE_WIDTH]) {
      await page.setViewportSize({ width, height: PIXEL_9_PRO.height })
      await openTripView(page, 'packing')
      await twoRows(tileIds)
      await openTripView(page, 'luggage')
      await expect(onVisibleScreen(page, 'm11-empty')).toBeVisible()
      await twoRows([...tileIds, 'trip-view-luggage'])
    }
    await openTripView(page, 'packing')
    await page.setViewportSize(viewport)
    await openTripView(page, 'packing')
    await expect(onVisibleScreen(page, 'm4-header')).toBeVisible()
    // The two the tiles leave out are not gone: they are words in the ⋮ (ADR-111).
    await expect(page.getByTestId('trip-view-luggage')).toHaveCount(0)
    await page.getByTestId('header-overflow').click()
    await expect(page.locator('ion-action-sheet').getByTestId('trip-view-luggage')).toHaveText(
      'Luggage',
    )
    await expect(page.locator('ion-action-sheet').getByTestId('trip-view-analytics')).toHaveText(
      'Analytics',
    )
    // FR-32.2/G-8: the trip's activity is a server's record, and Local Mode
    // has no server — read on a sheet that demonstrably opened, above.
    await expect(page.locator('ion-action-sheet').getByTestId('m4-activity')).toHaveCount(0)
    await dismissMenu(page)

    // Where you are is marked, and only there — otherwise "current" says
    // nothing (the packing list is the screen we are standing on).
    await expect(page.getByTestId('trip-view-packing')).toHaveAttribute('aria-current', 'page')
    await expect(page.getByTestId('trip-view-shopping')).not.toHaveAttribute('aria-current', 'page')

    // One tap each, from M4 …
    await openTripView(page, 'shopping')
    await expect(onVisibleScreen(page, 'm6-page')).toBeVisible()
    await expect(page.getByTestId('trip-view-shopping')).toHaveAttribute('aria-current', 'page')

    // … but not sideways into packing's own views (ADR-111): a ⋮
    // acts on the context it sits in, so the shopping list has none, and the
    // luggage is reached through the packing tile.
    await expect(page.getByTestId('header-overflow')).toHaveCount(0)
    await openTripView(page, 'packing')
    await openTripView(page, 'luggage')
    await expect(onVisibleScreen(page, 'm11-empty')).toBeVisible()
    // Standing in a view the row does not otherwise show, it says so: the
    // tile appears for as long as you are there (ADR-111).
    await expect(page.getByTestId('trip-view-luggage')).toHaveAttribute('aria-current', 'page')
    await openTripView(page, 'analytics')
    await expect(onVisibleScreen(page, 'analytics-dim-category')).toBeVisible()
    await expect(page.getByTestId('trip-view-luggage')).toHaveCount(0)

    // And back to the list it all belongs to.
    await openTripView(page, 'packing')
    await expect(onVisibleScreen(page, 'm4-header')).toBeVisible()

    // The tasks are a context of their own too: no ⋮ there either, read on a
    // screen that demonstrably rendered.
    await openTripView(page, 'tasks')
    await expect(onVisibleScreen(page, 'm25-before')).toBeVisible()
    await expect(page.getByTestId('header-back')).toBeVisible()
    await expect(page.getByTestId('header-overflow')).toHaveCount(0)

    // The ideas (§3.29) are the planner's own screen: first in the row, one
    // tap from the tasks, marked where you stand, no ⋮ where nobody else votes.
    await openTripView(page, 'ideas')
    await expect(onVisibleScreen(page, 'm28-fab')).toBeVisible()
    await expect(page.getByTestId('trip-view-ideas')).toHaveAttribute('aria-current', 'page')
    await expect(page.getByTestId('trip-view-ideas')).toHaveText('Ideas')
    await expect(page.getByTestId('header-title')).toHaveText('Ideas')
    await expect(page.getByTestId('header-overflow')).toHaveCount(0)

    // And so are the notes (FR-7.13): their own view, one tap from the tasks,
    // marked where you stand, no ⋮. A thread is a screen of its own, named by
    // its thread, whose back is the notes; theirs is the packing list.
    await openTripView(page, 'notes')
    await expect(onVisibleScreen(page, 'm26-fab')).toBeVisible()
    await expect(page.getByTestId('trip-view-notes')).toHaveAttribute('aria-current', 'page')
    await expect(page.getByTestId('trip-view-notes')).toHaveText('Notes')
    await expect(page.getByTestId('header-overflow')).toHaveCount(0)
    await addTripNote(page, 'Code 4711', 'Schlüsselbox')
    await openThread(page, 'Schlüsselbox')
    await expect(page.getByTestId('header-title')).toHaveText('Schlüsselbox')
    await page.getByTestId('header-back').click()
    await expect(onVisibleScreen(page, 'm26-fab')).toBeVisible()
    await page.getByTestId('header-back').click()
    await expect(onVisibleScreen(page, 'm4-header')).toBeVisible()

    // G-8 holds for a typed address too (UX-21): Local Mode keeps no log, so
    // both activity URLs answer with the screen whose ⋮ would have held them.
    await page.goto(`${tripUrl}/activity`)
    await expect(onVisibleScreen(page, 'm4-header')).toBeVisible()
    await expect(page).toHaveURL((url) => url.pathname === tripUrl)
    await page.goto(PATH.inventoryActivity)
    await expect(page).toHaveURL((url) => url.pathname === PATH.items)
    await expect(onVisibleScreen(page, 'm9-fab')).toBeVisible()
  })

  /**
   * E2E-G12-09 (G-12, FR-29.7): the day plan is a tile of the view bar only
   * on a trip with both dates. Standing in it at the Pixel 9 Pro's 410 px it
   * is wholly in view; it is reached by its tile, carries no ⋮, and its back
   * is the packing list.
   */
  test('E2E-G12-09: the day plan joins the row with both dates, in view where you stand @planner', async ({
    page,
  }) => {
    await createTripViaWizard(page, TRIP)
    await expect(onVisibleScreen(page, 'm4-header')).toBeVisible()
    await expect(page.getByTestId('trip-view-dayplan')).toHaveCount(0)

    await createTripViaWizard(page, {
      name: 'Engadin',
      startDate: '2026-12-20',
      endDate: '2026-12-31',
    })
    await page.setViewportSize({ width: PIXEL_9_PRO.width, height: PIXEL_9_PRO.height })
    await expect(page.getByTestId('trip-view-dayplan')).toHaveAccessibleName('Day plan')
    await openTripView(page, 'dayplan')
    await expect(onVisibleScreen(page, 'm29-strip')).toBeVisible()
    await expect(page.getByTestId('header-title')).toHaveText('Day plan')
    await expect(page.getByTestId('trip-view-dayplan')).toHaveAttribute('aria-current', 'page')
    await expect(page.getByTestId('trip-view-dayplan')).toHaveText('Day plan')
    await expect(page.getByTestId('trip-view-dayplan')).toBeInViewport({ ratio: 1 })
    await expect(page.getByTestId('header-overflow')).toHaveCount(0)

    await page.getByTestId('header-back').click()
    await expect(onVisibleScreen(page, 'm4-header')).toBeVisible()
    await expect(page.getByTestId('trip-view-packing')).toHaveAttribute('aria-current', 'page')
  })

  /*
   * E2E-G20-01 (G-20): a selection wears the app bar, so starting one moves
   * nothing on the page. A counting bar inserted above the list would push
   * every row down, and the user would lose the row they had just held.
   * Measured, not eyeballed: the first row's top before and after, on the
   * shopping list, where the field and its chips also stay.
   */
  test('E2E-G20-01: starting a selection moves nothing — the count is in the app bar @shopping', async ({
    page,
  }) => {
    await createTripViaWizard(page, TRIP)
    await openTripView(page, 'shopping')
    const live = visiblePage(page)
    await live.getByTestId('m6-add-input').locator('input').fill('Brot')
    await live.getByTestId('m6-add-submit').click()
    const row = live.getByTestId('m6-row').filter({ hasText: 'Brot' })
    await expect(row).toBeVisible()
    const before = (await row.boundingBox())!.y

    await openListComposer(page, 'm6')
    await page.getByTestId('m6-select').click()

    // The bar is the selection's: its count, „Alle", the way out — and the
    // page's own controls gone from it.
    await expect(page.getByTestId('m6-select-count')).toHaveText('Nothing selected')
    await expect(page.getByTestId('m6-select-all')).toHaveText('All 1')
    await expect(page.getByTestId('header-back')).toHaveCount(0)
    await expect(live.getByTestId('m6-row-check-Brot')).toBeVisible()
    expect((await row.boundingBox())!.y).toBe(before)
    // The field stays where it was, at rest.
    await expect(live.getByTestId('m6-add-input')).toBeVisible()
    await expect(live.getByTestId('m6-composer').locator('xpath=..')).toHaveAttribute('inert', '')

    await page.getByTestId('m6-select-exit').click()
    await expect(page.getByTestId('header-back')).toBeVisible()
    await expect(page.getByTestId('m6-select-count')).toHaveCount(0)
    expect((await row.boundingBox())!.y).toBe(before)
  })

  /*
   * E2E-G9-19 (G-9, ADR-050): a tab root is named by the frame too, and its
   * control sits in the bar, not beside its name.
   *
   * The tab roots are the screens where "the head comes from the registry"
   * could silently stop being true — a title that simply vanished would
   * break no other case. The import control is the second half: it sits in
   * the bar's cluster, and it has to still work there.
   *
   * M1 is the fourth root (FR-21.27): its greeting is the page head too. An
   * `h1` of its own would put the app's first line 26 px lower and a size
   * smaller than the tab beside it.
   */
  test('E2E-G9-19: a tab root names itself in the page head, and its control is in the bar', async ({
    page,
  }) => {
    await page.goto(PATH.templates)
    await expect(page.getByTestId('header-title')).toHaveText('Templates')
    // A tab root has no back edge, so the bar keeps the logo rather than a
    // chevron — the positive signal that this head is the frame's and not a
    // drill-down's.
    await expect(page.getByTestId('header-logo')).toBeVisible()
    await expect(page.getByTestId('header-back')).toHaveCount(0)

    await chooseBarEntry(page, 'm7-portable-import')
    await expect(onVisibleScreen(page, 'portable-paste')).toBeVisible()

    await page.goto(PATH.items)
    await expect(page.getByTestId('header-title')).toHaveText('Inventory')

    await page.goto(PATH.trips)
    await expect(page.getByTestId('header-title')).toHaveText('Trips')

    // M1's name is its greeting and the subtitle is the meta line under it,
    // both drawn by the frame. The screen itself is asserted as visible,
    // because the head would stand there unchanged if the dashboard had
    // failed to render at all.
    await page.goto(PATH.dashboard)
    await expect(onVisibleScreen(page, 'dashboard')).toBeVisible()
    await expect(page.getByTestId('header-title')).not.toBeEmpty()
    await expect(page.getByTestId('header-meta')).toHaveText('Your packing tasks')
  })

  /*
   * E2E-G9-21 (G-9, M17): the build names itself once — in M17's About
   * block, and nowhere in the bar (UX-21: a git-describe string beside the
   * wordmark was the first thing on every tab root, and meant nothing to the
   * family).
   *
   * The version string already carries the tag's own `v` — from `git
   * describe --tags` and from the release workflow's
   * `APP_VERSION=${{ github.ref_name }}` alike — so a label that adds its own
   * reads `vv0.10.0-…` on every build, the shipped image included.
   */
  test('E2E-G9-21: the build is named in the About block, not in the bar', async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 900 })
    await page.goto(PATH.trips)
    // On a tab root at desktop width, where the wordmark stands: the logo
    // says the wordmark and nothing after it — no build beside it.
    await expect(page.getByTestId('header-logo')).toHaveText('JIT·Pack')

    await page.goto(PATH.settings)
    // "Version <string> · <commit>", the string verbatim.
    const about = onVisibleScreen(page, 'settings-app-version')
    await expect(about).toHaveText(/^Version \S+ · \S+$/)
    await expect(about).not.toContainText('vv')
  })

  /*
   * E2E-G9-16 (G-9): on a wide screen the content stops at a column.
   * Edge to edge, a settings row puts its label and its control 1100 px
   * apart — a line nobody can read as one thing (UX-17).
   */
  test('E2E-G9-16: wide screens get a content column, narrow ones the full width', async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP)
    await page.goto(PATH.settings)
    // A block that spans whatever the content is given — a section heading,
    // not a control that would sit at one edge whatever the width is.
    const row = onVisibleScreen(page, 'settings-section-appearance')
    await expect(row).toBeVisible()

    const wide = (await row.boundingBox())!
    // Capped: the row is far narrower than the area it sits in…
    expect(wide.width).toBeLessThan(DESKTOP.width - 200)
    // …and centred in it, rather than parked against the nav rail. The
    // gutters are measured against the content area (the rail is outside
    // it), so they are equal to within a pixel of rounding.
    const area = (await page.locator('.app-content').boundingBox())!
    const left = wide.x - area.x
    const right = area.x + area.width - (wide.x + wide.width)
    expect(Math.abs(left - right)).toBeLessThanOrEqual(1)

    // The phone keeps every pixel it has: the cap must not become a
    // margin on the screen the app is actually built for.
    await page.setViewportSize(MOBILE)
    await expect(row).toBeVisible()
    const narrow = (await row.boundingBox())!
    expect(narrow.width).toBeGreaterThan(MOBILE.width - 60)
  })

  /*
   * E2E-G9-20 (G-9, FR-21.26): the column also grows in the tablet gap
   * between the phone width it is inert below and the desktop breakpoint
   * above which it goes flat again — an iPad mini otherwise ran the same
   * capped column as a phone turned sideways, stranding the frame's
   * native scrollbar in the unused gutter rather than at the screen edge.
   */
  test('E2E-G9-20: an iPad-mini-width screen gets a wider column than the desktop cap', async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP)
    await page.goto(PATH.settings)
    const area = () => page.locator('.app-content').boundingBox()

    const capped = (await area())!.width

    await page.setViewportSize(TABLET)
    const tablet = (await area())!.width

    // Wider than the flat desktop cap — the gap is not inert…
    expect(tablet).toBeGreaterThan(capped + 40)
    // …but still short of the viewport, so a gutter remains on both sides.
    expect(tablet).toBeLessThan(TABLET.width - 40)

    // Past the app's other breakpoint the column is capped flat again,
    // same as the desktop measurement above — the widening does not
    // simply keep growing into a normal laptop window.
    await page.setViewportSize(DESKTOP)
    expect((await area())!.width).toBe(capped)
  })

  // E2E-G9-25 (G-9): the page asked for is the very one leaving, and must not go when that change ends.
  test('E2E-G9-25: a view tapped while the page change before it still runs is the one shown', async ({
    page,
  }) => {
    await createTripViaWizard(page, TRIP)
    await openTripView(page, 'tasks')
    await expect(visiblePage(page).getByTestId('m25-during')).toBeVisible()
    await expect(visiblePage(page)).toHaveCount(1)

    await holdAnimations(page, SLIDING.page)
    await page.getByTestId('trip-view-packing').click()
    await expect(page.getByTestId('trip-view-packing')).toHaveAttribute('aria-current', 'page')
    await expect(visiblePage(page)).toHaveCount(2)
    await page.getByTestId('trip-view-tasks').click()
    await releaseAnimations(page)

    await expect(page.getByTestId('trip-view-tasks')).toHaveAttribute('aria-current', 'page')
    await expect(visiblePage(page)).toHaveCount(1)
    await expect(visiblePage(page).getByTestId('m25-during')).toBeVisible()
  })

  // E2E-G9-25 with more taps than one: whatever the pace, the view tapped last is on screen when all has settled.
  for (const { start, taps } of [
    { start: 'packing', taps: ['tasks', 'packing', 'tasks'] },
    { start: 'tasks', taps: ['notes', 'packing', 'tasks'] },
    { start: 'packing', taps: ['tasks', 'packing', 'tasks', 'packing'] },
  ] as const) {
    test(`E2E-G9-25: from ${start}, ${taps.join(', ')} tapped in quick succession ends on the last`, async ({
      page,
    }) => {
      await createTripViaWizard(page, TRIP)
      for (const frames of TAP_PACES) {
        await openTripView(page, start)
        await expect(visiblePage(page)).toHaveCount(1)
        await tapViewsQuickly(page, taps, frames)

        const last = taps[taps.length - 1]!
        await expect(page.getByTestId(`trip-view-${last}`)).toHaveAttribute('aria-current', 'page')
        await expect(visiblePage(page)).toHaveCount(1)
        await expect(visiblePage(page).getByTestId(VIEW_PAGE[last])).toBeVisible()
      }
    })
  }

  // E2E-G9-27 (G-9): the browser's Back among quick taps — the screen is the route's, and no tile is dead afterwards.
  for (const taps of [
    ['shopping', 'Back', 'tasks', 'notes'],
    ['tasks', 'notes', 'Back', 'notes'],
    ['excursions', 'notes', 'Back', 'packing'],
  ] as const) {
    test(`E2E-G9-27: ${taps.join(', ')} in quick succession, then every view opens @shopping`, async ({
      page,
    }) => {
      await createTripViaWizard(page, TRIP)
      // Each view loaded once, and pages of this document to go back to.
      for (const view of ['shopping', 'tasks', 'notes', 'excursions'] as const)
        await openTripView(page, view)
      for (const frames of TAP_PACES) {
        await openTripView(page, 'packing')
        await expect(visiblePage(page)).toHaveCount(1)
        await tapViewsQuickly(page, taps, frames)

        for (const view of [
          taps[taps.length - 1] as 'notes' | 'packing',
          'tasks',
          'packing',
        ] as const) {
          await page.getByTestId(`trip-view-${view}`).click()
          await expect(page.getByTestId(`trip-view-${view}`)).toHaveAttribute(
            'aria-current',
            'page',
          )
          await expect(visiblePage(page)).toHaveCount(1)
          await expect(visiblePage(page).getByTestId(VIEW_PAGE[view])).toBeVisible()
        }
      }
    })
  }

  // E2E-G9-26 (G-9): each tap on back starts from where the one before it led, not from the page still in sight.
  test('E2E-G9-26: back tapped twice while a page change still runs goes back twice', async ({
    page,
  }) => {
    await createTripViaWizard(page, TRIP)
    await addTripNote(page, 'Code 4711', 'Schlüsselbox')
    await expect(visiblePage(page)).toHaveCount(1)

    await holdAnimations(page, SLIDING.page)
    await openThread(page, 'Schlüsselbox')
    await expect(page.getByTestId('header-title')).toHaveText('Schlüsselbox')
    await expect(visiblePage(page)).toHaveCount(2)
    await page.getByTestId('header-back').click()
    await page.getByTestId('header-back').click()
    await releaseAnimations(page)

    await expect(page.getByTestId('trip-view-packing')).toHaveAttribute('aria-current', 'page')
    await expect(visiblePage(page)).toHaveCount(1)
    await expect(visiblePage(page).getByTestId('m4-header')).toBeVisible()
  })

  // E2E-G9-26 with a view tapped during the change instead: back leads from that view, in sight yet or not.
  test('E2E-G9-26: back right after a view tapped during a page change returns to the packing list', async ({
    page,
  }) => {
    await createTripViaWizard(page, TRIP)
    await openTripView(page, 'tasks')
    await expect(visiblePage(page)).toHaveCount(1)

    await holdAnimations(page, SLIDING.page)
    await page.getByTestId('trip-view-packing').click()
    await expect(page.getByTestId('trip-view-packing')).toHaveAttribute('aria-current', 'page')
    await page.getByTestId('trip-view-tasks').click()
    await page.getByTestId('header-back').click()
    await releaseAnimations(page)

    await expect(visiblePage(page)).toHaveCount(1)
    await expect(visiblePage(page).getByTestId('m4-header')).toBeVisible()
    await expect(page.getByTestId('trip-view-packing')).toHaveAttribute('aria-current', 'page')
  })
})
