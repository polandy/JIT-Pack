/**
 * The trip frame's scroll rule (ADR-116, design concept „The trip frame"):
 * below the wide frame a trip view's head scrolls away with its content, and
 * the reader's own scroll leaves it whole or gone, never half visible.
 *
 * Pure steps, as in `headScroll.ts`: what has to be right is what the rule
 * leaves alone, and a scroll listener is the one place that cannot be reached
 * from a test. Whether the reader was the one scrolling is `gestureAfter`'s.
 */

/** Offsets are fractional and scroll targets are rounded; a pixel either way is arrival. */
const ARRIVED_PX = 1

/** Where the head stands: all of it on screen, part of it, or none. */
export type HeadState = 'whole' | 'between' | 'gone'

/** headStateAt names what an offset leaves of a head that is `head` pixels tall. */
export function headStateAt(top: number, head: number): HeadState {
  if (top < ARRIVED_PX) return 'whole'
  return top > head - ARRIVED_PX ? 'gone' : 'between'
}

/**
 * finishAt answers where a gesture that came to rest has to be taken to: past
 * the head on the way down, to the top on the way up, and nowhere (null) when
 * it did not end inside the head.
 */
export function finishAt(rest: { top: number; head: number; downwards: boolean }): number | null {
  if (rest.head <= 0 || headStateAt(rest.top, rest.head) !== 'between') return null
  return rest.downwards ? rest.head : 0
}

/**
 * tailFor answers how much empty length a page needs under its content for its
 * head to leave. A page that scrolls by less than its head could neither
 * finish the gesture nor be sent back without hiding its last row again; one
 * that does not scroll at all keeps its head. `range` is the scroller's own,
 * the `tail` it already carries included.
 */
export function tailFor(page: { range: number; tail: number; head: number }): number {
  const own = page.range - page.tail
  return own > 0 && own < page.head ? Math.ceil(page.head - own) : 0
}
