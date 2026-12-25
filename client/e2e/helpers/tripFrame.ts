/**
 * The trip frame (ADR-116) as a case drives it: a reader's swipe over a trip
 * view, and where the page head stands once the swipe is over.
 */
import { expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

import { visiblePage } from './page'

/** Where the head stands: `data-head`, which `TripContent` keeps for the suite. */
export const HEAD_WHOLE = 'whole'
export const HEAD_GONE = 'gone'

/** All of an element in view: WebKit clips at a whole pixel, so a ratio of 1 is more than it can answer. */
export const NEARLY_ALL = 0.99

/** The scrolling content of the trip view on screen. */
export function tripContent(page: Page): Locator {
  return visiblePage(page).locator('ion-content[data-head]')
}

/**
 * Scrolls `content` the way a reader does, with a wheel over it, and returns
 * the offset it came to rest at.
 *
 * Only a gesture is finished by the frame, so a case that moves the offset
 * through the scroller's API asserts against a head that was never asked to
 * move. `deltaY` is a wheel's, not an offset: pass more than the slack to
 * reach the end.
 */
export async function swipe(page: Page, content: Locator, deltaY: number): Promise<number> {
  const box = await content.boundingBox()
  if (box === null) throw new Error('nothing to scroll: the content has no box')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  // Settled means the browser says so. WebKit plays a wheel as a smooth
  // scroll, which a busy runner stalls long enough for two equal readings;
  // `scrollend` fires once the whole sequence is over, on both engines, and
  // the listener is attached before the wheel so it cannot miss it. The
  // gesture window is watched from the same moment, for the wait below:
  // waiting for an attribute to be absent is green against a build that never
  // sets it, so the wheel has to be seen opening the window first.
  const ended = await content.evaluateHandle(async (host: HTMLIonContentElement) => {
    const el = await host.getScrollElement()
    const signal = {
      // Still open from a wheel that had nothing to scroll (E2E-M4-150).
      opened: host.hasAttribute('data-scroll-gesture'),
      done: new Promise<void>((resolve) =>
        el.addEventListener('scrollend', () => resolve(), { once: true }),
      ),
    }
    const watch = new MutationObserver(() => {
      if (!host.hasAttribute('data-scroll-gesture')) return
      signal.opened = true
      watch.disconnect()
    })
    watch.observe(host, { attributes: true, attributeFilter: ['data-scroll-gesture'] })
    return signal
  })
  await page.mouse.wheel(0, deltaY)
  await ended.evaluate((signal) => signal.done)
  expect(
    await ended.evaluate((signal) => signal.opened),
    'the wheel opened the gesture window',
  ).toBe(true)
  await ended.dispose()
  // …and the *gesture* has ended too, which is a second thing: until the
  // window closes, a scroll nobody made still counts as the reader's
  // (E2E-M4-135).
  await expect(content).not.toHaveAttribute('data-scroll-gesture')
  // A swipe that ended inside the head is finished by the frame, and only then
  // is the list at rest (ADR-116). In the wide frame there is no such state.
  await expect(content).not.toHaveAttribute('data-head', 'between')
  return (await contentOffset(content)).top
}

/** Where a content's scroller stands right now: its offset and how much of it is left. */
export async function contentOffset(content: Locator): Promise<{ top: number; slack: number }> {
  return content.evaluate(async (host: HTMLIonContentElement) => {
    const el = await host.getScrollElement()
    return { top: el.scrollTop, slack: el.scrollHeight - el.clientHeight }
  })
}

/** Makes a page longer than any screen, whatever it holds: the frame is under test, not the view's rows. */
export async function lengthen(content: Locator) {
  await content.evaluate((host) => {
    const filler = document.createElement('div')
    filler.style.height = '3000px'
    host.append(filler)
  })
}
