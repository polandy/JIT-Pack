/** One tab at a time owns the Local Mode store (U7): a second tab waits, rather than overwriting the first's rows. */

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
