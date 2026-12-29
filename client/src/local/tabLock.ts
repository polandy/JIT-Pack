/** What only one tab may do: own the Local Mode store (U7), where a second tab waits, and fill the row cache (ADR-112). */

/** The Web Lock every Local Mode tab asks for. */
export const TAB_LOCK_NAME = 'jitpack-local'

type LockCallback = (lock: { name: string } | null) => unknown

/** The part of `navigator.locks` this needs. */
export interface TabLocks {
  request(
    name: string,
    options: { ifAvailable?: boolean },
    callback: LockCallback,
  ): Promise<unknown>
  request(name: string, callback: LockCallback): Promise<unknown>
}

/** Takes the lock `name` where no other tab holds it: resolves to its release, or to `null`. */
export function tryTabLock(name: string, locks: TabLocks): Promise<(() => void) | null> {
  return new Promise((resolve) => {
    locks
      .request(name, { ifAvailable: true }, (lock) => {
        if (!lock) return resolve(null)
        return new Promise<void>((release) => resolve(release))
      })
      .catch(() => resolve(null))
  })
}

/** Resolves once this tab holds the lock for good; `onWaiting(true)` while another tab holds it, `(false)` once taken. */
export async function acquireTabLock(
  onWaiting: (waiting: boolean) => void,
  locks: TabLocks | undefined = globalThis.navigator?.locks,
): Promise<void> {
  if (!locks) return
  // Never settles: the browser releases the lock when the tab goes away.
  const forever = new Promise<void>(() => {})
  const free = await new Promise<boolean>((resolve) => {
    void locks.request(TAB_LOCK_NAME, { ifAvailable: true }, (lock) => {
      resolve(lock !== null)
      return lock ? forever : undefined
    })
  })
  if (free) return
  onWaiting(true)
  await new Promise<void>((resolve) => {
    void locks.request(TAB_LOCK_NAME, () => {
      resolve()
      return forever
    })
  })
  onWaiting(false)
}
