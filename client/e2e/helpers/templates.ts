/**
 * Master data as a precondition: an item, a Vorlage or a group, and the ways
 * a position gets into one (M7/M8/M10).
 */
import { expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

import { createControl } from './create'
import { visiblePage, writesLanded } from './page'
import { commitNewItem } from './m9'
import { addInComposer, openQuickAdd } from './trips'
import { PATH } from '../routes'

/**
 * Create a master item through M9/M10's own path (spec §2.4). Ends on the
 * new item's editor, which is where a dependency is declared — so a caller
 * building a companion pair calls this twice and wires the second to the
 * first without navigating again — through `commitNewItem`, or the second
 * call's own `m10-add-dependency` click lands in the same transition window
 * `commitNewItem` exists to close.
 */
export async function createMasterItem(page: Page, name: string) {
  await writesLanded(page)
  await page.goto(PATH.items)
  await createControl(page, 'm9-fab').click()
  await visiblePage(page).getByTestId('m10-name').locator('input').fill(name)
  await commitNewItem(page, name)
  await writesLanded(page)
}

/**
 * Create a template through the app's own path (spec §2.4): M7 FAB → scope
 * chooser → name in the same sheet. Ends on the new template's M8 editor,
 * which is where creating hands over to editing.
 */
export async function createTemplate(page: Page, kind: 'template' | 'group', name: string) {
  await createControl(page, 'm7-fab').click()
  await expect(page.getByTestId('m7-kind-chooser')).toBeVisible()
  await page.getByTestId(`m7-kind-${kind}`).click()

  // FR-27.6 one-surface flow: the name field joins the sheet on the pick.
  const field = page.getByTestId('m7-name-field')
  await expect(field).toBeVisible()
  await field.locator('input').fill(name)
  await page.getByTestId('m7-create-commit').click()

  await expect(page.getByTestId('header-title')).toHaveText(name)
  await expect(visiblePage(page).getByTestId('m8-scope-switch')).toBeVisible()
  await writesLanded(page)
}

/**
 * Leave M8 for the list the way a user does — the ADR-011 header chevron,
 * which navigates to meta.parent. Not page.goBack(): history-back across the
 * root→tabs outlet boundary trips the known pre-existing Ionic transition
 * defect (see navigation.spec.ts), which on WebKit under full-suite load
 * leaves the outlet wedged over the page and every later tap times out.
 */
export async function backToTemplateList(page: Page) {
  await page.getByTestId('header-back').click()
  await expect(createControl(page, 'm7-fab')).toBeVisible()
  // Settled, not merely arriving: while the outgoing editor is still fading
  // it counts as visible, and M8 shares the `.section-head` grammar with M7 —
  // a one-shot collection over the class would read both pages at once.
  await expect(visiblePage(page).getByTestId('m8-scope-switch')).toHaveCount(0)
}

/**
 * FR-25.13: type into M8's quick-add and commit — through the create sheet
 * when the inventory lacks the name (FR-24.11).
 */
export async function addPosition(page: Page, name: string) {
  await openQuickAdd(page, 'm8-fab')
  await addInComposer(page, name)
  // The new row is the optimistic signal; the add is a Local Mode write, and
  // the helper returns when it is on the device — a caller's next step may be
  // a reload.
  await expect(
    visiblePage(page).locator('ion-item h2').filter({ hasText: name }).first(),
  ).toBeVisible()
  await writesLanded(page)
}

/** FR-27.1: include a group into the open Ferien-Vorlage via M8's picker. */
export async function includeGroup(page: Page, groupName: string) {
  await visiblePage(page).getByTestId('m8-include-open').click()
  await visiblePage(page)
    .getByTestId('m8-group-picker')
    .locator('.pick')
    .filter({ hasText: groupName })
    .click()
  await writesLanded(page)
}

/** Add one position to an existing group, through M7 → M8. */
export async function addToGroup(page: Page, group: string, item: string) {
  await writesLanded(page)
  await page.goto(PATH.templates)
  await visiblePage(page).getByTestId('m7-scope-group').click()
  await visiblePage(page).locator('ion-item').filter({ hasText: group }).first().click()
  await expect(page.getByTestId('header-title')).toHaveText(group)
  await addPosition(page, item)
}

/**
 * Open a group from M7's *Gruppen* scope; ends on its editor.
 *
 * The row is taken only once the scope has narrowed the list. Under *Alle* a
 * Vorlage's row names the groups it contains, so a row filtered by the group's
 * name would match the Vorlage above it; a click sent while the segment's
 * change is still re-rendering lands on that row as it leaves, and nothing
 * opens. The narrowed list says so itself: one scope draws no section heads.
 */
export async function openGroupFromList(page: Page, group: string) {
  await page.goto(PATH.templates)
  await visiblePage(page).getByTestId('m7-scope-group').click()
  await expect(visiblePage(page).locator('.section-head')).toHaveCount(0)
  await visiblePage(page).locator('ion-item').filter({ hasText: group }).first().click()
  await expect(page.getByTestId('header-title')).toHaveText(group)
}

/**
 * The head stands on M7's and M8's unpadded page between inset cards, so its
 * count must end where the card it names ends, and its name start where the
 * card starts (UX-16, FR-21.11). The card is the head's next sibling; read in
 * one evaluate so both boxes come from the same layout.
 */
export async function expectHeadMeetsCard(head: Locator) {
  await expect(head.locator('.head-count')).toBeVisible()
  const edges = await head.evaluate((h) => {
    const card = h.nextElementSibling!.getBoundingClientRect()
    return {
      count: h.querySelector('.head-count')!.getBoundingClientRect().right,
      name: h.querySelector('.head-name')!.getBoundingClientRect().left,
      cardRight: card.right,
      cardLeft: card.left,
    }
  })
  expect(edges.count).toBeCloseTo(edges.cardRight, 0)
  expect(edges.name).toBeCloseTo(edges.cardLeft, 0)
}
