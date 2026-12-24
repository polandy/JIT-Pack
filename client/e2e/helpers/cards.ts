import { expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

import { SUBPIXEL_NOISE_PX, pageSettled } from './page'

/** The one page gutter (design concept, section 2): how far a card and its section head stand off the page's edge. */
export const GUTTER_PX = 16

/** Every width a trip view must hold: the narrowest phone, the reference, a tablet, the rail band and the wide frame. */
export const TRIP_VIEW_WIDTHS = [360, 412, 744, 1024, 1440]

/** One box's distance to the page's two edges, and what it is, so a failure names it. */
interface Inset {
  what: string
  left: number
  right: number
}

interface CardGeometry {
  /** Rows drawn outside any card — none, on a trip view. */
  loose: string[]
  /** The outermost card of every row, and every section head. */
  insets: Inset[]
  /** Elements reaching past the page's edge, and the scroller where it can move sideways. */
  overflowing: string[]
}

/** The geometry of `host`'s rows, cards and heads, all read in one layout pass. */
async function cardGeometry(host: Locator): Promise<CardGeometry> {
  return host.evaluate((content, noise) => {
    const page = content.getBoundingClientRect()
    const drawn = (el: Element) => el.getClientRects().length > 0
    const name = (el: Element) =>
      `${el.tagName.toLowerCase()} ${el.getAttribute('data-testid') ?? el.className}`
    const inset = (el: Element) => {
      const box = el.getBoundingClientRect()
      return { what: name(el), left: box.left - page.left, right: page.right - box.right }
    }
    const rows = [...content.querySelectorAll('ion-item')].filter(drawn)
    const cards = new Set(rows.map((row) => row.closest('.jp-card')))
    const heads = [...content.querySelectorAll('.section-head')].filter(drawn)
    const scroller = content.shadowRoot!.querySelector('.inner-scroll')!
    return {
      loose: rows.filter((row) => !row.closest('.jp-card')).map(name),
      insets: [...[...cards].filter((card) => card !== null), ...heads].map(inset),
      overflowing: [
        ...[...content.querySelectorAll('*')]
          .filter(drawn)
          .map(inset)
          .filter(({ left, right }) => left < -noise || right < -noise)
          .map(({ what }) => what),
        ...(scroller.scrollWidth > scroller.clientWidth ? ['the page scrolls sideways'] : []),
      ],
    }
  }, SUBPIXEL_NOISE_PX)
}

/**
 * Every row of the page stands in a card, every card and section head on the 16 px gutter, and nothing reaches past
 * the page's edge — at every width of {@link TRIP_VIEW_WIDTHS}. `host` is the page's own `ion-content`; `cards` is
 * how many cards the case put on it, so a page that drew none cannot pass.
 */
export async function expectRowsInCards(page: Page, host: Locator, cards: number): Promise<void> {
  for (const width of TRIP_VIEW_WIDTHS) {
    await page.setViewportSize({ width, height: 844 })
    await pageSettled(page)
    // Polled: the frame follows the window's width a render later.
    await expect
      .poll(
        async () => {
          const { loose, insets, overflowing } = await cardGeometry(host)
          const off = insets.filter(({ left, right }) =>
            [left, right].some((side) => Math.abs(side - GUTTER_PX) > 0.01),
          )
          const drawn = insets.filter(({ what }) => what.includes('jp-card')).length
          return { width, drawn, loose, off, overflowing }
        },
        { message: `rows in cards at ${width} px` },
      )
      .toEqual({ width, drawn: cards, loose: [], off: [], overflowing: [] })
  }
}

/** Opens a fold and holds that what stood above it did not move. */
export async function unfoldsInPlace(fold: Locator, above: Locator, unfolded: Locator) {
  // A page still sliding in would be read as a row that moved.
  await pageSettled(fold.page())
  const before = await above.boundingBox()
  await fold.click()
  await expect(unfolded).toBeVisible()
  expect(await above.boundingBox()).toEqual(before)
}
