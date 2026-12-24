import type { Locator } from '@playwright/test'
import { SUBPIXEL_NOISE_PX } from './page'

/** A thumb's target (D8, G-6): a control answers a tap anywhere in this square around its centre. */
export const THUMB = 44

/**
 * Which of the four points just inside a {@link THUMB} square around the control's centre still land on it —
 * `elementFromPoint`, so an overlay that widens the target counts and a neighbour drawn over it does not.
 */
export async function reach(control: Locator): Promise<string[]> {
  return control.evaluate((node, side) => {
    const box = node.getBoundingClientRect()
    const [x, y] = [box.left + box.width / 2, box.top + box.height / 2]
    const off = side / 2 - 1
    const probes: [string, number, number][] = [
      ['above', x, y - off],
      ['below', x, y + off],
      ['left', x - off, y],
      ['right', x + off, y],
    ]
    return probes
      .filter(([, px, py]) => node.contains(document.elementFromPoint(px, py)))
      .map(([name]) => name)
  }, THUMB)
}

/** All four sides: what {@link reach} returns for a control that meets {@link THUMB}. */
export const EVERY_SIDE = ['above', 'below', 'left', 'right']

/**
 * How far the page's list still falls short of scrolling clear of its FAB (FR-25.11h, D8): the FAB's footprint
 * above the content's bottom edge, less the room the scroller leaves below its last child. Zero when it clears.
 */
export async function fabShortfall(content: Locator, fab: Locator): Promise<number> {
  const top = (await fab.boundingBox())!.y
  return content.evaluate(
    (node, { fabTop, noise }) => {
      const scroller = (node.shadowRoot?.querySelector('.inner-scroll') ?? node) as HTMLElement
      const room = parseFloat(getComputedStyle(scroller).paddingBottom)
      return Math.max(0, Math.ceil(node.getBoundingClientRect().bottom - fabTop - room - noise))
    },
    { fabTop: top, noise: SUBPIXEL_NOISE_PX },
  )
}
