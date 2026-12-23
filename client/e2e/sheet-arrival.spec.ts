import { test, expect, visiblePage } from './fixtures'
import type { Locator } from '@playwright/test'

import { holdAnimations, releaseAnimations, SLIDING } from './helpers/heldAnimation'
import { addOwnTask, openTasks, tripWithRows } from './helpers/m4'
import { PATH } from './routes'

/**
 * The suite's own guarantee, not a screen's: a case cannot press a sheet that
 * is still sliding in (`sheetsArriveFirst` in `fixtures.ts`).
 *
 * The arrival is held halfway, so the state a loaded machine passes through for
 * a moment is one the case can stand in. The sheet is visible there, and it
 * does not move, which is all Playwright's own checks ask for.
 */

/**
 * Asserts that a press on `target` would not reach it while its sheet is held:
 * the document names what lies under its centre, so no time budget is involved.
 */
async function expectPressRefused(target: Locator) {
  await expect(target).toBeVisible()
  const hit = await target.evaluate((el) => {
    const box = el.getBoundingClientRect()
    const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
    return top !== null && el.contains(top)
  })
  expect(hit).toBe(false)
}

test.describe('a sheet takes no press before it has arrived @local', () => {
  test.beforeEach(async ({ seedMode }) => {
    await seedMode({ mode: 'local' })
  })

  test('a chip on a task sheet still sliding in refuses the press, and takes it once the sheet stands', async ({
    page,
  }) => {
    await tripWithRows(page, ['Zelt'], 'Samedan')
    await addOwnTask(page, 'Fetch the salve')
    await openTasks(page, 'before')

    await holdAnimations(page, SLIDING.modal)
    await visiblePage(page).getByTestId('trip-task-open-Fetch the salve').click()
    const chip = page.getByTestId('task-sheet').getByTestId('due-chip-today')
    await expectPressRefused(chip)

    await releaseAnimations(page)
    await chip.click()
    await expect(visiblePage(page).getByTestId('m25-due')).toBeVisible()
  })

  test('an entry of an action sheet still sliding in refuses the press, and takes it once the sheet stands', async ({
    page,
  }) => {
    await page.goto(PATH.trips)
    await holdAnimations(page, SLIDING.actionSheet)
    await page.getByTestId('header-overflow').click()
    const entry = page.locator('ion-action-sheet').getByTestId('m2-portable-import')
    await expectPressRefused(entry)

    await releaseAnimations(page)
    await entry.click()
    await expect(page.locator('ion-action-sheet')).toHaveCount(0)
  })
})
