import type { BrowserContext, Page } from '@playwright/test'

/** Install a Storage API whose answer is decided here, and count the asks. */
export async function stubStorage(
  target: Page | BrowserContext,
  { granted }: { granted: boolean },
): Promise<void> {
  await target.addInitScript((persisted: boolean) => {
    const counter = window as unknown as { __persistAsks: number }
    counter.__persistAsks = 0
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: {
        persisted: () => Promise.resolve(persisted),
        persist: () => {
          counter.__persistAsks += 1
          return Promise.resolve(persisted)
        },
        estimate: () => Promise.resolve({ usage: 12_000_000, quota: 980_000_000 }),
      },
    })
  }, granted)
}

/** How often this document asked for persistent storage. */
export const asksSeen = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as { __persistAsks: number }).__persistAsks)
