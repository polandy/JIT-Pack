import type { Locator, Page } from '@playwright/test'
import {
  test,
  expect,
  createTripViaWizard,
  openQuickAdd,
  exactSuggestion,
  addInComposer,
  tripAction,
  visiblePage,
  WIDE_FRAME_MIN_WIDTH,
} from './fixtures'
import { createItem, backToInventory } from './helpers/m9'
import { startTrip } from './helpers/m4'
import { PATH } from './routes'

/**
 * The wide frame (ADR-114, UI-Spec G-9, M2, M4): from 1200 px a labelled
 * sidebar, no app bar, the page's actions in its head and a wide measure for
 * the list screens. Each case reads the rail band (1100 px) as well, the
 * positive signal that the frame switched at 1200 px and not at 900.
 */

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

test.describe('the wide frame', () => {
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
        expect(col.x + col.width).toBeLessThanOrEqual(size.width - GUTTER)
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

  test('E2E-M4-164: wide M4 puts the summary beside the list, the groups in two columns from 1600 px @local', async ({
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
      .toBeLessThanOrEqual((await box(first)).x)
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
})
