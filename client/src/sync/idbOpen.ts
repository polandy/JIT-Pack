/** The one IndexedDB open (C7): it always settles — blocked, timed out or open — and yields to a newer version. */

/** How long one open may take: generous for a slow cold start, bounded so the boot path never waits for ever. */
export const OPEN_TIMEOUT_MS = 8_000

/** Why a database could not be opened — the two cases IndexedDB never reports. */
export type DatabaseOpenFailure = 'blocked' | 'timeout'

/** An open IndexedDB never answered: `blocked` by a connection at another version, or `timeout`. */
export class DatabaseUnavailableError extends Error {
  constructor(public readonly failure: DatabaseOpenFailure) {
    super(`storage ${failure}`)
    this.name = 'DatabaseUnavailableError'
  }
}

/** Timer seam: runs `fn` after `ms` and returns the canceller. */
export type StartTimer = (ms: number, fn: () => void) => () => void

/** Real timers, used wherever no seam was supplied. */
export const defaultStartTimer: StartTimer = (ms, fn) => {
  const handle = setTimeout(fn, ms)
  return () => clearTimeout(handle)
}

/** What one open needs to know. */
export interface OpenDatabaseOptions {
  name: string
  version: number
  /** Creates what a newer version needs; runs inside the upgrade transaction. */
  upgrade: (db: IDBDatabase) => void
  /** Runs after the connection closed itself for a newer version, so the caller drops it. */
  onClosed?: () => void
  openTimeoutMs?: number
  startTimer?: StartTimer
}

/** Opens a database, and always settles. */
export function openDatabase(options: OpenDatabaseOptions): Promise<IDBDatabase> {
  const startTimer = options.startTimer ?? defaultStartTimer
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(options.name, options.version)
    const cancelDeadline = startTimer(options.openTimeoutMs ?? OPEN_TIMEOUT_MS, () =>
      reject(new DatabaseUnavailableError('timeout')),
    )
    req.onupgradeneeded = () => options.upgrade(req.result)
    req.onsuccess = () => {
      cancelDeadline()
      const db = req.result
      // A newer build in another tab is waiting for this connection; holding it would block that tab's open.
      db.onversionchange = () => {
        db.close()
        options.onClosed?.()
      }
      resolve(db)
    }
    req.onerror = () => {
      cancelDeadline()
      reject(req.error)
    }
    // It may yet be released, but nothing here can make that happen, and waiting is the failure this ends.
    req.onblocked = () => {
      cancelDeadline()
      reject(new DatabaseUnavailableError('blocked'))
    }
  })
}
