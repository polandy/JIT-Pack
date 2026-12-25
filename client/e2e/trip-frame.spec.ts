import type { Locator, Page } from '@playwright/test'

import {
  test,
  expect,
  createTripViaWizard,
  openTripView,
  useReducedMotion,
  visiblePage,
  SUBPIXEL_NOISE_PX,
} from './fixtures'
import { browserDay } from './helpers/page'
import { addOwnTask, openTasks, scrollPackList, SCROLL_ROWS, tripWithRows } from './helpers/m4'
import { addToExcursion, createExcursion, openExcursions } from './helpers/m27'
import {
  contentOffset,
  HEAD_GONE,
  HEAD_WHOLE,
  lengthen,
  swipe,
  tripContent,
} from './helpers/tripFrame'

/**
 * The trip frame (ADR-116, UI-Spec G-1): below 1200 px a trip view's head
 * scrolls away with its content, and the app bar then says the view's name.
 *
 * Motion is reduced, so a swipe that ends inside the head is finished at once:
 * the cases are about where the head comes to rest, not about how it travels.
 */

const PHONE = { width: 390, height: 844 }
const APP_BAR = 56
const TRIP = { name: 'Samedan Sommer', endDate: '2026-12-31' }

/** The views the feature modules own, which join the frame in part 2; that change empties this list. */
const PART_TWO = ['shopping', 'ideas', 'dayplan', 'meals']

const row = (page: Page) => page.getByTestId('trip-compact-name')
const head = (page: Page) => page.getByTestId('page-head')

/** Every route that says it is a trip view, asked of the running app's own router. */
async function tripViewRoutes(page: Page): Promise<{ path: string; view: string }[]> {
  return page.evaluate(() => {
    type Route = { path: string; meta: { tripView?: string } }
    const root = document.querySelector('#app') as Element & {
      __vue_app__: { config: { globalProperties: { $router: { getRoutes(): Route[] } } } }
    }
    return root.__vue_app__.config.globalProperties.$router
      .getRoutes()
      .filter((route) => route.meta.tripView !== undefined)
      .map((route) => ({ path: route.path, view: route.meta.tripView! }))
  })
}

/** Gives a page exactly `slack` pixels to scroll, or none; whatever the view holds. */
async function setSlack(content: Locator, slack: number) {
  await content.evaluate(async (host: HTMLIonContentElement, wanted) => {
    const el = await host.getScrollElement()
    const filler = document.createElement('div')
    filler.style.height = `${el.clientHeight}px`
    host.append(filler)
    const over = el.scrollHeight - el.clientHeight
    filler.style.height = `${el.clientHeight - over + wanted}px`
  }, slack)
  expect((await contentOffset(content)).slack).toBeCloseTo(slack, 0)
}

/** The app bar, the content under it and the head, at one moment. */
function frameGeometry(page: Page) {
  return visiblePage(page).evaluate((live) => {
    const box = (el: Element | null) => {
      const b = el!.getBoundingClientRect()
      return { top: b.top, bottom: b.bottom, height: b.height }
    }
    const content = live.querySelector('ion-content')!
    // What would stand over the scrolled rows for good.
    const stuck = [...content.querySelectorAll<HTMLElement>('*')].filter(
      (el) => getComputedStyle(el).position === 'sticky' && box(el).height > 0,
    )
    return {
      bar: box(document.querySelector('ion-header')),
      content: box(content),
      head: box(document.querySelector('[data-testid="page-head"]')),
      stuck: stuck.map((el) => el.className),
      screen: innerHeight,
    }
  })
}

test.describe('The trip frame @local @m4', () => {
  useReducedMotion(test)

  test.beforeEach(async ({ page, seedMode }) => {
    await seedMode({ mode: 'local' })
    await page.setViewportSize(PHONE)
  })

  // E2E-G1-10 (G-1, ADR-116): the walk is the route table's, so a trip view added later is measured unasked.
  test('E2E-G1-10: every trip view leaves one row of 56 px once it is scrolled, and its head is whole or gone', async ({
    page,
  }) => {
    test.slow()
    const trip = await createTripViaWizard(page, TRIP)
    await openExcursions(page)
    await createExcursion(page, { name: 'Muottas Muragl' })
    const ids: Record<string, string> = {
      ':tripId': trip.split('/').at(-1)!,
      ':excursionId': new URL(page.url()).pathname.split('/').at(-1)!,
    }

    const routes = await tripViewRoutes(page)
    const waiting = routes.filter(({ view }) => PART_TWO.includes(view))
    const joined = routes.filter(({ view }) => !PART_TWO.includes(view))
    expect(waiting.map(({ view }) => view).sort(), 'every exception is a real view').toEqual(
      [...PART_TWO].sort(),
    )
    expect(joined.length).toBeGreaterThanOrEqual(7)

    for (const { path } of joined) {
      await test.step(path, async () => {
        await page.goto(path.replace(/:[A-Za-z]+/g, (param) => ids[param]!))
        const content = tripContent(page)
        await expect(content).toHaveAttribute('data-head', HEAD_WHOLE)
        await expect(head(page)).toBeVisible()
        await expect(row(page)).toBeHidden()
        const name = await page.getByTestId('header-title').textContent()
        await lengthen(content)

        // One small swipe: it ends inside the head, and is finished.
        await swipe(page, content, 90)
        await expect(content).toHaveAttribute('data-head', HEAD_GONE)
        await expect(row(page)).toBeVisible()
        await expect(row(page)).toContainText(name!.trim())
        const scrolled = await frameGeometry(page)
        expect(scrolled.bar.height).toBeCloseTo(APP_BAR, 1)
        expect(scrolled.content.top).toBeCloseTo(APP_BAR, 1)
        expect(scrolled.content.bottom).toBeCloseTo(scrolled.screen, 1)
        expect(scrolled.stuck).toEqual([])
        expect(scrolled.head.bottom).toBeLessThanOrEqual(scrolled.content.top + 1)

        // Up again, but not to the top: the head stays away, and the page moves by the swipe alone.
        const far = await swipe(page, content, 900)
        const back = await swipe(page, content, -300)
        expect(back).toBeCloseTo(far - 300, 0)
        await expect(content).toHaveAttribute('data-head', HEAD_GONE)
        await expect(row(page)).toBeVisible()

        // An upward swipe that ends inside the head is finished at the top, with all of it.
        await swipe(page, content, -(back - scrolled.head.height / 2))
        await expect(content).toHaveAttribute('data-head', HEAD_WHOLE)
        expect((await contentOffset(content)).top).toBe(0)
        const top = await frameGeometry(page)
        expect(top.head.top).toBeGreaterThanOrEqual(top.content.top - SUBPIXEL_NOISE_PX)
        await expect(row(page)).toBeHidden()
      })
    }
  })

  // E2E-G1-11 (G-1, ADR-116): the name is the way to the other views from anywhere in a list.
  test('E2E-G1-11: the name in the bar opens the view tiles, and a tile leads there', async ({
    page,
  }) => {
    await createTripViaWizard(page, TRIP)
    await openTripView(page, 'notes')
    await expect(tripContent(page), 'the view before it has left').toHaveCount(1)
    await lengthen(tripContent(page))
    await swipe(page, tripContent(page), 600)

    await row(page).click()
    const sheet = page.getByTestId('trip-views-sheet')
    await expect(sheet).toHaveAttribute('data-presented', 'true')
    await expect(sheet.getByTestId('trip-view-notes')).toHaveAttribute('aria-current', 'page')
    const inHead = await head(page).getByTestId('trip-views').locator('button').count()
    await expect(sheet.getByTestId('trip-views').locator('button')).toHaveCount(inHead)

    // Closed without a choice, the page is where it was.
    await sheet.getByTestId('trip-views-sheet-close').click()
    await expect(sheet).toBeHidden()
    await expect(row(page)).toBeVisible()
    await expect(visiblePage(page).getByTestId('m26-page')).toBeVisible()

    await row(page).click()
    await sheet.getByTestId('trip-view-tasks').click()
    await expect(visiblePage(page).getByTestId('m25-page')).toBeVisible()
    await expect(sheet).toBeHidden()
    await expect(tripContent(page), 'the view before it has left').toHaveCount(1)
    await expect(tripContent(page)).toHaveAttribute('data-head', HEAD_WHOLE)
    await expect(head(page)).toBeVisible()
  })

  // E2E-G1-12 (G-1, ADR-116): nothing to scroll is nothing to yield to, and barely anything still yields whole.
  test('E2E-G1-12: a page too short to scroll keeps its head, and one that barely scrolls lets it go whole', async ({
    page,
  }) => {
    await createTripViaWizard(page, TRIP)
    await openTripView(page, 'notes')
    await expect(tripContent(page), 'the view before it has left').toHaveCount(1)
    const content = tripContent(page)
    expect((await contentOffset(content)).slack).toBe(0)
    await page.mouse.move(200, 600)
    await page.mouse.wheel(0, 400)
    await expect(content).toHaveAttribute('data-scroll-gesture')
    await expect(content).toHaveAttribute('data-head', HEAD_WHOLE)
    await expect(row(page)).toBeHidden()

    await setSlack(content, 60)
    await swipe(page, content, 400)
    await expect(content).toHaveAttribute('data-head', HEAD_GONE)
    await expect(row(page)).toBeVisible()
    await swipe(page, content, -400)
    await expect(content).toHaveAttribute('data-head', HEAD_WHOLE)
    await expect.poll(async () => (await contentOffset(content)).slack).toBeCloseTo(60, 0)
  })

  // E2E-G1-13 (G-1, ADR-116): the bar's figure is the one the view states elsewhere, never one of its own.
  test('E2E-G1-13: the bar says how many tasks are open, and how many excursions have something open', async ({
    page,
  }) => {
    test.slow()
    await createTripViaWizard(page, { name: TRIP.name })
    await addOwnTask(page, 'Pass verlängern')
    await addOwnTask(page, 'Schlüssel abgeben')
    await openTasks(page, 'before')
    await expect(tripContent(page), 'the view before it has left').toHaveCount(1)
    await lengthen(tripContent(page))
    await swipe(page, tripContent(page), 600)
    await expect(page.getByTestId('trip-compact-figure')).toHaveText('2 open')

    await tripContent(page).evaluate((host: HTMLIonContentElement) => host.scrollToTop(0))
    await expect(tripContent(page)).toHaveAttribute('data-head', HEAD_WHOLE)
    await openExcursions(page)
    const soon = await browserDay(page, 1)
    await createExcursion(page, { name: 'Muottas Muragl', days: { start: soon, end: soon } })
    await addToExcursion(page, 'Karte')
    await page.getByTestId('header-back').click()
    await expect(visiblePage(page).getByTestId('m27-page')).toBeVisible()
    await expect(tripContent(page), 'the view before it has left').toHaveCount(1)
    await lengthen(tripContent(page))
    await swipe(page, tripContent(page), 600)
    await expect(page.getByTestId('trip-compact-figure')).toHaveText('1 open')
  })

  // E2E-G1-14 (G-1, G-12): the rail band sets the name over the column, where the cluster's full three glyphs end it.
  test('E2E-G1-14: a long name in the bar ends before the glyphs, its chevron in sight', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1000, height: 800 })
    await createTripViaWizard(page, TRIP)
    await openExcursions(page)
    await createExcursion(page, {
      name: 'Von Muottas Muragl über die Segantinihütte bis zur Alp Languard und zurück nach Pontresina',
    })
    await expect(tripContent(page), 'the view before it has left').toHaveCount(1)
    await lengthen(tripContent(page))
    await swipe(page, tripContent(page), 600)
    await expect(row(page)).toBeVisible()
    const box = (locator: Locator) => locator.evaluate((el) => el.getBoundingClientRect().toJSON())
    const search = await box(page.getByTestId('m27-search'))
    expect((await box(row(page))).right).toBeLessThanOrEqual(search.left)
    expect((await box(row(page).locator('ion-icon'))).right).toBeLessThanOrEqual(search.left)
  })

  // E2E-M4-165 (ADR-116, M4): what the budget is for, rows, and what the bar keeps saying over them.
  test('E2E-M4-165: one swipe down the packing list leaves five whole rows, the share and its line', async ({
    page,
  }) => {
    test.slow()
    await tripWithRows(page, SCROLL_ROWS, 'Elba')
    await visiblePage(page).getByTestId('m4-row-Sache 1').getByRole('checkbox').click()
    await expect(visiblePage(page).getByTestId('m4-progress')).toHaveText('1/16 packed')

    await scrollPackList(page, 400)
    await expect(row(page)).toBeVisible()
    await expect(page.getByTestId('trip-compact-figure')).toHaveText('1 of 16 packed')

    const seen = await visiblePage(page).evaluate((live) => {
      const box = (el: Element | null) => el!.getBoundingClientRect()
      const list = box(live.querySelector('ion-content'))
      const fab = box(live.querySelector('[data-testid="m4-fab"]'))
      const line = box(document.querySelector('[data-testid="trip-compact-progress"]'))
      const bar = box(document.querySelector('ion-header'))
      const rows = [...live.querySelectorAll('[data-testid^="m4-row-"]')].map(box)
      const clear = rows.filter(
        (b) =>
          b.top >= list.top &&
          b.bottom <= list.bottom &&
          !(b.bottom > fab.top && b.top < fab.bottom),
      )
      return { rows: clear.length, share: line.width / bar.width, gap: bar.bottom - line.bottom }
    })
    expect(seen.rows).toBeGreaterThanOrEqual(5)
    expect(seen.share).toBeCloseTo(1 / 16, 2)
    expect(Math.abs(seen.gap)).toBeLessThanOrEqual(1)
  })
})
