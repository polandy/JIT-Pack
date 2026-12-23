import { test, expect, visiblePage } from './fixtures'
import type { Locator, Page } from '@playwright/test'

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

type HeldWindow = Window & { releaseSheet?: () => void }

/** The part of each overlay that slides, by its Ionic class. */
const SHEET = 'modal-wrapper'
const ACTION_SHEET = 'action-sheet-wrapper'

/** Keep the next overlay halfway through its enter animation until `releaseSheet`. */
async function holdSheetArrival(page: Page, sliding: string) {
  await page.evaluate((slidingClass) => {
    const play = Animation.prototype.play
    const held: Animation[] = []
    Animation.prototype.play = function (this: Animation) {
      const target = this.effect instanceof KeyframeEffect ? this.effect.target : null
      if (!target?.classList.contains(slidingClass)) return play.call(this)
      this.currentTime = Number(this.effect?.getComputedTiming().duration) / 2
      held.push(this)
    }
    ;(window as HeldWindow).releaseSheet = () => {
      Animation.prototype.play = play
      for (const animation of held) play.call(animation)
    }
  }, sliding)
}

const releaseSheet = (page: Page) => page.evaluate(() => (window as HeldWindow).releaseSheet?.())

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

    await holdSheetArrival(page, SHEET)
    await visiblePage(page).getByTestId('trip-task-open-Fetch the salve').click()
    const chip = page.getByTestId('task-sheet').getByTestId('due-chip-today')
    await expectPressRefused(chip)

    await releaseSheet(page)
    await chip.click()
    await expect(visiblePage(page).getByTestId('m25-due')).toBeVisible()
  })

  test('an entry of an action sheet still sliding in refuses the press, and takes it once the sheet stands', async ({
    page,
  }) => {
    await page.goto(PATH.trips)
    await holdSheetArrival(page, ACTION_SHEET)
    await page.getByTestId('header-overflow').click()
    const entry = page.locator('ion-action-sheet').getByTestId('m2-portable-import')
    await expectPressRefused(entry)

    await releaseSheet(page)
    await entry.click()
    await expect(page.locator('ion-action-sheet')).toHaveCount(0)
  })
})
