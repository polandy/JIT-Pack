/**
 * The release this page is, as the build wrote it into `index.html` (vite.config.ts): its version and the text of
 * `whatsnew.md` (G-25). In the document rather than the bundle, so a case can serve another release without a door
 * into the app. Free of imports: the build and the Playwright suite read the id from here.
 */

/** The id of the data block that holds the release. */
export const RELEASE_ELEMENT_ID = 'jitpack-release'

export interface Release {
  /** `git describe` of the build, or `dev`. */
  version: string
  /** `whatsnew.md` as written. */
  whatsNew: string
}

/** The page's release, or null where the document carries none it can read. */
export function readRelease(doc: Document = document): Release | null {
  try {
    const block = doc.getElementById(RELEASE_ELEMENT_ID)?.textContent
    const release = JSON.parse(block ?? 'null') as Partial<Release> | null
    if (typeof release?.version !== 'string' || typeof release.whatsNew !== 'string') return null
    return { version: release.version, whatsNew: release.whatsNew }
  } catch {
    return null
  }
}

/** The data block's text; every `<` is escaped, so no text can end the element. */
export function releaseBlock(release: Release): string {
  return JSON.stringify(release).replace(/</g, '\\u003c')
}
