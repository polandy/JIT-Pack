import {
  addInComposer,
  test,
  expect,
  createTripViaWizard,
  openTripView,
  createTemplate,
  createTripFollowingGroup,
  addPosition,
  openQuickAdd,
  visiblePage as visible,
  useReducedMotion,
  chooseBarEntry,
  SUBPIXEL_NOISE_PX,
} from './fixtures'
import type { Locator, Page } from '@playwright/test'
import { PATH } from './routes'
import {
  M4_TRIP,
  SCROLL_ROWS,
  chooseInRowMenu,
  lightTraveler,
  openCluster,
  openRowMenu,
  packList,
  packListOffset,
  packRow,
  quickAddRows,
  scrollPackList,
} from './helpers/m4'
import { HEAD_GONE, HEAD_WHOLE, NEARLY_ALL } from './helpers/tripFrame'
import { backToInventory, createItem } from './helpers/m9'

/**
 * M4 — the shape of the screen: what the head, the line and the rows do with
 * the space they have (UI-Test-Spec §4). A neighbour of
 * `packing-list.spec.ts`.
 *
 * Every case here is a claim about rendered pixels, asserted as rendered
 * pixels: a stylesheet cannot say whether the head gave its space back, and a
 * route table cannot say how far a name sits from its checkbox.
 */

/**
 * The head that yields (FR-21.17) and the measure of a row's column
 * (FR-21.18, superseded by FR-21.26) — the two halves of the M4 read-through
 * that are about the screen's shape rather than its numbers.
 *
 * Both are claims about rendered pixels, so both are asserted as rendered
 * pixels: a stylesheet cannot say whether the head actually gave its space
 * back, and a route table cannot say how far a name sits from its checkbox.
 *
 * Motion is reduced for the same reason E2E-M4-45 reduces it: a swipe that
 * ends inside the head is finished by one more scroll, and an offset read
 * while that travels is not one the screen holds. The app has its own instant
 * path, so this is not a test switching off the thing it watches.
 */
test.describe('M4 — the shape of the screen @local @m4', () => {
  useReducedMotion(test)

  test.beforeEach(async ({ seedMode }) => {
    await seedMode({ mode: 'local' })
  })

  /** Further than any jitter, and than a page that merely settles. */
  const CLEAR_OF_THE_TOP = 200
  /** What a wheel may still deliver after the scroll that interrupts it. */
  const WHEEL_REST_PX = 10

  /**
   * A wheel over the list, which is how a reader moves it — and since
   * FR-21.17's gesture rule the only way that moves the head at all. Driving
   * the offset through the scroller's API would leave every assertion below
   * green against the rule's removal.
   */
  const scrollToEnd = async (page: Page) => {
    const { slack } = await packListOffset(page)
    await scrollPackList(page, slack + 200)
    // Against the slack as it stands, not as it was: the frame may lend the
    // page a tail to finish on (ADR-116).
    await expect
      .poll(async () => {
        const at = await packListOffset(page)
        return at.top === at.slack
      })
      .toBe(true)
  }

  /*
   * E2E-M4-70 (ADR-116): the head and the header line leave with the list,
   * all the way to its end, and only its top brings them back.
   *
   * An upward swipe in the middle of the list is the step that carries the
   * rule: a head that came back there would cover the rows the reader turned
   * round to see, and move them as it did.
   */
  test('E2E-M4-70: the page head leaves with the list, and is back at its top only', async ({
    page,
  }) => {
    test.slow()
    await page.setViewportSize({ width: 390, height: 640 })
    await createTripViaWizard(page, M4_TRIP)
    await quickAddRows(page, SCROLL_ROWS)

    const list = packList(page)
    const head = page.getByTestId('page-head')
    await scrollToEnd(page)
    await expect(list).toHaveAttribute('data-head', HEAD_GONE)
    await expect(head).not.toBeInViewport()
    await expect(visible(page).getByTestId('m4-header')).not.toBeInViewport()

    const back = await scrollPackList(page, -120)
    expect(back).toBeGreaterThan(CLEAR_OF_THE_TOP)
    await expect(list).toHaveAttribute('data-head', HEAD_GONE)
    await expect(head).not.toBeInViewport()

    await scrollPackList(page, -back - 200)
    await expect(list).toHaveAttribute('data-head', HEAD_WHOLE)
    await expect(head).toBeInViewport({ ratio: NEARLY_ALL })
    await expect(visible(page).getByTestId('m4-header')).toBeInViewport({ ratio: NEARLY_ALL })
  })

  /*
   * E2E-M4-155 (G-12, FR-25.11k, UX-18): the magnifier's field opens in the
   * app bar, in the place of the view's name, and stays there while the list
   * scrolls under it (ADR-116). Its ✕ is the round close control (G-14).
   *
   * A field in the list's flow opens far below the glyph that opened it and
   * scrolls away with the rows it narrows.
   */
  test('E2E-M4-155: the search opens in the app bar and holds there while the list scrolls', async ({
    page,
  }) => {
    test.slow()
    await page.setViewportSize({ width: 390, height: 640 })
    await createTripViaWizard(page, M4_TRIP)
    await quickAddRows(page, SCROLL_ROWS)

    const field = page.getByTestId('m4-search-input')
    const name = page.getByTestId('trip-compact-name')
    await expect(field).toHaveCount(0)
    const magnifier = page.getByTestId('m4-search')
    await magnifier.click()
    await expect(field).toBeFocused()
    // It gives its room to the field; the filter beside it stays.
    await expect(magnifier).toHaveCount(0)
    await expect(page.getByTestId('m4-filter')).toBeVisible()
    const geometry = () =>
      page.evaluate(() => {
        const box = (selector: string) => {
          const b = document.querySelector(selector)!.getBoundingClientRect()
          return { top: b.top, bottom: b.bottom, width: b.width, height: b.height }
        }
        return {
          bar: box('ion-header'),
          field: box('ion-header .search-row'),
          close: box('ion-header [data-testid="search-close"]'),
          roundControl: parseFloat(
            getComputedStyle(document.documentElement).getPropertyValue('--jp-control-round'),
          ),
        }
      })
    const open = await geometry()
    expect(open.field.top).toBeGreaterThanOrEqual(open.bar.top)
    expect(open.field.bottom).toBeLessThanOrEqual(open.bar.bottom)
    expect(open.close.width).toBeCloseTo(open.roundControl, 0)
    expect(open.close.height).toBeCloseTo(open.roundControl, 0)

    await scrollPackList(page, 200)
    await expect(packList(page)).toHaveAttribute('data-head', HEAD_GONE)
    await expect(name).toHaveCount(0)
    expect(await geometry()).toEqual(open)

    // The ✕ gives the place back to the name.
    await page.getByTestId('search-close').click()
    await expect(field).toHaveCount(0)
    await expect(name).toBeVisible()
    await expect(magnifier).toBeVisible()
  })

  /*
   * E2E-M4-135 (ADR-116): a scroll nobody made moves the list and nothing
   * else.
   *
   * The browser produces one whenever it has to bring a control into view —
   * a keyboard focus, and every click a driver aims at a row that is off
   * screen. A head that answered it would push every row down by its height,
   * which is a tap landing on the row below the one it was aimed at.
   *
   * The geometry is taken in one `evaluate`, either side of the scroll it is
   * about: two `boundingBox()` calls would compare two different moments.
   */
  test('E2E-M4-135: a scroll nobody made does not move the head, or the rows under it', async ({
    page,
  }) => {
    test.slow()
    await page.setViewportSize({ width: 390, height: 640 })
    await createTripViaWizard(page, M4_TRIP)
    await quickAddRows(page, SCROLL_ROWS)
    await scrollToEnd(page)
    await expect(packList(page)).toHaveAttribute('data-head', HEAD_GONE)

    const moved = await visible(page).evaluate(async (pageEl) => {
      const host = pageEl.querySelector('ion-content.pack-content') as HTMLIonContentElement
      const el = await host.getScrollElement()
      // The topmost row that has gone off the screen: the browser has to
      // scroll *up* to it, and far.
      const target = [...pageEl.querySelectorAll('[data-testid^="m4-row-"]')].find(
        (row) => row.getBoundingClientRect().top < el.getBoundingClientRect().top,
      )
      if (target === undefined) return null

      const rowBefore = target.getBoundingClientRect().top
      const topBefore = el.scrollTop
      const rested = new Promise<void>((resolve) =>
        el.addEventListener('scrollend', () => resolve(), { once: true }),
      )
      target.scrollIntoView({ block: 'nearest' })
      const asked = el.scrollTop
      await rested
      // An answer of the head's would be a scroll of its own, from here on.
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      return {
        scrolled: asked - topBefore,
        after: el.scrollTop - asked,
        rowMoved: target.getBoundingClientRect().top - rowBefore,
      }
    })

    expect(moved).not.toBeNull()
    expect(moved!.scrolled).toBeLessThan(-CLEAR_OF_THE_TOP)
    expect(moved!.after).toBe(0)
    expect(moved!.rowMoved).toBeCloseTo(-moved!.scrolled, 1)
    await expect(packList(page)).toHaveAttribute('data-head', HEAD_GONE)
  })

  /*
   * E2E-M4-150 (ADR-116): a focus moving into the list ends the reader's
   * gesture, so the scroll it brings is nobody's and is not finished.
   *
   * The window a gesture opens closes when the scroller comes to rest — and a
   * wheel that cannot scroll never starts, so it never comes to rest either.
   * An upward wheel on a list already at its top is the ordinary way to get
   * there, and the window then stays open for whatever scrolls next: the
   * scroll a focus brings would be finished as the reader's own, and move the
   * very control the focus went to. A focus is announced before the scroll it
   * causes, so it is where the window can close exactly.
   *
   * The open window is asserted before the focus, or the case would pass
   * against a build whose wheel had never armed anything.
   */
  test('E2E-M4-150: a focus ends the gesture, and the scroll it brings is not finished', async ({
    page,
  }) => {
    test.slow()
    await page.setViewportSize({ width: 390, height: 640 })
    await createTripViaWizard(page, M4_TRIP)
    await quickAddRows(page, SCROLL_ROWS)
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('quick-add-input')).toBeHidden()
    await scrollToEnd(page)
    await scrollPackList(page, -(await packListOffset(page)).top - 200)

    const list = packList(page)
    await expect(list).toHaveAttribute('data-head', HEAD_WHOLE)
    await page.mouse.wheel(0, -120)
    await expect(list).toHaveAttribute('data-scroll-gesture')
    expect((await packListOffset(page)).top).toBe(0)

    const moved = await visible(page).evaluate(async (pageEl) => {
      const host = pageEl.querySelector('ion-content.pack-content') as HTMLIonContentElement
      const el = await host.getScrollElement()
      // The first control below the fold. Focused without the browser's own
      // scroll and then brought in by the shortest one, so that it stops
      // inside the head on every engine: there, and only there, would a
      // reader's scroll be finished.
      const target = [...pageEl.querySelectorAll('[data-testid^="m4-row-"]')]
        .map((row) =>
          row.querySelector<HTMLElement>('button, input, [tabindex]:not([tabindex="-1"])'),
        )
        .find((c) => c && c.getBoundingClientRect().top > el.getBoundingClientRect().bottom)
      if (target == null) return null

      const rested = new Promise<void>((resolve) =>
        el.addEventListener('scrollend', () => resolve(), { once: true }),
      )
      target.focus({ preventScroll: true })
      target.scrollIntoView({ block: 'nearest' })
      const asked = el.scrollTop
      await rested
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      return { asked, now: el.scrollTop, focused: document.activeElement === target }
    })

    expect(moved).not.toBeNull()
    expect(moved!.focused).toBe(true)
    expect(moved!.asked).toBeGreaterThan(0)
    // Give or take what the wheel above still had in it.
    expect(Math.abs(moved!.now - moved!.asked)).toBeLessThan(WHEEL_REST_PX)
    await expect(list).not.toHaveAttribute('data-scroll-gesture')
    // Inside the head, which is what makes the standing still above a finding.
    await expect(list).toHaveAttribute('data-head', 'between')
  })

  /*
   * E2E-M4-71 (FR-21.26): on a window wide enough to have a choice, the
   * content column is one width, and every screen the reader steps to keeps
   * it.
   *
   * The rule it replaces was the opposite one: FR-21.18 gave M4 a narrower
   * column than the screens around it, and this case asserted that they
   * *differed*. What that produced is the defect underneath FR-21.26 — the
   * trip's four views are one tap apart (ADR-111), so the page moved and
   * changed width every time the reader used them.
   *
   * Two assertions, because either alone is passable by a broken build. The
   * equality alone would hold on a build with no cap at all, where every
   * screen is the window; the cap alone would hold on the build this case
   * was written against. So the column has to be narrower than the room it
   * is given *and* the same on each screen.
   */
  test('E2E-M4-71: one content measure, the screens the reader steps to keep it, and the bar cluster ends where it does', async ({
    page,
  }) => {
    const VIEWPORT = 1100
    await page.setViewportSize({ width: VIEWPORT, height: 900 })
    await createTripViaWizard(page, M4_TRIP)
    await quickAddRows(page, ['Zelt'])

    const columnWidth = () =>
      page.locator('.app-content').evaluate((el) => el.getBoundingClientRect().width)
    const rowWidth = () =>
      visible(page)
        .getByTestId('m4-row-Zelt')
        .evaluate((el) => el.getBoundingClientRect().width)
    // The pop is finished, not merely started. Asserted here rather than
    // left to the ADR-012 fixture, because that one runs after the case and
    // reports a leak this case is in a position to prevent: the first
    // version of it stacked two pushes and popped one, and only CI's copy of
    // the guard said so.
    const oneLivePage = () => expect.poll(() => visible(page).count()).toBe(1)

    const column = await columnWidth()
    // Narrower than the window, so the cap is doing something at all. The
    // rail takes a bite out of the window, which is why this is not a
    // comparison against the viewport width exactly.
    expect(column).toBeLessThan(VIEWPORT / 2 + 100)
    // The row is inside the column it is capped by — the positive signal
    // that the cap reached the rows rather than only the frame around them.
    expect(await rowWidth()).toBeLessThanOrEqual(column + SUBPIXEL_NOISE_PX)

    // Each step is pushed and popped before the next one, rather than
    // stacked: two pages deep leaves the outlet showing both, and the suite
    // fails the case that leaked them (ADR-012). It is also the truer
    // reading of the rule — what has to hold is that going *and coming
    // back* keeps the width, on each of the two kinds of destination.

    // A sibling view of the same trip, reached the way the reader reaches
    // it — through the frame, which is what made the two measures untenable.
    // The helper knows which shape the view is in (ADR-111); what
    // this case is measuring is the column it lands in, not the tap.
    await openTripView(page, 'luggage')
    await expect(visible(page).getByTestId('m11-unassigned-title')).toBeVisible()
    expect(await columnWidth()).toBe(column)
    await page.getByTestId('header-back').click()
    await expect(visible(page).getByTestId('m4-row-Zelt')).toBeVisible()
    await oneLivePage()
    await expect.poll(columnWidth).toBe(column)

    // And a screen off the trip entirely, reached through the app's own
    // navigation rather than a reload.
    await chooseBarEntry(page, 'header-settings')
    await expect(visible(page).getByTestId('settings-language')).toBeVisible()
    expect(await columnWidth()).toBe(column)
    await page.getByTestId('header-back').click()
    await expect(visible(page).getByTestId('m4-row-Zelt')).toBeVisible()
    await oneLivePage()
    await expect.poll(columnWidth).toBe(column)

    // The page's cluster ends where the column ends (G-12, UX-14); the frame's
    // glyphs would stand in the window's corner, but on M4 in Local the gear is
    // in the ⋮ and the sync glyph hidden (ADR-111). The ⋮ is the cluster's last glyph. Measured with the
    // detail pane shut and open, because the pane re-centres the column
    // (ADR-064) and a cluster pinned to one computed offset would pass the
    // first and stand over the pane in the second.
    // Only in the rail band: from 1200 px the bar is not drawn and its cluster is in the head (ADR-114).
    const rightEdge = (locator: Locator) =>
      locator.evaluate((el) => Math.round(el.getBoundingClientRect().right))
    const columnRight = () => rightEdge(page.locator('.app-content'))
    const clusterRight = () => rightEdge(page.getByTestId('header-overflow'))
    const shut = await columnRight()
    await expect.poll(clusterRight).toBe(shut)

    await visible(page).getByTestId('m4-row-Zelt').click()
    await expect(page.getByTestId('m5-sheet')).toBeVisible()
    const open = await columnRight()
    // The pane moved the column — without it the equality below is the
    // first one again.
    expect(open).toBeLessThan(shut)
    await expect.poll(clusterRight).toBe(open)
    await page.getByTestId('m5-close').click()
    await expect(page.getByTestId('m5-sheet')).toHaveCount(0)
  })
  /*
   * E2E-M4-72 (FR-21.19): the lead column is one thing wide, on every kind
   * of row.
   *
   * The kind that broke it is a *lone* per-person instance: one traveler
   * checked, so `packingView` renders no cluster and folds the person into
   * the label instead (`Wanderstöcke · Andy`). The row drew the face **and**
   * the mark slot, and started its name 32 px right of every sibling in the
   * same group — 481 px against 449 px, measured at 1280 px on the sample
   * data. Both the unit case and E2E-M4-56 claimed this rule in general and
   * tested it only against rows with no traveler.
   */
  test('E2E-M4-72: a per-person row starts its name where every other row does', async ({
    page,
  }) => {
    test.slow()
    await createTripViaWizard(page, M4_TRIP)
    await quickAddRows(page, ['Velohelme'])

    // The per-person path, with exactly one person lit — which is what
    // produces a flat row rather than a cluster.
    await openQuickAdd(page)
    await lightTraveler(page, 'quick-add', 'Andy')
    await addInComposer(page, 'Wanderstöcke')

    const list = visible(page)
    const perPerson = list.getByTestId('m4-row-Wanderstöcke')
    const plain = list.getByTestId('m4-row-Velohelme')

    // It really is the lone-instance shape, and it really does still name the
    // person — without which the equality below would be satisfied by a row
    // that had simply lost its traveler.
    await expect(list.getByTestId('m4-cluster-Wanderstöcke')).toHaveCount(0)
    await expect(perPerson).toContainText('Andy')

    const perPersonName = (await perPerson.locator('h3').first().boundingBox())!
    const plainName = (await plain.locator('h3').first().boundingBox())!
    expect(perPersonName.x).toBe(plainName.x)

    // The rule under it, so a future row that aligns by accident does not
    // pass: the column itself is one width.
    const perPersonLead = (await perPerson.locator('.row-lead').boundingBox())!
    const plainLead = (await plain.locator('.row-lead').boundingBox())!
    expect(Math.abs(perPersonLead.width - plainLead.width)).toBeLessThanOrEqual(SUBPIXEL_NOISE_PX)
  })

  /*
   * E2E-M4-73 (FR-21.20): a cluster head is a line of the list; its people
   * are the ones stepping in.
   *
   * The indent and its rule sit on the children only: on the whole cluster,
   * head included, the item's name would sit 8 px right of every other item
   * name and only 6 px left of its own travelers, and a head that close to its
   * children reads as one of them. Both halves are asserted: an equality alone
   * would pass on a build that had also flattened the children, and the step
   * alone on one that had left the head inset.
   */
  test('E2E-M4-73: a cluster head lines up with the item rows, its people step in', async ({
    page,
  }) => {
    test.slow()
    await createTripViaWizard(page, M4_TRIP)
    await quickAddRows(page, ['Velohelme'])

    await openQuickAdd(page)
    for (const who of ['Andy', 'Sia']) await lightTraveler(page, 'quick-add', who)
    await addInComposer(page, 'Regenjacke')

    const list = visible(page)
    const nameX = async (locator: Locator, selector: string) =>
      (await locator.locator(selector).first().boundingBox())!.x

    // FR-25.23: the children only exist once the cluster is open, and this
    // case is about where their names land.
    await openCluster(page, 'Regenjacke')

    const plainRow = await nameX(list.getByTestId('m4-row-Velohelme'), 'h3')
    const head = await nameX(list.getByTestId('m4-cluster-Regenjacke'), '.cluster-name')
    const child = await nameX(list.getByTestId('m4-child-Regenjacke-Andy'), 'h3')

    // It is a cluster, with people under it — without which the two
    // assertions below would be about rows that do not exist.
    await expect(list.getByTestId('m4-child-Regenjacke-Sia')).toBeVisible()

    // The head is one of the list's lines…
    expect(head).toBe(plainRow)
    // …and the people under it are indented from it, not level with it.
    expect(child).toBeGreaterThan(head)
  })

  /*
   * E2E-M4-74 (FR-21.22): the bar that reveals the packed rows is a button.
   *
   * Not a dashed outline and no fill — this app's mark for a place where
   * something is *not yet*, worn by the empty picker slot and the quick-add
   * invitation. On a control that reveals rows which exist and are counted
   * in its own label, that mark reads as a drop zone or a placeholder. Both
   * halves are asserted: the edge it does not wear, and the state it tells a
   * reader who cannot see the caret.
   */
  test('E2E-M4-74: the reveal bar wears a button’s edge and says which way it goes', async ({
    page,
  }) => {
    await createTripViaWizard(page, M4_TRIP)
    await quickAddRows(page, ['Zelt', 'Velohelme'])

    // A packed row is what puts the bar on the screen (FR-25.2).
    await visible(page).getByTestId('m4-row-Zelt').getByTestId('row-check').click()
    const bar = visible(page).getByTestId('m4-done-bar')
    await expect(bar).toHaveText('Show 1 done')

    await expect(bar).toHaveCSS('border-style', 'solid')
    await expect(bar).toHaveAttribute('aria-expanded', 'false')

    // And it does the one thing it says: the row it counted comes back.
    await bar.click()
    await expect(bar).toHaveAttribute('aria-expanded', 'true')
    await expect(visible(page).getByTestId('m4-row-Zelt')).toBeVisible()
  })

  /*
   * E2E-M4-75 (FR-21.23): the screen where the progress is *made* says how
   * far along the trip is the way every other screen says it — a ring, the
   * share in words and a track. It had said it as a bare fraction.
   *
   * All three are asserted against the same pack, because the point of the
   * figure is that they cannot disagree: the ring and the track are drawn
   * from one percentage, and the sentence counts the units under it
   * (FR-25.22).
   */
  test('E2E-M4-75: the header line answers the trip as a ring, a sentence and a track @webkit', async ({
    page,
  }) => {
    await createTripViaWizard(page, M4_TRIP)
    await quickAddRows(page, ['Zelt', 'Schlafsack', 'Kocher', 'Stirnlampe'])

    const ring = visible(page).getByTestId('progress-ring')
    await expect(ring).toHaveAttribute('aria-label', '0%')
    await expect(visible(page).getByTestId('m4-progress')).toContainText('0/4')
    const track = visible(page).getByTestId('m4-header').locator('.track i')
    await expect(track).toHaveCSS('width', '0px')

    await packRow(page, 'Zelt')

    await expect(ring).toHaveAttribute('aria-label', '25%')
    await expect(visible(page).getByTestId('m4-progress')).toContainText('1/4')
    // A quarter of the track's own width, whatever the viewport made that —
    // as a ratio of two rendered boxes rather than a pixel string. Both are
    // fractional on WebKit (19.0625 of 76.25), and `clientWidth` rounds one
    // of them, so the string comparison was a rounding claim.
    const share = await track.evaluate(
      (el) => el.getBoundingClientRect().width / el.parentElement!.getBoundingClientRect().width,
    )
    expect(share).toBeCloseTo(0.25, 2)
  })

  /*
   * E2E-M4-76 (FR-21.24): one door to the composer, not two.
   *
   * The collapsed pill sat above the list and the FAB hovered over it, both
   * opening the same form. The case pins the absence *and* the door that is
   * left — an absence alone would stay green on a screen that lost both.
   */
  test('E2E-M4-76: the list offers the quick-add once, through the FAB', async ({ page }) => {
    await createTripViaWizard(page, M4_TRIP)

    await expect(visible(page).getByTestId('quick-add-open')).toHaveCount(0)
    await expect(visible(page).getByTestId('quick-add-input')).toHaveCount(0)

    await openQuickAdd(page)
    await expect(visible(page).getByTestId('quick-add-input')).toBeVisible()
  })

  /*
   * E2E-M4-77 (FR-24.2): a generated row is filed under the item's tag.
   *
   * M4 groups by category by default, and every row a Vorlage produced
   * landed in the leftover bucket: generation read a `category_name` on the
   * master item that nothing ever wrote. The case builds the one path that
   * proves it — tag an item in M9, put it in a group, follow the group into
   * a trip — and asserts the heading. The untagged row beside it is the
   * positive signal that the bucket still exists and the case is reading a
   * real grouping rather than one heading for everything.
   */
  test('E2E-M4-77: a row generated from a group carries the item’s tag as its heading', async ({
    page,
  }) => {
    test.slow()
    await page.goto(PATH.items)
    await createItem(page, 'Badehose', { tags: ['Sommer'] })
    await backToInventory(page)
    await page.goto(PATH.templates)
    await createTemplate(page, 'group', 'Strand')
    await addPosition(page, 'Badehose')
    await addPosition(page, 'Schlüssel')
    await page.keyboard.press('Escape')

    await createTripFollowingGroup(page, 'Strandprobe', 'Strand')

    // Rows are siblings of their heading, not children of it, so membership
    // is read off the heading's tally: one row under the tag, one in the
    // leftover bucket. Unfiled, there is no `Sommer` heading at all and the
    // bucket says 0/2 — which is what makes 0/1 here falsifiable.
    await expect(visible(page).getByTestId('m4-group-Sommer')).toContainText('0/1')
    await expect(visible(page).getByTestId('m4-group-none')).toContainText('0/1')
    await expect(visible(page).getByTestId('m4-row-Badehose')).toBeVisible()
    await expect(visible(page).getByTestId('m4-row-Schlüssel')).toBeVisible()
  })

  /*
   * E2E-M4-85 (FR-25.11l): picking a Status value overrides the Erledigte
   * switch for exactly the rows it names.
   *
   * The unit test proves the bucketing arithmetic; what only the rendered
   * panel can prove is the override — that Erledigte can stay off while the
   * one picked bucket still renders, which is the whole reason the FR exists:
   * otherwise the panel would report a nonzero "Gepackt" count and show
   * nothing for it, the exact contradiction FR-25.11e forbids elsewhere.
   */
  test('E2E-M4-85: the Status facet overrides Erledigte for the picked bucket', async ({
    page,
  }) => {
    await createTripViaWizard(page, M4_TRIP)
    await quickAddRows(page, ['Zelt', 'Lampe', 'Kocher'])

    await packRow(page, 'Zelt')
    await openRowMenu(page, 'Lampe')
    await chooseInRowMenu(page, /do not pack this/i)

    // Both done rows are behind the reveal bar by default; Kocher is open.
    await expect(page.getByTestId('m4-row-Kocher')).toBeVisible()
    await expect(page.getByTestId('m4-row-Zelt')).toHaveCount(0)
    await expect(page.getByTestId('m4-row-Lampe')).toHaveCount(0)

    await page.getByTestId('m4-filter').click()
    await page.getByTestId('facet-status-packed').click()
    await page.getByTestId('filter-close').click()

    // Erledigte is still off, yet the packed row alone is shown.
    await expect(page.getByTestId('m4-row-Zelt')).toBeVisible()
    await expect(page.getByTestId('m4-row-Lampe')).toHaveCount(0)
    await expect(page.getByTestId('m4-row-Kocher')).toHaveCount(0)
    await expect(page.getByTestId('m4-filter-bar')).toContainText(/Status/i)

    await page.getByTestId('m4-filter').click()
    await page.getByTestId('facet-status-packed').click()
    await page.getByTestId('facet-status-skipped').click()
    await page.getByTestId('filter-close').click()

    await expect(page.getByTestId('m4-row-Lampe')).toBeVisible()
    await expect(page.getByTestId('m4-row-Zelt')).toHaveCount(0)
    await expect(page.getByTestId('m4-row-Kocher')).toHaveCount(0)
  })

  /*
   * E2E-M4-93 (FR-25.27): a row that is packed on departure day sinks below
   * the rows that can be dealt with now.
   *
   * The order is read before the flag as well as after it, because an
   * assertion on a list that was already in that order says nothing: the
   * flag has to be what moved the row.
   */
  test('E2E-M4-93: flagging a row as late-packer drops it to the end of its group', async ({
    page,
  }) => {
    await createTripViaWizard(page, M4_TRIP)
    await quickAddRows(page, ['Schlüssel', 'Zelt', 'Lampe'])

    const order = () =>
      visible(page)
        .locator('[data-testid^="m4-row-"]')
        .evaluateAll((rows) => rows.map((el) => (el as HTMLElement).dataset['testid']))

    expect(await order()).toEqual(['m4-row-Schlüssel', 'm4-row-Zelt', 'm4-row-Lampe'])

    await openRowMenu(page, 'Schlüssel')
    await chooseInRowMenu(page, /late packer on/i)
    await expect(
      visible(page).getByTestId('m4-row-Schlüssel').getByTestId('row-late'),
    ).toBeVisible()

    expect(await order()).toEqual(['m4-row-Zelt', 'm4-row-Lampe', 'm4-row-Schlüssel'])

    // And it stays above what needs nothing at all: three tiers, not two.
    await packRow(page, 'Zelt')
    // The undo snackbar sits over the reveal bar, and a click that lands on
    // it while it leaves never opens the section — E2E-M4-68's trap, dismissed
    // the same way rather than waited out.
    // Every one: since FR-25.31 more than one act on the way here raises one.
    await page
      .locator('ion-toast.pack-toast')
      .evaluateAll((els) => els.forEach((el) => void (el as HTMLIonToastElement).dismiss()))
    await expect(page.locator('ion-toast.pack-toast')).toHaveCount(0)
    await page.getByTestId('m4-done-bar').click()
    // The packed row on screen is the settled state the one-shot read needs.
    await expect(visible(page).getByTestId('m4-row-Zelt')).toBeVisible()
    expect(await order()).toEqual(['m4-row-Lampe', 'm4-row-Schlüssel', 'm4-row-Zelt'])
  })

  /*
   * E2E-M4-94 (FR-25.27): the late-packer rows can be put away, and never
   * silently — the bar is what keeps an emptied list from reading as done.
   */
  test('E2E-M4-94: the late-packer switch hides those rows and says so', async ({ page }) => {
    await createTripViaWizard(page, M4_TRIP)
    await quickAddRows(page, ['Schlüssel', 'Zelt'])

    await openRowMenu(page, 'Schlüssel')
    await chooseInRowMenu(page, /late packer on/i)
    await expect(
      visible(page).getByTestId('m4-row-Schlüssel').getByTestId('row-late'),
    ).toBeVisible()

    await page.getByTestId('m4-filter').click()
    await expect(page.getByTestId('filter-sheet')).toBeVisible()
    // The switch starts on: this is the one class of rows the screen does
    // not put away by itself.
    const lateSwitch = page.getByTestId('filter-switch-late')
    expect(await lateSwitch.evaluate((el) => (el as HTMLInputElement).checked)).toBe(true)
    await lateSwitch.click()
    await page.getByTestId('filter-close').click()

    await expect(page.getByTestId('m4-row-Schlüssel')).toHaveCount(0)
    await expect(page.getByTestId('m4-row-Zelt')).toBeVisible()
    const bar = visible(page).getByTestId('m4-late-bar')
    await expect(bar).toContainText('1')

    // FR-25.32: a search finds the hidden row and the bar has nothing left
    // to offer; clearing the term puts both back.
    await page.getByTestId('m4-search').click()
    await page.getByTestId('m4-search-input').fill('Schlüssel')
    await expect(visible(page).getByTestId('m4-row-Schlüssel')).toBeVisible()
    await expect(bar).toHaveCount(0)
    await page.getByTestId('m4-search-input').fill('')
    await expect(page.getByTestId('m4-row-Schlüssel')).toHaveCount(0)
    await expect(bar).toContainText('1')

    // Packing everything else must not turn the remainder into "alles
    // gepackt": the reset offer is the signal that the screen knows it is
    // still hiding something.
    await packRow(page, 'Zelt')
    await expect(visible(page).getByTestId('m4-reset')).toBeVisible()

    // And the bars run in the order their rows do: rows that still ask for
    // something stand above rows that ask for nothing.
    expect(
      await visible(page)
        .locator('[data-testid="m4-late-bar"], [data-testid="m4-done-bar"]')
        .evaluateAll((bars) => bars.map((el) => (el as HTMLElement).dataset['testid'])),
    ).toEqual(['m4-late-bar', 'm4-done-bar'])

    // The undo snackbar from packing Zelt sits over the bars, and a click
    // that lands while it leaves never toggles the section — the trap of
    // E2E-M4-93 and E2E-M4-68, dismissed the same way rather than waited out.
    // Every one: since FR-25.31 more than one act on the way here raises one.
    await page
      .locator('ion-toast.pack-toast')
      .evaluateAll((els) => els.forEach((el) => void (el as HTMLIonToastElement).dismiss()))
    await expect(page.locator('ion-toast.pack-toast')).toHaveCount(0)
    await bar.click()
    await expect(page.getByTestId('m4-row-Schlüssel')).toBeVisible()
  })

  /*
   * E2E-M4-148 (G-14): the progress figures are a card, the same shape and
   * width as the cards below them — not the one full-width, square-cornered
   * band on the screen, wider than everything under it. Measured against the
   * tasks card, its nearest neighbour.
   */
  test('E2E-M4-148: the progress figures are a card lined up with the cards below', async ({
    page,
  }) => {
    await createTripViaWizard(page, M4_TRIP)
    const card = visible(page).getByTestId('m4-progress-card')
    const tasks = visible(page).getByTestId('m4-trip-tasks')
    await expect(card).toBeVisible()
    await expect(tasks).toBeVisible()

    const radius = await card.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius))
    expect(radius).toBeGreaterThan(0)
    const [a, b] = [(await card.boundingBox())!, (await tasks.boundingBox())!]
    expect(Math.round(a.x)).toBe(Math.round(b.x))
    expect(Math.round(a.x + a.width)).toBe(Math.round(b.x + b.width))
  })
  /**
   * The sample trip's *Kleidung* group, as the dev seed writes it: a shared
   * row on a stepper, a three-person cluster, a two-person one to be bought —
   * and a lone per-person row in another group, the shape whose face shares
   * the lead slot. Imported, because the seed is a portable document too and
   * a quantity above one can only come from one (spec §2.4). The shared row
   * resolves to an inventory item, which is where its mark comes from
   * (FR-28.7); the per-person rows stay ad-hoc so they share one key and
   * cluster.
   */
  const KLEIDUNG_TRIP = [
    'kind: trip',
    'schema_version: 1',
    'name: Samedan Sommer',
    'end_date: "2026-12-31"',
    'travelers:',
    '  - name: Andy',
    '  - name: Sia',
    '  - name: Leonardo',
    'containers: []',
    'items:',
    '  - { name: Wandersocken, icon: "🧦", from_inventory: true, quantity: 6, packed_count: 4, category: Kleidung, mode: pack }',
    ...['Andy', 'Sia', 'Leonardo'].map(
      (who) => `  - { name: Regenjacke, traveler: ${who}, category: Kleidung, mode: pack }`,
    ),
    ...['Sia', 'Leonardo'].map(
      (who) => `  - { name: Sonnenhut, traveler: ${who}, category: Kleidung, mode: buy_before }`,
    ),
    '  - { name: Wanderstöcke, traveler: Andy, category: Aktivität, mode: pack }',
  ].join('\n')

  async function importKleidung(page: Page): Promise<Locator> {
    await page.goto(PATH.importFile)
    await page.getByTestId('portable-paste').locator('textarea').fill(KLEIDUNG_TRIP)
    await page.getByTestId('portable-preview').click()
    await page.getByTestId('portable-commit').click()
    const group = visible(page).getByTestId('m4-group-Kleidung')
    await expect(group).toBeVisible()
    return visible(page)
  }

  /** The reference device's width, at which UX-03 measured the names. */
  const PIXEL_9_PRO = { width: 412, height: 915 }

  /**
   * One lead slot — the mark, or the face in its place (FR-21.19). The seat
   * column beside it cost every name 32 px: at 412 px the names started at
   * x 101 and *Kleidung*'s columns were 175–198 px wide.
   */
  const LEAD_SLOT_PX = 32
  const KLEIDUNG_NAME_MIN_PX = 205

  /**
   * E2E-M4-153 (UX-03, FR-25.28, FR-21.19): on a list with the *who* column
   * every name still starts one lead slot in. The seat is the row's mark or
   * face and draws no glyph of its own; the head's number is a chip after its
   * name. The names are measured on rendered boxes, against the card's edge,
   * so a wider seat or a second column fails here before anyone sees it.
   */
  test('E2E-M4-153: the who column costs the names nothing — one lead slot on Kleidung', async ({
    page,
  }) => {
    test.slow()
    await page.setViewportSize(PIXEL_9_PRO)
    const list = await importKleidung(page)

    const socks = list.getByTestId('m4-row-Wandersocken')
    const jacket = list.getByTestId('m4-cluster-Regenjacke')
    const hat = list.getByTestId('m4-cluster-Sonnenhut')
    const lone = list.getByTestId('m4-row-Wanderstöcke')

    // The who column is on: every item row and head carries its seat — the
    // positive signal the measurements below are about that list.
    for (const name of ['Wandersocken', 'Regenjacke', 'Sonnenhut', 'Wanderstöcke']) {
      await expect(list.getByTestId(`for-whom-seat-${name}`)).toBeVisible()
    }
    // The seat is the mark, or the face on the lone row — never a glyph of its own.
    await expect(list.getByTestId('for-whom-seat-Wandersocken')).toHaveText('🧦')
    await expect(list.getByTestId('for-whom-seat-Wandersocken').locator('ion-icon')).toHaveCount(0)
    await expect(
      list.getByTestId('for-whom-seat-Wanderstöcke').getByTestId('user-avatar'),
    ).toBeVisible()
    await expect(lone.getByTestId('item-mark-slot')).toHaveCount(0)
    // The head's number stands after its name.
    await expect(list.getByTestId('m4-cluster-people-Regenjacke')).toHaveText('3')
    await expect(list.getByTestId('m4-cluster-people-Sonnenhut')).toHaveText('2')

    const card = (await list
      .locator('[data-testid="m4-group-Kleidung"] + .group-card')
      .boundingBox())!
    const box = async (l: Locator) => (await l.boundingBox())!
    const names = {
      socks: await box(socks.locator('h3').first()),
      jacket: await box(jacket.locator('.cluster-name')),
      hat: await box(hat.locator('.cluster-name')),
      lone: await box(lone.locator('h3').first()),
    }
    // One x for every name, across kinds and groups (FR-21.19/21.20).
    for (const n of [names.jacket, names.hat, names.lone]) expect(n.x).toBe(names.socks.x)

    // One slot wide: the lead column is the mark's box, seat or no seat.
    for (const row of [socks, lone]) {
      expect(Math.round((await box(row.locator('.row-lead'))).width)).toBe(LEAD_SLOT_PX)
    }
    expect(Math.round((await box(list.getByTestId('for-whom-seat-Regenjacke'))).width)).toBe(
      LEAD_SLOT_PX,
    )

    // And the column that buys: from the name to the first thing at the
    // row's other edge — the stepper, or a shut head's faces.
    const columns = [
      (await box(socks.locator('.row-end'))).x - names.socks.x,
      (await box(jacket.locator('.cluster-faces'))).x - names.jacket.x,
      (await box(hat.locator('.mode-icon'))).x - names.hat.x,
    ]
    for (const width of columns)
      expect(width).toBeGreaterThanOrEqual(KLEIDUNG_NAME_MIN_PX - SUBPIXEL_NOISE_PX)
    // The name starts one slot in from the card, not two.
    expect(names.socks.x - card.x).toBeLessThan(2 * LEAD_SLOT_PX + LEAD_SLOT_PX / 2)
  })

  /**
   * E2E-M4-154 (FR-25.28, UX-03): the seat draws no glyph, so the menu names
   * the door. A shared row's *For whom …* opens its strip under it; the head's
   * opens the cluster's.
   */
  test('E2E-M4-154: “For whom …” in a row’s and a head’s menu opens the strip', async ({
    page,
  }) => {
    const list = await importKleidung(page)

    await openRowMenu(page, 'Wandersocken')
    await chooseInRowMenu(page, /^For whom/)
    await expect(list.getByTestId('for-whom-strip-Wandersocken')).toBeVisible()
    await expect(list.getByTestId('for-whom-seat-Wandersocken')).toHaveAttribute(
      'aria-expanded',
      'true',
    )

    await list.getByTestId('m4-cluster-Regenjacke').dispatchEvent('contextmenu')
    await expect(page.locator('ion-action-sheet')).toHaveAttribute('data-presented', 'true')
    await chooseInRowMenu(page, /^For whom/)
    // At most one strip: the head's moves it rather than adding a second.
    await expect(list.getByTestId('for-whom-strip-Regenjacke')).toBeVisible()
    await expect(list.getByTestId('for-whom-strip-Wandersocken')).toHaveCount(0)
  })
})
