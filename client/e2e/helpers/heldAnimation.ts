import type { Page } from '@playwright/test'

type HeldWindow = Window & { releaseAnimations?: () => void }

/** What Ionic animates, by the class of the element that moves. */
export const SLIDING = {
  modal: 'modal-wrapper',
  actionSheet: 'action-sheet-wrapper',
  page: 'ion-page',
} as const

/** Keep every animation of `sliding` started from now on halfway until {@link releaseAnimations}. */
export async function holdAnimations(
  page: Page,
  sliding: (typeof SLIDING)[keyof typeof SLIDING],
): Promise<void> {
  await page.evaluate((slidingClass) => {
    const play = Animation.prototype.play
    const held: Animation[] = []
    Animation.prototype.play = function (this: Animation) {
      const target = this.effect instanceof KeyframeEffect ? this.effect.target : null
      if (!target?.classList.contains(slidingClass)) return play.call(this)
      this.currentTime = Number(this.effect?.getComputedTiming().duration) / 2
      held.push(this)
    }
    ;(window as HeldWindow).releaseAnimations = () => {
      Animation.prototype.play = play
      for (const animation of held) play.call(animation)
    }
  }, sliding)
}

export const releaseAnimations = (page: Page) =>
  page.evaluate(() => (window as HeldWindow).releaseAnimations?.())
