import type { Locator, Page } from '@playwright/test'
import {
  test,
  expect,
  createTripViaWizard,
  openQuickAdd,
  openTripView,
  exactSuggestion,
  addInComposer,
  tripAction,
  visiblePage,
  WIDE_FRAME_MIN_WIDTH,
  SUBPIXEL_NOISE_PX,
  createsAtBothWidths,
} from './fixtures'
import { createItem, backToInventory } from './helpers/m9'
import { openNotes, startTrip } from './helpers/m4'
import { addToExcursion, createExcursion, excursionLine, openExcursions } from './helpers/m27'
import { switchToGerman } from './helpers/page'
import { createTemplate } from './helpers/templates'
import { openLuggage } from './helpers/containers'
import { PATH } from './routes'

/** The wide frame (ADR-114, G-9, M2, M4); each case also reads the 1100 px rail band as the positive signal. */

const RAIL = { width: 1100, height: 900 }
const DESKTOP = { width: 1280, height: 900 }
const LARGE = { width: 1920, height: 900 }
const WIDE = [DESKTOP, LARGE]
/** `--jp-measure` and `--jp-measure-wide` (surfaces.css). */
const MEASURE = 600
const MEASURE_WIDE = 1440
/** The wide measure's gutter on each side: `min(100% − 64px, 1440px)`. */
const GUTTER = 32

const TRIP = 'Samedan Sommer'

test.beforeEach(async ({ seedMode }) => {
  await seedMode({ mode: 'local' })
})

async function box(locator: Locator) {
  const b = await locator.boundingBox()
  if (!b) throw new Error('not rendered')
  return b
}

/** The frame's content column, the one the measure caps. */
function column(page: Page): Locator {
  return page.locator('.app-content')
}

async function expectTop(a: Locator, b: Locator) {
  await expect.poll(async () => Math.round((await box(a)).y)).toBe(Math.round((await box(b)).y))
}

/** Each card's place as `row/column`, all read in one pass. */
async function gridOf(cards: Locator): Promise<string[]> {
  return cards.evaluateAll((all) => {
    const boxes = all.map((card) => card.getBoundingClientRect())
    const steps = (values: number[]) => [...new Set(values.map(Math.round))].sort((a, b) => a - b)
    const tops = steps(boxes.map((b) => b.y))
    const lefts = steps(boxes.map((b) => b.x))
    return boxes.map(
      (b) => `${tops.indexOf(Math.round(b.y)) + 1}/${lefts.indexOf(Math.round(b.x)) + 1}`,
    )
  })
}

test.describe('the wide frame', () => {
  test('E2E-G9-28: from 1200 px the inventory and template screens create from the head @local', async ({
    page,
  }) => {
    await page.setViewportSize(RAIL)
    await page.goto(PATH.items)
    await createsAtBothWidths(
      page,
      'm9-fab',
      'New item',
      visiblePage(page).getByTestId('m10-new-hint'),
    )

    await page.setViewportSize(RAIL)
    await page.goto(PATH.templates)
    await createsAtBothWidths(page, 'm7-fab', 'Create new', page.getByTestId('m7-kind-chooser'))

    await page.setViewportSize(RAIL)
    await page.goto(PATH.templates)
    await createTemplate(page, 'template', 'Camping')
    await createsAtBothWidths(
      page,
      'm8-fab',
      'Add position',
      visiblePage(page).getByTestId('quick-add-input'),
    )
  })

  test('E2E-G9-29: from 1200 px luggage, tasks and notes create from the head @local', async ({
    page,
  }) => {
    await page.setViewportSize(RAIL)
    await createTripViaWizard(page, { name: TRIP, travelers: ['Andy'] })
    await openLuggage(page)
    await createsAtBothWidths(page, 'm11-fab', 'New container', page.getByTestId('m11-sheet'))
    await page.getByTestId('m11-sheet-close').click()
    await expect(page.locator('ion-modal.show-modal')).toHaveCount(0)

    await page.setViewportSize(RAIL)
    await page.getByTestId('header-back').click()
    await openTripView(page, 'tasks')
    // An empty list finds its composer open (FR-21.24), and the FAB is away while it is.
    await page.getByTestId('m25-composer-close').click()
    await expect(visiblePage(page).getByTestId('m25-fab')).toBeVisible()
    await createsAtBothWidths(
      page,
      'm25-fab',
      'Add a task',
      visiblePage(page).getByTestId('m25-composer'),
    )

    await page.setViewportSize(RAIL)
    await page.getByTestId('header-back').click()
    await openNotes(page)
    await createsAtBothWidths(page, 'm26-fab', 'New note', page.getByTestId('m26-composer'))
  })

  test('E2E-G9-30: from 1200 px both excursion screens create from the head @local', async ({
    page,
  }) => {
    await page.setViewportSize(RAIL)
    await createTripViaWizard(page, { name: TRIP, travelers: ['Andy'] })
    await openExcursions(page)
    await createsAtBothWidths(page, 'm27-fab', 'New excursion', page.getByTestId('m27-sheet'))
    await page.getByTestId('m27-sheet-close').click()
    await expect(page.locator('ion-modal.show-modal')).toHaveCount(0)

    await page.setViewportSize(RAIL)
    await createExcursion(page, { name: 'Gipfeltour' })
    await createsAtBothWidths(
      page,
      'm27-add-fab',
      'Add',
      visiblePage(page).getByTestId('quick-add-input'),
    )
  })

  test('E2E-G9-31: with a line open beside the list the head’s actions take their own row @local', async ({
    page,
  }) => {
    /** A title this narrow reads a few letters to a line. */
    const TITLE_MIN = 240
    const NAME = 'Gipfeltour Piz Languard mit Abstieg'
    await page.setViewportSize(RAIL)
    await createTripViaWizard(page, { name: TRIP, travelers: ['Andy'] })
    await openExcursions(page)
    await createExcursion(page, { name: NAME })
    await addToExcursion(page, 'Sonnenhut')
    await switchToGerman(page)
    await page.setViewportSize(DESKTOP)

    const title = page.getByTestId('header-title')
    const add = page.getByTestId('m27-excursion-add')
    const fold = page.getByTestId('m27-fold-all')
    const row = excursionLine(page, 'Sonnenhut')
    // Nothing open: the actions stand beside the name, in words.
    await expect(fold.locator('span')).toBeVisible()
    await expect
      .poll(async () => (await box(add)).x)
      .toBeGreaterThanOrEqual((await box(title)).x + (await box(title)).width)

    await row.click()
    await expect(page.getByTestId('m27-line-panel')).toBeVisible()
    await expect(row).toBeInViewport({ ratio: 1 })
    await expect.poll(async () => (await box(title)).width).toBeGreaterThanOrEqual(TITLE_MIN)
    await expect
      .poll(async () => (await box(add)).y)
      .toBeGreaterThanOrEqual((await box(title)).y + (await box(title)).height)
    await expect(fold.locator('span')).toBeHidden()

    // The fold's label changes with its state; nothing in the head may move with it.
    const before = { title: await box(title), add: await box(add), fold: await box(fold) }
    const label = await fold.getAttribute('aria-label')
    await fold.click()
    await expect(fold).not.toHaveAttribute('aria-label', label!)
    expect({ title: await box(title), add: await box(add), fold: await box(fold) }).toEqual(before)
  })

  test('E2E-G9-23: from 1200 px the sidebar names its anchors and the head carries the bar @local', async ({
    page,
  }) => {
    await page.setViewportSize(RAIL)
    await createTripViaWizard(page, { name: TRIP, travelers: ['Andy'] })
    await expect(page.locator('ion-header').getByTestId('header-back')).toBeVisible()
    await expect(page.getByTestId('m4-add')).toHaveCount(0)

    for (const size of WIDE) {
      expect(size.width).toBeGreaterThanOrEqual(WIDE_FRAME_MIN_WIDTH)
      await page.setViewportSize(size)
      const rail = page.getByTestId('rail-trips')
      await expect(rail).toContainText('Trips')
      await expect(page.getByTestId('rail-items')).toContainText('Items')
      await expect(page.getByTestId('rail-logo')).toBeVisible()
      await expect(page.getByTestId('rail-settings')).toBeVisible()
      await expect(page.getByTestId('sync-indicator')).toBeAttached()
      await expect(page.locator('ion-header').getByTestId('header-back')).toHaveCount(0)
      await expect(page.getByTestId('header-logo')).toHaveCount(0)
      await expect(page.getByTestId('header-settings')).toHaveCount(0)

      const crumb = page.getByTestId('header-back')
      const title = page.getByTestId('header-title')
      const add = page.getByTestId('m4-add')
      await expect(add).toBeVisible()
      await expect(visiblePage(page).getByTestId('m4-fab')).toHaveCount(0)
      await expect.poll(async () => (await box(crumb)).y).toBeLessThan((await box(title)).y)
      // The action stands on the name's right, in the same band.
      await expect.poll(async () => (await box(add)).x).toBeGreaterThan((await box(title)).x)
      const titleBox = await box(title)
      const addBox = await box(add)
      expect(addBox.y).toBeLessThan(titleBox.y + titleBox.height)
      expect(addBox.y + addBox.height).toBeGreaterThan(titleBox.y)

      // The tiles stand in one row, under the head.
      const tiles = page.getByTestId('trip-views').locator('button.view')
      const tops = new Set<number>()
      for (const tile of await tiles.all()) tops.add(Math.round((await box(tile)).y))
      expect(tops.size).toBe(1)
    }

    await page.getByTestId('rail-settings').click()
    await expect(visiblePage(page).getByTestId('settings-language')).toBeVisible()
    await page.getByTestId('header-back').click()
    await expect(page.getByTestId('m4-add')).toBeVisible()

    await page.getByTestId('header-back').click()
    await expect(visiblePage(page).getByTestId(`trip-row-${TRIP}`)).toBeVisible()
  })

  test('E2E-G9-24: the list screens take the wide measure, settings keeps 600 px @local', async ({
    page,
  }) => {
    await page.setViewportSize(RAIL)
    await createTripViaWizard(page, { name: TRIP, travelers: ['Andy'] })

    for (const size of WIDE) {
      await page.setViewportSize(size)
      for (const path of ['trip', PATH.trips] as const) {
        if (path !== 'trip') {
          await page.getByTestId('rail-trips').click()
          await expect(visiblePage(page).getByTestId(`trip-row-${TRIP}`)).toBeVisible()
        }
        const expected = Math.min(
          size.width - (await box(page.locator('.nav-rail'))).width - 2 * GUTTER,
          MEASURE_WIDE,
        )
        await expect.poll(async () => Math.round((await box(column(page))).width)).toBe(expected)
        const col = await box(column(page))
        expect(col.width).toBeGreaterThan(MEASURE)
        expect(col.x + col.width).toBeLessThanOrEqual(size.width - GUTTER + SUBPIXEL_NOISE_PX)
      }
      await page.getByTestId('rail-settings').click()
      await expect(visiblePage(page).getByTestId('settings-language')).toBeVisible()
      await expect.poll(async () => Math.round((await box(column(page))).width)).toBe(MEASURE)
      await page.getByTestId('rail-trips').click()
      await visiblePage(page).getByTestId(`trip-row-${TRIP}`).click()
      await expect(page.getByTestId('m4-add')).toBeVisible()
    }
  })

  test('E2E-M2-37: wide M2 stacks its sections, planned trips as cards side by side @local', async ({
    page,
  }) => {
    await page.setViewportSize(RAIL)
    await createTripViaWizard(page, { name: 'Herbst Tessin', travelers: ['Andy'] })
    await createTripViaWizard(page, { name: 'Winter Arosa', travelers: ['Andy'] })
    await createTripViaWizard(page, { name: 'Sommer 2025', travelers: ['Andy'] })
    await startTrip(page)
    await tripAction(page, 'archive')
    await expect(visiblePage(page).getByTestId('m4-pass-banner')).toBeVisible()
    await page.getByTestId('m4-pass-finish').click()
    await expect(visiblePage(page).getByTestId('m4-template-from-trip')).toBeVisible()

    await page.goto(PATH.trips)
    const list = visiblePage(page)
    await expect(list.getByTestId('trips-filter-planned')).toBeVisible()

    await page.setViewportSize(DESKTOP)
    await expect(list.getByTestId('trips-filter-planned')).toHaveCount(0)
    await expect(list.getByTestId('m2-section-active')).toHaveCount(0)
    await expect(list.getByTestId('m2-section-planned').locator('.section-head')).toContainText('2')
    await expect(list.getByTestId('m2-section-archived').locator('.section-head')).toContainText(
      '1',
    )
    await expect(
      list.getByTestId('m2-section-archived').getByTestId('trip-row-Sommer 2025'),
    ).toBeVisible()
    await expectTop(
      list.getByTestId('trip-row-Herbst Tessin'),
      list.getByTestId('trip-row-Winter Arosa'),
    )
    await expect
      .poll(async () => (await box(list.getByTestId('trip-row-Winter Arosa'))).x)
      .not.toBe((await box(list.getByTestId('trip-row-Herbst Tessin'))).x)

    await expect(list.getByTestId('trips-new')).toHaveCount(0)
    await page.getByTestId('m2-new').click()
    await expect(page).toHaveURL(new RegExp(`${PATH.newTrip}$`))
    await expect(visiblePage(page).getByTestId('m2-section-planned')).toHaveCount(0)

    await page.goto(PATH.trips)
    await page.setViewportSize(RAIL)
    await expect(visiblePage(page).getByTestId('trips-filter-planned')).toBeVisible()
  })

  test('E2E-G12-11: the wide head shows "/" on Search, and the key opens it on the trip list and the packing list @local @webkit', async ({
    page,
  }) => {
    await page.setViewportSize(RAIL)
    await page.goto(PATH.trips)
    await createTripViaWizard(page, { name: TRIP, travelers: ['Andy'] })
    const hint = (testid: string) => page.getByTestId(testid).locator('kbd')
    await expect(page.getByTestId('m4-search')).toBeVisible()
    await expect(hint('m4-search')).toHaveCount(0)

    await page.setViewportSize(DESKTOP)
    await expect(hint('m4-search')).toHaveText('/')
    await page.keyboard.press('/')
    const packing = visiblePage(page).getByTestId('m4-search-input')
    await expect(packing).toBeFocused()
    await expect(packing).toHaveValue('')

    await page.goto(PATH.trips)
    await expect(hint('search')).toHaveText('/')
    await page.keyboard.press('/')
    const trips = visiblePage(page).getByTestId('trips-search-input')
    await expect(trips).toBeFocused()
    await expect(trips).toHaveValue('')
  })

  test('E2E-M4-164: wide M4 puts the summary beside the list, the groups in two columns from 1600 px @local @webkit', async ({
    page,
  }) => {
    await page.setViewportSize(RAIL)
    await page.goto(PATH.items)
    await createItem(page, 'Badehose', { tags: ['Sommer'] })
    await backToInventory(page)
    await createItem(page, 'Stirnlampe', { tags: ['Technik'] })
    await backToInventory(page)
    await createTripViaWizard(page, { name: TRIP, travelers: ['Andy'] })

    await page.setViewportSize(DESKTOP)
    const list = visiblePage(page)
    await expect(list.getByTestId('m4-fab')).toHaveCount(0)
    await openQuickAdd(page)
    const picks: [string, string][] = [
      ['Bade', 'Badehose'],
      ['Stirn', 'Stirnlampe'],
    ]
    for (const [typed, name] of picks) {
      await list.getByTestId('quick-add-input').locator('input').fill(typed)
      await exactSuggestion(list, name).click()
      await expect(list.getByTestId(`m4-row-${name}`)).toBeVisible()
    }
    await addInComposer(page, 'Schlüssel')
    await expect(list.getByTestId('m4-row-Schlüssel')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(list.getByTestId('quick-add-input')).toBeHidden()

    const aside = list.locator('.pack-aside')
    const main = list.locator('.pack-main')
    const first = list.getByTestId('m4-group-Sommer')
    await expect
      .poll(async () => (await box(aside)).x + (await box(aside)).width)
      .toBeLessThanOrEqual((await box(first)).x + SUBPIXEL_NOISE_PX)
    await expectTop(aside, main)

    await page.getByTestId('m4-search').click()
    const search = list.getByTestId('m4-search-input')
    await expect(main.getByTestId('m4-search-input')).toBeVisible()
    await expect(aside.getByTestId('m4-search-input')).toHaveCount(0)
    await expect(search).toHaveCount(1)
    await page.getByTestId('m4-search').click()
    await expect(search).toHaveCount(0)

    await page.setViewportSize(LARGE)
    // The columns fill in order, so the leftover bucket, last of three, heads the second one.
    const second = list.getByTestId('m4-group-none')
    await expectTop(first, second)
    await expect.poll(async () => (await box(second)).x).toBeGreaterThan((await box(first)).x)

    await list.getByTestId('m4-row-Badehose').getByRole('heading').click()
    await expect(page.getByTestId('m5-sheet')).toBeVisible()
    await expect
      .poll(async () => Math.round((await box(second)).x))
      .toBe(Math.round((await box(first)).x))
    await expect.poll(async () => (await box(second)).y).toBeGreaterThan((await box(first)).y)
  })

  test('E2E-M27-27: wide M27 sets a section’s excursions side by side as cards @local', async ({
    page,
  }) => {
    await page.setViewportSize(RAIL)
    await createTripViaWizard(page, { name: TRIP, travelers: ['Andy'] })
    await openExcursions(page)
    for (const name of ['Bootsausflug', 'Gipfeltour', 'Hüttentour']) {
      await createExcursion(page, { name })
      await page.getByTestId('header-back').click()
      await expect(visiblePage(page).getByTestId(`m27-excursion-${name}`)).toBeVisible()
    }
    const cards = visiblePage(page)
      .getByTestId('m27-section-undated')
      .getByTestId(/^m27-excursion-/)
    await expect(cards).toHaveCount(3)
    await expect.poll(() => gridOf(cards)).toEqual(['1/1', '2/1', '3/1'])

    await page.setViewportSize(DESKTOP)
    await expect.poll(() => gridOf(cards)).toEqual(['1/1', '1/2', '2/1'])

    await page.setViewportSize(LARGE)
    await expect.poll(() => gridOf(cards)).toEqual(['1/1', '1/2', '1/3'])
  })
})
