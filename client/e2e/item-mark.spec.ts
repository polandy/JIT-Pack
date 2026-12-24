import type { Page } from '@playwright/test'

import {
  addInComposer,
  test,
  expect,
  createTripViaWizard,
  createTemplate,
  addPosition,
  openQuickAdd,
  visiblePage,
  useReducedMotion,
  SUBPIXEL_NOISE_PX,
} from './fixtures'
import { fillIonic } from './helpers/ionic'
import { WIDE_PNG } from './helpers/images'
import { openCluster } from './helpers/m4'
import { backToInventory, commitNewItem, createItem } from './helpers/m9'
import { PATH } from './routes'

/**
 * §3.28 — the item mark (FR-28.1–28.11, UI-Spec G-15).
 *
 * What only an end-to-end case can see here is the *column*: the ladder of
 * FR-28.4 is per-surface, so a screen keeping its rung says nothing about the
 * others, and the promise that names stay aligned is a promise about painted
 * pixels rather than about a computed property.
 *
 * Local Mode throughout (FR-28.11): index, scoring and font are client
 * assets, and the mode with no server is where a rule that quietly moved
 * server-side would show up.
 *
 * Reduced motion, like the other sheet-driven units: what is asserted is the
 * outcome, never the length of a transition.
 */
useReducedMotion(test)

/** The picker's search is a plain <input>, not an Ionic field — no hydration
 *  to wait for, and fillIonic's `hydrated` guard would never resolve. */
async function search(page: Page, value: string) {
  const input = page.getByTestId('mark-search')
  await input.fill(value)
  await expect(input).toHaveValue(value)
}

/** Open M10's picker from the mark row and wait for it to have presented. */
async function openPicker(page: Page) {
  await visiblePage(page).getByTestId('m10-mark').click()
  await expect(page.getByTestId('mark-picker')).toBeVisible()
}

/**
 * Close the picker through its own ✕.
 *
 * Not Escape: a sheet dismissed while it is still presenting leaves a live
 * `ion-modal` over the page, and the next tap lands on the backdrop — the
 * exact false-green that cost E2E-M8-23 a day (log: FR-27.15).
 */
async function closePicker(page: Page) {
  await page
    .getByTestId('mark-picker')
    .getByLabel(/close|schliessen|schließen/i)
    .click()
  await expect(page.locator('ion-modal.show-modal')).toHaveCount(0)
}

/**
 * Add a trip row *from the master item* — through the composer's suggestion,
 * so the row inherits the mark the item already carries (FR-28.7).
 */
async function addFromInventory(page: Page, name: string) {
  await openQuickAdd(page)
  await page.getByTestId('quick-add-input').locator('input').fill(name)
  await page.getByTestId('quick-add-suggestion').filter({ hasText: name }).first().click()
  await expect(page.getByTestId(`m4-row-${name}`)).toBeVisible()
}

/**
 * Add a row whose item carries no mark. The composer's sheet creates a bare
 * item (name only, FR-24.11), which has no mark — the rendering under test
 * is an unmarked row.
 */
async function addUnmarked(page: Page, name: string) {
  await openQuickAdd(page)
  await addInComposer(page, name)
  await expect(page.getByTestId(`m4-row-${name}`)).toBeVisible()
}

const m9Row = (page: Page, name: string) =>
  visiblePage(page).getByTestId('m9-row').filter({ hasText: name })

test.describe('§3.28 the item mark', () => {
  test.slow()

  test.beforeEach(async ({ seedMode, page }) => {
    await seedMode({ mode: 'local' })
    await page.goto(PATH.items)
  })

  // E2E-M10-11 (FR-28.2/28.3/28.11): the picker and its three cases, which
  // is the whole reason the feature is worth building.
  test('E2E-M10-11: the picker suggests, searches, and never fills in for you @local @m10', async ({
    page,
  }) => {
    // The hit.
    await visiblePage(page).getByTestId('m9-fab').click()
    await fillIonic(visiblePage(page).getByTestId('m10-name'), 'Zahnbürste')
    await openPicker(page)
    await expect(page.getByTestId('mark-suggestion').first()).toHaveText('🪥')

    // The search reads keywords, not Unicode names: neither of these is
    // called „Regen" in any catalogue.
    await search(page, 'regen')
    await expect(page.getByTestId('mark-tile').filter({ hasText: '🧥' })).toBeVisible()

    // The named empty result, rather than an empty grid that reads as a gap.
    await search(page, 'xyzzy')
    await expect(page.getByTestId('mark-tile')).toHaveCount(0)
    await expect(page.getByTestId('mark-no-result')).toBeVisible()

    // A facet browses without typing.
    await search(page, '')
    await page.getByTestId('mark-facet-camping').click()
    await expect(page.getByTestId('mark-tile').filter({ hasText: '⛺' })).toBeVisible()
    await expect(page.getByTestId('mark-tile').filter({ hasText: '🪥' })).toHaveCount(0)

    await closePicker(page)

    // The skewed hit, asserted *positively*: „Stirnlampe" suggests a torch,
    // and the item is saved unmarked because nothing was tapped. The empty
    // slot on the row is the positive signal — the case cannot pass by the
    // picker merely being slow.
    await commitNewItem(page, 'Zahnbürste')
    await backToInventory(page)
    await expect(m9Row(page, 'Zahnbürste').getByTestId('item-mark')).toHaveCount(0)

    await visiblePage(page).getByTestId('m9-fab').click()
    await fillIonic(visiblePage(page).getByTestId('m10-name'), 'Stirnlampe')
    await openPicker(page)
    await expect(page.getByTestId('mark-suggestion').first()).toHaveText('🔦')
    await closePicker(page)
    // Untapped means unset: the editor's row still says „none".
    await expect(visiblePage(page).getByTestId('m10-mark')).not.toContainText('🔦')

    // The empty result of a *name*, said out loud rather than rendered blank.
    await fillIonic(visiblePage(page).getByTestId('m10-name'), 'Zwischenringe')
    await openPicker(page)
    await expect(page.getByTestId('mark-suggestion')).toHaveCount(0)
    await expect(page.getByTestId('mark-no-suggestion')).toBeVisible()
    await closePicker(page)
  })

  // E2E-M10-12 (FR-28.2): removal is its own worded action, and it is offered
  // only when there is something to remove.
  test('E2E-M10-12: a mark is removed by saying so, not by choosing an empty tile @local @m10', async ({
    page,
  }) => {
    await createItem(page, 'Zelt', { mark: '⛺' })
    await backToInventory(page)
    await expect(m9Row(page, 'Zelt').getByTestId('item-mark')).toHaveText('⛺')

    await m9Row(page, 'Zelt').click()
    await expect(page.getByTestId('header-title')).toHaveText('Zelt')
    await openPicker(page)
    await page.getByTestId('mark-remove').click()
    await expect(page.locator('ion-modal.show-modal')).toHaveCount(0)

    await backToInventory(page)
    await expect(m9Row(page, 'Zelt').getByTestId('item-mark')).toHaveCount(0)

    // And the action is gone with the mark it removed.
    await m9Row(page, 'Zelt').click()
    await openPicker(page)
    await expect(page.getByTestId('mark-remove')).toHaveCount(0)
  })

  // E2E-M9-07 (FR-28.1/28.4/28.7): the inventory rung, and the inheritance —
  // one edit, two surfaces, nothing copied.
  test('E2E-M9-07: a trip row inherits the mark and never copies it @local @m9', async ({
    page,
  }) => {
    await createItem(page, 'Zelt', { mark: '⛺' })
    await backToInventory(page)

    const trip = await createTripViaWizard(page, { name: 'Markenprobe', travelers: ['Andy'] })
    await addFromInventory(page, 'Zelt')
    // A row whose item has no mark (FR-28.7) shows the empty slot rather
    // than a placeholder.
    await addUnmarked(page, 'Zwischenringe')
    await page.keyboard.press('Escape')

    await expect(page.getByTestId('m4-row-Zelt').getByTestId('item-mark')).toHaveText('⛺')
    const unmarked = page.getByTestId('m4-row-Zwischenringe')
    await expect(unmarked.getByTestId('item-mark')).toHaveCount(0)
    await expect(unmarked.getByTestId('item-mark-slot')).toBeVisible()

    // One edit on the master item, seen on both surfaces — which is only
    // possible because the trip row stores nothing.
    await page.goto(PATH.items)
    await m9Row(page, 'Zelt').click()
    await openPicker(page)
    await search(page, 'rucksack')
    await page.getByTestId('mark-tile').filter({ hasText: '🎒' }).click()
    await expect(page.locator('ion-modal.show-modal')).toHaveCount(0)
    await backToInventory(page)
    await expect(m9Row(page, 'Zelt').getByTestId('item-mark')).toHaveText('🎒')

    // Straight to the trip's own path: reopening it through M2 makes the
    // case depend on the trip list's rendering, which is E2E-M2's subject.
    await page.goto(trip)
    await expect(page.getByTestId('m4-row-Zelt').getByTestId('item-mark')).toHaveText('🎒')
  })

  // E2E-M4-48 (FR-28.4/25.1): a per-person item is named once, on the
  // cluster head — so that is where its mark has to be. Without it, the one
  // kind of row a family list is made of (jackets, socks, toothbrushes ×3)
  // would lose its scan aid exactly when it is shared.
  test('E2E-M4-48: a per-person cluster carries the mark on its head @local @m4', async ({
    page,
  }) => {
    await createItem(page, 'Zelt', { mark: '⛺' })
    await backToInventory(page)

    // A group with Zelt as a per-person position (FR-25.1) …
    await page.goto(PATH.templates)
    await createTemplate(page, 'group', 'Camping')
    await addPosition(page, 'Zelt')
    await visiblePage(page).locator('ion-item h2').filter({ hasText: 'Zelt' }).first().click()
    await expect(page.getByTestId('m8-position-sheet')).toBeVisible()
    await page.getByTestId('m8-details').click()
    await page.getByTestId('m8-assign-person').click()
    await expect(page.getByTestId('m8-assign-person')).toHaveClass(/sel/)
    await page.getByTestId('m8-position-close').click()
    await expect(page.getByTestId('m8-position-sheet')).toHaveCount(0)

    // … generated for two travelers is a cluster of two.
    await page.goto(PATH.newTrip)
    await page.getByTestId('wizard-name').locator('input').fill('Clusterprobe')
    await page.getByTestId('wizard-next').click()
    await expect(page.getByTestId('wizard-step-2')).toBeVisible()
    for (const name of ['Andy', 'Sia']) {
      await page.getByTestId('wizard-add-traveler').click()
      await page.getByTestId('wizard-traveler-name').last().locator('input').fill(name)
    }
    await page.getByTestId('wizard-next').click()
    await expect(page.getByTestId('wizard-step-3')).toBeVisible()
    await visiblePage(page)
      .getByTestId('wizard-section-groups')
      .locator('ion-item')
      .filter({ hasText: 'Camping' })
      .first()
      .locator('ion-checkbox')
      .click()
    await page.getByTestId('wizard-next').click()
    await expect(page.getByTestId('wizard-step-4')).toBeVisible()
    await page.getByTestId('wizard-create').click()

    // FR-25.23: the cluster is shut, so the children have to be asked for.
    await openCluster(page, 'Zelt')
    await expect(page.getByTestId('m4-child-Zelt-Andy')).toBeVisible()
    await expect(page.getByTestId('m4-child-Zelt-Sia')).toBeVisible()
    // The head names the item once and carries its mark; the children name
    // the travelers and carry none (one tent, not three).
    const head = page.getByTestId('m4-cluster-Zelt')
    await expect(head.getByTestId('item-mark')).toHaveText('⛺')
    await expect(page.getByTestId('m4-child-Zelt-Andy').getByTestId('item-mark')).toHaveCount(0)
  })

  // E2E-G15-01 (FR-28.4): the two ladders in one run, and the alignment the
  // empty slot exists for.
  test('E2E-G15-01: the ladder differs per surface and the column stays aligned @local @g15', async ({
    page,
  }) => {
    await createItem(page, 'Zelt', { mark: '⛺' })
    await backToInventory(page)
    await createItem(page, 'Zwischenringe')
    await backToInventory(page)

    // M9 never ends in nothing: an unmarked item falls back to the tag
    // initial, so the column keeps its width (ADR-014's tile).
    await expect(m9Row(page, 'Zelt').getByTestId('item-mark')).toHaveText('⛺')
    await expect(m9Row(page, 'Zwischenringe').getByTestId('item-mark-initial')).toBeVisible()

    await createTripViaWizard(page, { name: 'Leiterprobe', travelers: ['Andy'] })
    await addFromInventory(page, 'Zelt')
    await addFromInventory(page, 'Zwischenringe')
    await page.keyboard.press('Escape')

    // M4 falls back to *nothing* — no letter tile — and the empty slot holds
    // its width, which is the whole reason it is rendered at all.
    const marked = page.getByTestId('m4-row-Zelt').getByTestId('item-mark-slot')
    const bare = page.getByTestId('m4-row-Zwischenringe').getByTestId('item-mark-slot')
    await expect(
      page.getByTestId('m4-row-Zwischenringe').getByTestId('item-mark-initial'),
    ).toHaveCount(0)

    const markedBox = await marked.boundingBox()
    const bareBox = await bare.boundingBox()
    expect(markedBox?.width).toBeGreaterThan(0)
    expect(bareBox?.width).toBeCloseTo(markedBox!.width, 0)
  })

  // E2E-G15-02 (FR-28.5): the mark is presentational. Asserted through the
  // accessibility tree, because the failure mode is a screen reader
  // announcing "tent Zelt".
  test('E2E-G15-02: a marked row’s accessible name is the item name alone @local @g15', async ({
    page,
  }) => {
    await createItem(page, 'Zelt', { mark: '⛺' })
    await backToInventory(page)

    // In the DOM…
    await expect(m9Row(page, 'Zelt').getByTestId('item-mark')).toHaveText('⛺')

    // …and out of the accessibility tree, which is the actual promise: a
    // screen reader must announce "Zelt", not "tent Zelt".
    const tree = await m9Row(page, 'Zelt').ariaSnapshot()
    expect(tree).toContain('Zelt')
    expect(tree).not.toContain('⛺')
  })

  // E2E-M5-15 (FR-28.4/28.7): the sheet's identity slot, and the fact that
  // the mark is not editable there — it belongs to the master item.
  test('E2E-M5-15: the M5 sheet shows the mark and does not offer to change it @local @m5 @webkit', async ({
    page,
  }) => {
    await createItem(page, 'Zelt', { mark: '⛺' })
    await backToInventory(page)

    await createTripViaWizard(page, { name: 'Blattprobe', travelers: ['Andy'] })
    await addFromInventory(page, 'Zelt')
    await addUnmarked(page, 'Zwischenringe')
    await page.keyboard.press('Escape')

    await page.getByTestId('m4-row-Zelt').click()
    await expect(page.getByTestId('m5-sheet')).toBeVisible()
    await expect(page.getByTestId('m5-sheet').getByTestId('item-mark')).toHaveText('⛺')
    // M10 owns the mark (FR-28.7): the sheet has no picker.
    await expect(page.getByTestId('m5-sheet').getByTestId('m10-mark')).toHaveCount(0)
    await expect(page.getByTestId('mark-picker')).toHaveCount(0)
    await page.getByTestId('m5-close').click()
    await expect(page.getByTestId('m5-sheet')).toHaveCount(0)

    // An unmarked row has no mark, and the sheet has no column to hold a slot
    // for: the title is the first thing on the line, not 44px of blank. The
    // rendered name is the positive signal the absent slot is asserted beside.
    // Closing the sheet is a route *replace* (ADR-012), and on WebKit both
    // M4 pages sit in the outlet for a moment, neither yet hidden — so the
    // row is awaited to be unique before it is clicked (strict mode does not
    // retry on its own).
    const unmarkedRow = visiblePage(page).getByTestId('m4-row-Zwischenringe')
    await expect(unmarkedRow).toHaveCount(1)
    await unmarkedRow.click()
    await expect(page.getByTestId('m5-sheet').getByTestId('m5-name')).toHaveText('Zwischenringe')
    await expect(page.getByTestId('m5-sheet').getByTestId('item-mark-slot')).toHaveCount(0)
  })
  // E2E-G15-03 (FR-28.4, D6): M9's media column is one 40 px slot — photo,
  // mark, tag initial or the empty slot under its own heading — so every name
  // starts at one x, and a mark is a glyph inside the slot, not the slot.
  test('E2E-G15-03: every M9 row holds one 40 px media slot and its name starts where the others do @local @g15', async ({
    page,
  }) => {
    await createItem(page, 'Fernglas')
    await visiblePage(page)
      .getByTestId('m10-photo-file')
      .setInputFiles({ name: 'wide.png', mimeType: 'image/png', buffer: WIDE_PNG })
    await expect(visiblePage(page).getByTestId('m10-photo-preview')).toBeVisible()
    await backToInventory(page)
    await createItem(page, 'Zelt', { mark: '⛺' })
    await backToInventory(page)
    await createItem(page, 'Zwischenringe')
    await backToInventory(page)
    await createItem(page, 'Stativ', { tags: ['Technik'] })
    await backToInventory(page)

    const names = ['Fernglas', 'Zelt', 'Zwischenringe', 'Stativ']
    // Each rung is on screen, so the boxes below measure all four.
    await expect(m9Row(page, 'Fernglas').locator('img.item-thumbnail')).toBeVisible()
    await expect(m9Row(page, 'Zelt').getByTestId('item-mark')).toHaveText('⛺')
    await expect(m9Row(page, 'Zwischenringe').getByTestId('item-mark-initial')).toBeVisible()
    await expect(m9Row(page, 'Stativ').getByTestId('item-mark-slot')).toHaveText('')

    for (const name of names) {
      const box = await m9Row(page, name).locator('.row-mark').boundingBox()
      expect(Math.abs(box!.width - 40), name).toBeLessThanOrEqual(SUBPIXEL_NOISE_PX)
      expect(Math.abs(box!.height - 40), name).toBeLessThanOrEqual(SUBPIXEL_NOISE_PX)
    }
    const starts = await Promise.all(
      names.map(async (name) => (await m9Row(page, name).locator('h2').boundingBox())!.x),
    )
    expect(new Set(starts).size).toBe(1)
    const glyph = await m9Row(page, 'Zelt').getByTestId('item-mark').boundingBox()
    expect(glyph!.height).toBeLessThanOrEqual(28 + SUBPIXEL_NOISE_PX)
  })
})
