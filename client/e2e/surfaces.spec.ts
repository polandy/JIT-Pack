import {
  addInComposer,
  backToTemplateList,
  createTemplate,
  test,
  expect,
  createTripViaWizard,
  openQuickAdd,
  openLocalSyncDetail,
  SUBPIXEL_NOISE_PX,
} from './fixtures'
import type { Locator, Page } from '@playwright/test'
import { PATH } from './routes'
import { expectSheetBands } from './helpers/ionic'
import { openRowMenu, tripWithRows } from './helpers/m4'
import { visiblePage } from './helpers/page'
import { openLuggage } from './helpers/containers'
import { fabShortfall } from './helpers/reach'

/**
 * Surfaces (UI-Test-Spec §3, G-14; Addendum FR-21.8).
 *
 * The unit suite reads the token tables; these assert what a browser
 * actually painted, because the defect this closes was invisible to every
 * other kind of check. `.group-card` declared `background: var(--ct-mantle)`
 * — a perfectly valid token, sourced from the palette, passing the colour
 * invariant — which happened to be the exact colour of the page behind it.
 * Only a rendered pixel can tell you that a card and its page are the same
 * shade; a stylesheet reads as correct either way.
 */

const MOBILE = { width: 390, height: 844 }

/** A computed property of an element, as the browser resolved it. */
function computed(el: Locator, prop: string) {
  return el.evaluate((node, p) => getComputedStyle(node).getPropertyValue(p).trim(), prop)
}

/**
 * A colour resolved to bytes, whatever notation it was written in.
 *
 * Same reason as in colour-anchors.spec.ts: `color-mix()` computes to
 * `color(srgb …)` and a plain token to `rgb(…)`, so two identical paints
 * compare unequal as strings.
 */
function toBytes(page: Page, value: string): Promise<number[]> {
  return page.evaluate((v) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = v
    ctx.fillRect(0, 0, 1, 1)
    return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3)
  }, value)
}

/**
 * A packing list with one row in it, and the group card that row created.
 *
 * The card only exists once a group does, so an empty trip renders none —
 * which is how the Tag case first failed, on a page that was perfectly
 * correct.
 */
async function cardWithOneRow(page: Page, trip: string) {
  await createTripViaWizard(page, { name: trip, travelers: ['Andy'] })
  await openQuickAdd(page)
  await addInComposer(page, 'Zelt')
  await expect(page.getByTestId('m4-row-Zelt')).toBeVisible()

  const card = page.locator('.group-card').first()
  await expect(card).toBeVisible()
  return card
}

// E2E-G14-01 (G-14/FR-21.8): a card is a plane above the page, not a
// hairline drawn on it.
test('E2E-G14-01: the packing card is painted a different plane than its page @local @g14 @webkit', async ({
  page,
  seedMode,
}) => {
  await seedMode({ mode: 'local' })
  await page.setViewportSize(MOBILE)
  const card = await cardWithOneRow(page, 'Flächentest')

  const cardPaint = await toBytes(page, await computed(card, 'background-color'))
  const pagePaint = await toBytes(
    page,
    await computed(page.locator('ion-content.pack-content'), '--background'),
  )

  // The whole defect in one assertion. Before this the two were both
  // --ct-mantle and this compared equal.
  expect(cardPaint, 'the card is painted the same colour as its page').not.toEqual(pagePaint)

  // And it is genuinely raised, not merely a different colour: the card
  // carries the elevation token rather than a shadow of its own.
  expect(await computed(card, 'box-shadow')).not.toBe('none')
  expect(await computed(card, 'border-radius')).toBe('18px')

  // The card must be raised above the *page*, not above a slab of its own
  // colour. Ionic paints `ion-list` from `--ion-item-background`, which is
  // the card plane — so the list holding these cards had a card-coloured
  // background of its own and every shadow fell onto it. Nothing else here
  // notices: the card/page comparison above stayed green throughout.
  //
  // It also exercises `ion-list:has(.jp-card)` in both engines, which is
  // the whole mechanism and the one part of this PR that depends on `:has()`
  // resolving the same way in Chromium and WebKit.
  const listPaint = await toBytes(
    page,
    await computed(page.locator('ion-list').first(), 'background-color'),
  )
  expect(listPaint, 'the list behind the cards paints the card plane').not.toEqual(cardPaint)
})

// E2E-G14-03 (G-14/FR-21.8): a card gives the *group* an edge, not its
// entries — the rows inside still need a seam between them.
test('E2E-G14-03: rows inside a card keep a seam, and the last one does not @local @g14', async ({
  page,
  seedMode,
}) => {
  await seedMode({ mode: 'local' })
  await page.setViewportSize(MOBILE)
  for (const name of ['Erste Reise', 'Zweite Reise', 'Dritte Reise']) {
    await createTripViaWizard(page, { name, travelers: ['Andy'] })
    await page.goto(PATH.trips)
  }
  await page.getByTestId('trips-filter-planned').click({ force: true })

  const rows = page.locator('.trip-card > ion-item')
  await expect(rows).toHaveCount(3)

  /**
   * The seam as the browser actually drew it, off `.item-inner` inside
   * `ion-item`'s shadow root.
   *
   * Not `--inner-border-width` on the host: reading that passes against
   * `lines="none"` — the very bug this guards against. Ionic drives the line
   * from an attribute selector in its own stylesheet, so the custom property
   * is simply unset on a row nobody styled, and "unset" is not "0".
   */
  const seam = (i: number) =>
    rows
      .nth(i)
      .locator('.item-inner')
      .evaluate((n) => parseFloat(getComputedStyle(n).borderBottomWidth))

  // Turning Ionic's lines off made three trips run together with nothing
  // between them — the card's own edge is the group's boundary and says
  // nothing about where one entry ends.
  expect(await seam(0), 'no seam between two trips in one card').toBeGreaterThan(0)
  expect(await seam(1)).toBeGreaterThan(0)

  // The last row's seam *is* the card's bottom edge, so drawing it too
  // puts a line a hair above the border it duplicates.
  expect(await seam(2), 'the last row draws a line onto the card edge').toBe(0)
})

// E2E-G14-02 (G-14/FR-21.8): elevation is cast in the flavour's ink. In
// Tag the shadow is thrown in the darkest neutral, not in crust — which
// there is a light grey and would cast no shadow at all.
test('E2E-G14-02: the card still casts a shadow in Tag @local @g14', async ({ page, seedMode }) => {
  await seedMode({ mode: 'local', theme: 'day' })
  await page.setViewportSize(MOBILE)
  const card = await cardWithOneRow(page, 'Helltest')

  // Prove the flavour switched before asserting anything about it.
  await expect(page.locator('html')).toHaveClass(/jitpack-day/)

  const shadow = await computed(card, 'box-shadow')
  const drop = /rgba?\(([^)]+)\)(?!.*inset)/.exec(shadow.split('inset').pop() ?? '')
  expect(drop, `no drop shadow in ${shadow}`).not.toBeNull()
  const channels = drop?.[1]
  expect(channels, `no colour channels in ${shadow}`).toBeDefined()
  const ink = channels!
    .split(',')
    .slice(0, 3)
    .reduce((sum, n) => sum + Number(n.trim()), 0)

  const cardBytes = await toBytes(page, await computed(card, 'background-color'))
  expect(
    cardBytes.reduce((a, b) => a + b),
    'the Tag card is not a light surface',
  ).toBeGreaterThan(600)

  // The assertion that matters, and the one this case did not make at
  // first. "Darker than the card" is satisfied by Tag's crust — 676 to
  // the card's 725 — so reusing Nacht's ink passed a test written to
  // catch exactly that. What a shadow has to be is darker than every
  // *surface* in the flavour, sunken plane included; anything lighter is
  // a plane, and planes do not cast shadows.
  const sunken = await toBytes(
    page,
    await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--jp-surface-sunken').trim(),
    ),
  )
  expect(ink, 'the shadow is cast in a colour the palette uses as a surface').toBeLessThan(
    sunken.reduce((a, b) => a + b),
  )
})

// E2E-G14-04 (G-14/FR-21.12): every sheet leaves the same way. Sheets that
// draw the control themselves drift into two designs — the same button, two
// appearances, and nothing recording which was meant. The assertion compares
// two unrelated sheets, because a single sheet's rendering would be green
// either way.
test('E2E-G14-04: two sheets present the same way out @local @g14', async ({ page, seedMode }) => {
  await seedMode({ mode: 'local' })
  await page.setViewportSize(MOBILE)

  await page.goto(PATH.trips)
  await openLocalSyncDetail(page)
  const fromSync = await closeControl(page, 'sync-detail-close')
  await page.getByTestId('sync-detail-close').click()

  await createTripViaWizard(page, { name: 'Samedan 2026', travelers: ['Andy'] })
  await openQuickAdd(page)
  await addInComposer(page, 'Schlafsack')
  await page.getByTestId('m4-row-Schlafsack').click()
  const fromItem = await closeControl(page, 'm5-close')

  expect(fromSync).toEqual(fromItem)
  // …and it is a filled circle, not the ghost half of them had: the fill is
  // a plane rather than the page it sits on.
  expect(fromSync.background).not.toBe('rgba(0, 0, 0, 0)')
})

// E2E-G14-07 (G-14, ARCH-30): every sheet sets its body in by the same
// inset. Forty-one sheets once padded their own bodies at ten values, so two
// sheets opened one after the other put their heads on different lines. Two
// sheets from different families are compared — the sync sheet stood at 18 px
// and M5's at 16 px — and both against the token, because two sheets that
// drifted together would still agree with each other.
test('E2E-G14-07: two sheets set their body in by the same inset @local @g14', async ({
  page,
  seedMode,
}) => {
  await seedMode({ mode: 'local' })
  await page.setViewportSize(MOBILE)

  await page.goto(PATH.trips)
  await openLocalSyncDetail(page)
  const fromSync = await bodyInset(page, 'sync-detail-close')
  await page.getByTestId('sync-detail-close').click()

  await createTripViaWizard(page, { name: 'Samedan 2026', travelers: ['Andy'] })
  await openQuickAdd(page)
  await addInComposer(page, 'Schlafsack')
  await page.getByTestId('m4-row-Schlafsack').click()
  const fromItem = await bodyInset(page, 'm5-close')

  // The drift first: two sheets that disagree are the defect, whatever the
  // token says.
  expect(fromItem).toEqual(fromSync)
  const token = await page.evaluate(() =>
    parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--jp-sheet-inset-x')),
  )
  expect(fromSync).toEqual({ left: token, right: token })
})

/**
 * How far a sheet's head stands in from the sheet's edges, read from its
 * close control: the head spans the body, and the ✕ ends it on the right.
 */
async function bodyInset(page: Page, closeTestid: string) {
  const close = page.getByTestId(closeTestid)
  await expect(close).toBeVisible()
  return close.evaluate((n) => {
    const sheet = n.closest('.sheet-box')!.getBoundingClientRect()
    const head = n.closest('header')!.getBoundingClientRect()
    const own = n.getBoundingClientRect()
    return { left: Math.round(head.left - sheet.left), right: Math.round(sheet.right - own.right) }
  })
}

/** The rendered geometry and fill of a sheet's way out. */
async function closeControl(page: Page, testid: string) {
  const el = page.getByTestId(testid)
  await expect(el).toBeVisible()
  return el.evaluate((n) => {
    const cs = getComputedStyle(n)
    const box = n.getBoundingClientRect()
    return {
      width: Math.round(box.width),
      height: Math.round(box.height),
      radius: cs.borderRadius,
      background: cs.backgroundColor,
      border: cs.borderTopWidth,
    }
  })
}

/** How far `el` pokes past the right edge of its parent, in CSS pixels. */
function overhang(el: Locator) {
  return el.evaluate((n) => {
    const own = n.getBoundingClientRect()
    const column = n.parentElement!.getBoundingClientRect()
    return own.right - column.right
  })
}

// E2E-G14-05 (G-14/FR-21.8): a segment given a side margin stays inside its
// column. Ionic sizes `ion-segment` `width: 100%`, so a margin pushes it past
// the column by the margin's width and the scroller cuts its right end off
// straight — on a tablet, and 14 px past a 390 px phone screen too. Both
// viewports, because the tablet column is where it reads as a defect and the
// phone is where it is easy to miss. M7's segment is the one with a margin.
for (const viewport of [MOBILE, { width: 1180, height: 820 }]) {
  test(`E2E-G14-05: a segment with a margin stays inside its column at ${viewport.width}px @local @g14`, async ({
    page,
    seedMode,
  }) => {
    await seedMode({ mode: 'local' })
    await page.setViewportSize(viewport)

    // M7 only draws its segment once there is something to filter.
    await page.goto(PATH.templates)
    await createTemplate(page, 'template', 'Fotoreise')
    await backToTemplateList(page)
    const templates = visiblePage(page).getByTestId('m7-scope-segment')
    await expect(templates).toBeVisible()
    expect(await overhang(templates), "M7's segment runs past its column").toBeLessThanOrEqual(
      SUBPIXEL_NOISE_PX,
    )
  })
}

// E2E-G14-06 (G-14/FR-21.8, UX-22): a row menu is a sheet, and looks like one,
// its entries in G-14's three bands. Every
// row menu is an `ion-action-sheet`, and Material draws it as a flat, square
// slab beside the app's own rounded sheets — two designs for one gesture.
// Compared against M5's sheet as rendered, not against the stylesheet: the
// corner, the plane and the title's type.
test('E2E-G14-06: a row menu wears the same sheet as M5 @local @g14', async ({
  page,
  seedMode,
}) => {
  await seedMode({ mode: 'local' })
  await page.setViewportSize(MOBILE)

  await tripWithRows(page, ['Zelt'], 'Samedan')
  await openRowMenu(page, 'Zelt')
  const menu = page.locator('ion-action-sheet')
  // G-14's bands (UX-22): what the row does now, the flag about later, and
  // the removal alone, each after a hairline.
  await expectSheetBands(menu, {
    acts: ['Change the amount', 'Pack', 'Do not pack this', 'Buy there'],
    flags: ['Late packer on'],
    destructive: ['Remove from the list'],
  })
  const group = menu.locator('.action-sheet-group').first()
  const fromMenu = {
    corner: await computed(group, 'border-top-left-radius'),
    plane: await toBytes(page, await computed(group, 'background-color')),
    title: await typeOf(menu.locator('.action-sheet-title')),
  }
  await menu.getByRole('button', { name: 'Cancel' }).click()
  await expect(menu).toHaveCount(0)

  await page.getByTestId('m4-row-Zelt').click()
  const sheet = page.getByTestId('m5-modal')
  await expect(sheet.locator('.jp-sheet-title')).toBeVisible()
  const corner = await sheet.evaluate((n) =>
    getComputedStyle(n.shadowRoot!.querySelector('.modal-wrapper')!).borderTopLeftRadius.trim(),
  )
  const plane = await sheet.evaluate((n) =>
    getComputedStyle(n.shadowRoot!.querySelector('.modal-wrapper')!).backgroundColor.trim(),
  )

  expect(fromMenu.corner).toBe(corner)
  expect(fromMenu.corner).not.toBe('0px')
  expect(fromMenu.plane).toEqual(await toBytes(page, plane))
  expect(fromMenu.title).toEqual(await typeOf(sheet.locator('.jp-sheet-title')))
})

/** The type a title was rendered in. */
function typeOf(el: Locator) {
  return el.evaluate((n) => {
    const cs = getComputedStyle(n)
    return { family: cs.fontFamily, size: cs.fontSize, weight: cs.fontWeight }
  })
}

// E2E-G14-08 (FR-25.11h, D8): every list under a FAB leaves room below its
// last child for the FAB's whole footprint, so the last row scrolls clear of
// the ＋. Measured as the scroller's own room, which holds whatever the list's
// length — M2, M7, M9 and M11 had none, and their last row stayed under it.
test('E2E-G14-08: M2, M7, M9 and M11 scroll their last row clear of the FAB @local', async ({
  page,
  seedMode,
}) => {
  await seedMode({ mode: 'local' })
  await createTripViaWizard(page, { name: 'Raumprobe' })
  await openLuggage(page)
  const screens: [string, string | null][] = [
    ['m11-fab', null],
    ['trips-new', PATH.trips],
    ['m7-fab', PATH.templates],
    ['m9-fab', PATH.items],
  ]
  for (const [fab, path] of screens) {
    if (path) await page.goto(path)
    const live = visiblePage(page)
    await expect(live.getByTestId(fab)).toBeVisible()
    expect(
      await fabShortfall(live.locator('ion-content').first(), live.getByTestId(fab)),
      fab,
    ).toBe(0)
  }
})
