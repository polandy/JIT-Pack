import { test, expect, expectTripOpen } from './fixtures'
import {
  addInComposer,
  addPosition,
  addToGroup,
  backToTemplateList as backToList,
  createTemplate,
  createTripViaWizard,
  openQuickAdd,
  visiblePage as visible,
} from './fixtures'
import type { Page } from '@playwright/test'
import { openTripTasks } from './helpers/m4'
import { PATH } from './routes'

/**
 * FR-27.10 — a whole group joins a trip that already exists.
 *
 * Covers E2E-M4-26 (the composer lists groups, one tap expands the group with
 * its provenance and its FR-27.7 tasks, already-present positions are reported
 * rather than doubled) and E2E-M4-27 (the fully present group, and the
 * FR-27.4 registration that follows the add).
 *
 * Local Mode, like the FR-27.4 suite beside it: the whole resolution runs
 * client-side (invariant 4), so a missing client rule shows up here instead of
 * hiding behind a round trip.
 */

/** Type into M4's composer and read back what it offers. */
async function searchQuickAdd(page: Page, query: string) {
  await openQuickAdd(page)
  await visible(page).getByTestId('quick-add-input').locator('input').fill(query)
}

/** Add one position to an existing group through M7 → M8. */
test.describe('FR-27.10 — adding a whole group to a running trip', () => {
  // Built through M7/M8/M3 per spec §2.4, which lands near the default budget
  // on WebKit: declared rather than raced.
  test.slow()

  test.beforeEach(async ({ seedMode, page }) => {
    await seedMode({ mode: 'local' })
    await page.goto(PATH.templates)
    await createTemplate(page, 'group', 'Makro')
    await addPosition(page, 'Kamera')
    await addPosition(page, 'Stativ')
    await backToList(page)
    // A second group, so "typing filters them" has something to filter *out*:
    // with one group in the world, any query that offers it also offers all
    // of them, and the claim would be untestable by construction.
    await createTemplate(page, 'group', 'Wildlife')
    await addPosition(page, 'Teleobjektiv')
    await backToList(page)
  })

  test('E2E-M4-26: the composer offers the group, and one tap expands it', async ({ page }) => {
    // The task is added first, so the row the group generates has to carry it.
    await page.goto(PATH.templates)
    await visible(page).getByTestId('m7-scope-group').click()
    await visible(page).locator('ion-item').filter({ hasText: 'Makro' }).first().click()
    await visible(page).locator('ion-item').filter({ hasText: 'Kamera' }).first().click()
    await expect(page.getByTestId('m8-position-sheet')).toBeVisible()
    const composer = page.getByTestId('m8-task-input').locator('input')
    await composer.fill('Akkus laden')
    await composer.press('Enter')
    await expect(page.getByTestId('m8-task-row')).toContainText('Akkus laden')
    await page.getByTestId('m8-position-close').click()

    // A trip that picked nothing: the group is a decision taken on site.
    await createTripViaWizard(page, { name: 'Fototour 2026' })

    // Typing filters: the other group exists in this world, so offering one
    // row is a choice rather than the only thing there is. Both directions,
    // because "always offers the first group" would pass a single query. The
    // heading is asserted with them — it is what says these are not items.
    await searchQuickAdd(page, 'Wild')
    await expect(visible(page).getByTestId('quick-add-groups')).toContainText('Add a whole group')
    await expect(visible(page).getByTestId('quick-add-group')).toHaveText(/Wildlife/)

    await visible(page).getByTestId('quick-add-input').locator('input').fill('Makro')
    const group = visible(page).getByTestId('quick-add-group')
    await expect(group).toHaveCount(1)
    // FR-27.12: the row answers what is inside without being opened, and
    // names the resolved position count rather than a bare "group".
    await expect(group).toContainText('Kamera')
    await expect(group).toContainText('2 positions')

    await group.click()

    // Both positions landed, once each. By the rows' own testids rather than
    // by text: under FR-7.6 the group's preparation task is on this screen
    // too, in the task section, carrying the chip of the row it prepares —
    // so „an ion-item that says Kamera" is two elements and neither is a
    // count of rows.
    for (const name of ['Kamera', 'Stativ']) {
      await expect(visible(page).getByTestId(`m4-row-${name}`)).toHaveCount(1)
    }
    await expect(visible(page).getByTestId('m4-progress')).toContainText('0/2')

    // The result is reported, never silent.
    await expect(page.locator('ion-toast')).toContainText('Group “Makro” added — 2 positions')

    // FR-27.7: the position's task arrives as an ordinary FR-7.3 preparation on
    // the row it was generated for, and blocks it like a hand-added one. Under
    // FR-7.6 it is a task of the trip like any other: counted in the header
    // figure, listed in the one section, and naming its row on the line
    // through the chip.
    await expect(visible(page).getByTestId('m4-trip-tasks-progress')).toHaveText(
      'While packing 0/1',
    )
    const tasks = await openTripTasks(page)
    await expect(tasks.getByTestId('trip-task-Akkus laden')).toBeVisible()
    await expect(tasks.getByTestId('task-item-Kamera')).toBeVisible()

    // The FR-9.1 half of the case — the added rows are *not* flagged Missing —
    // is asserted in `composables/__tests__/groupToTrip.spec.ts` instead: the
    // flag is only ever set on an **active** trip, and nothing user-facing
    // moves a trip to active yet, so an e2e assertion here would pass on a
    // planning trip whatever the production code did. It moves back here with
    // the North-Star phase transition.
  })

  test('E2E-M4-26: a position the trip already carries is reported, not doubled', async ({
    page,
  }) => {
    await createTripViaWizard(page, { name: 'Fototour 2026' })

    // Added by hand before the group, so the group finds one of its
    // positions already on the list — the case that would double it. Under
    // FR-24.11 the typed name is the inventory's own *Kamera*, so the row
    // carries its source item; the composer makes no sourceless row that has
    // to be matched by name.
    await openQuickAdd(page)
    expect(await addInComposer(page, 'Kamera')).toBe('added')
    await expect(visible(page).locator('ion-item').filter({ hasText: 'Kamera' })).toHaveCount(1)

    const input = visible(page).getByTestId('quick-add-input').locator('input')
    await input.fill('Makro')
    await visible(page).getByTestId('quick-add-group').click()

    await expect(visible(page).locator('ion-item').filter({ hasText: 'Kamera' })).toHaveCount(1)
    await expect(visible(page).locator('ion-item').filter({ hasText: 'Stativ' })).toHaveCount(1)
    await expect(page.locator('ion-toast')).toContainText('1 position, 1 already there')
  })

  test('E2E-M8-20: M8 reuses the same composer and offers no groups in it', async ({ page }) => {
    // The composer is one component with a prop, so M4 gaining groups could
    // hand them to M8 — where a group is not a position and FR-27.1 forbids
    // nesting one anyway. The absence needs a positive signal beside it:
    // FR-24.11's offer proves the composer is open and has searched, in the
    // same render pass that would list the groups.
    await page.goto(PATH.templates)
    await visible(page).getByTestId('m7-scope-group').click()
    await visible(page).locator('ion-item').filter({ hasText: 'Makro' }).first().click()
    await expect(page.getByTestId('header-title')).toHaveText('Makro')

    await openQuickAdd(page, 'm8-fab')
    await visible(page).getByTestId('quick-add-input').locator('input').fill('Mak')

    await expect(visible(page).getByTestId('quick-add-offer-title')).toContainText('Mak')
    await expect(visible(page).getByTestId('quick-add-groups')).toHaveCount(0)
  })

  test('E2E-G23-03: a second bottom toast takes the standing one off the screen', async ({
    page,
  }) => {
    await page.clock.install({ time: new Date('2026-06-01T08:00:00Z') })
    await createTripViaWizard(page, { name: 'Fototour 2026' })
    await openQuickAdd(page)
    await addInComposer(page, 'Zelt')
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('quick-add-input')).toBeHidden()

    // Time stands still from here, so the pack snackbar cannot lapse on its own.
    await page.clock.pauseAt(new Date('2026-06-01T09:00:00Z'))
    await visible(page).getByTestId('m4-row-Zelt').locator('ion-checkbox').click()
    await page.clock.runFor(1000)
    const toasts = page.locator('ion-toast:not(.overlay-hidden)')
    await expect(toasts).toHaveText([/Zelt/])

    await searchQuickAdd(page, 'Makro')
    await visible(page).getByTestId('quick-add-group').click()
    await expect(visible(page).getByTestId('m4-row-Kamera')).toHaveCount(1)
    // Leave, then enter; together with the second above, short of the snackbar's three.
    await page.clock.runFor(600)
    await expect(page.locator('ion-toast').filter({ hasText: 'added' })).toBeAttached()
    await page.clock.runFor(600)

    await expect(toasts).toHaveText([/added — 2 positions/])
  })

  test('E2E-M4-27: a fully present group says so, and the trip follows it afterwards', async ({
    page,
  }) => {
    await createTripViaWizard(page, { name: 'Fototour 2026' })
    const tripPath = new URL(page.url()).pathname

    await searchQuickAdd(page, 'Makro')
    await visible(page).getByTestId('quick-add-group').click()
    await expect(visible(page).getByTestId('m4-progress')).toContainText('0/2')
    await expect(page.locator('ion-toast')).toContainText('added — 2 positions')

    // Reloaded rather than continued: a fresh document leaves no toast
    // behind, so the next assertion reads *this* add's report instead of
    // racing the previous one's three seconds.
    await page.goto(tripPath)
    await expectTripOpen(page, 'Fototour 2026')
    await expect(page.locator('ion-toast')).toHaveCount(0)

    // Adding it a second time adds nothing and says so, rather than being
    // silently inert — the row count is the positive half of that claim.
    await searchQuickAdd(page, 'Makro')
    await visible(page).getByTestId('quick-add-group').click()
    await expect(page.locator('ion-toast')).toContainText('already fully on the list')
    await expect(visible(page).getByTestId('m4-progress')).toContainText('0/2')

    // FR-27.4: the add registered the group as one of the trip's sources, so
    // a later edit to it reaches this trip as a question.
    await addToGroup(page, 'Makro', 'Blitz')
    await page.goto(tripPath)
    const proposal = visible(page).getByTestId('m4-group-proposal')
    await expect(proposal).toContainText('Blitz')
    await proposal.getByTestId('m4-group-proposal-apply').click()
    await expect(visible(page).locator('ion-item').filter({ hasText: 'Blitz' })).toHaveCount(1)
  })
})
