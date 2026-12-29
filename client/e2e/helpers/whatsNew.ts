/** The release a page is served as (G-25): its version and text, in place of the build's own. */
import type { Page } from '@playwright/test'

import { RELEASE_ELEMENT_ID, releaseBlock } from '../../src/lib/release'

const SEEN_KEY = 'jitpack_whatsnew_seen'

/** One version's section of `whatsnew.md`, the same titles in both languages; no titles is a quiet release. */
export function newsSection(version: string, ...titles: string[]): string {
  if (!titles.length) return `## ${version}\nnothing visible: upkeep only\n`
  const points = titles.map(
    (title) =>
      `- **${title}.** This is the sentence that says how it works now. \`Trips > a trip\``,
  )
  return [`## ${version}`, '### de', ...points, '### en', ...points, ''].join('\n')
}

/** Serves every document from now on as `version` with `sections`; call again for an update or a rollback. */
export async function serveRelease(
  page: Page,
  version: string,
  sections: string[] = [],
): Promise<void> {
  const whatsNew = ["# What's new", 'languages: de, en', 'since: 0.1.0', '', ...sections].join('\n')
  const block = new RegExp(`(<script[^>]*id="${RELEASE_ELEMENT_ID}"[^>]*>)[^<]*(</script>)`)
  await page.unrouteAll({ behavior: 'wait' })
  await page.route('**/*', async (route) => {
    if (route.request().resourceType() !== 'document') return route.fallback()
    const response = await route.fetch()
    const html = await response.text()
    if (!block.test(html)) throw new Error('the document carries no release block')
    const body = html.replace(
      block,
      (_, open: string, close: string) => open + releaseBlock({ version, whatsNew }) + close,
    )
    return route.fulfill({ response, body })
  })
}

/** The version this device stored as seen by `account`, by default nobody signed in; null for none. */
export function seenVersion(page: Page, account = ''): Promise<string | null> {
  return page.evaluate(
    ([key, who]) =>
      (JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, string>)[who] ?? null,
    [SEEN_KEY, account] as const,
  )
}

/** Boots the device as one whose `account` last saw `version`, unless it has stored its own answer since. */
export async function seedSeen(page: Page, version: string, account = ''): Promise<void> {
  await page.addInitScript(
    ([key, seen]) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, seen)
    },
    [SEEN_KEY, JSON.stringify({ [account]: version })] as const,
  )
}
