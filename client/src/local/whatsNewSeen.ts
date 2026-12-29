/**
 * The last version each account on this device was told the news of (G-25, ADR-117). Device-local: Local Mode has no
 * server to keep it on.
 */

const STORAGE_KEY = 'jitpack_whatsnew_seen'

/** The entry of a page nobody signed in on: Local Mode, Single-User, or a login still to come. */
const ANONYMOUS = ''

function readAll(): Record<string, string> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    return stored && typeof stored === 'object' && !Array.isArray(stored)
      ? (stored as Record<string, string>)
      : {}
  } catch {
    return {}
  }
}

function writeAll(seen: Record<string, string>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(seen))
  } catch {
    // A device that refuses storage has no version stored, so it is never shown the news.
  }
}

/** The version `account` last saw, or null when none is stored. */
export function loadSeenVersion(account: string | null): string | null {
  const version = readAll()[account ?? ANONYMOUS]
  return typeof version === 'string' ? version : null
}

/** Records that `account` has been told the news up to `version`. */
export function storeSeenVersion(account: string | null, version: string): void {
  writeAll({ ...readAll(), [account ?? ANONYMOUS]: version })
}

/**
 * Forgets the signed-out entry. On a device people sign in on, it would raise the news before the login, for nobody.
 */
export function dropAnonymousSeen(): void {
  const { [ANONYMOUS]: anonymous, ...accounts } = readAll()
  if (anonymous !== undefined) writeAll(accounts)
}
