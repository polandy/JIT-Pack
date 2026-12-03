/** U7: one tab at a time owns the Local Mode store, so two tabs never overwrite each other's rows. */
import { describe, expect, it, vi } from 'vitest'

import { TAB_LOCK_NAME, acquireTabLock, type TabLocks } from '../tabLock'

type Callback = (lock: { name: string } | null) => unknown

/** An exclusive lock manager in memory: one holder, a queue of waiters, release when the holder's promise settles. */
class FakeLocks implements TabLocks {
  private held = false
  private waiters: Callback[] = []

  request(name: string, a: { ifAvailable?: boolean } | Callback, b?: Callback): Promise<unknown> {
    const options = typeof a === 'function' ? {} : a
    const callback = (typeof a === 'function' ? a : b)!
    if (this.held) {
      if (options.ifAvailable) return Promise.resolve(callback(null))
      this.waiters.push(callback)
      return Promise.resolve()
    }
    this.grant(name, callback)
    return Promise.resolve()
  }

  /** Another tab holds the lock until the returned release is called. */
  holdElsewhere(): () => void {
    let release!: () => void
    this.grant(TAB_LOCK_NAME, () => new Promise<void>((r) => (release = r)))
    return () => release()
  }

  private grant(name: string, callback: Callback) {
    this.held = true
    void Promise.resolve(callback({ name })).then(() => {
      this.held = false
      const next = this.waiters.shift()
      if (next) this.grant(name, next)
    })
  }
}

describe('the Local Mode tab lock (FR-19.12)', () => {
  it('is taken at once when no other tab holds it', async () => {
    const onWaiting = vi.fn()

    await acquireTabLock(onWaiting, new FakeLocks())

    expect(onWaiting).not.toHaveBeenCalled()
  })

  it('says it is waiting while another tab holds it, and is taken once that tab lets go', async () => {
    const locks = new FakeLocks()
    const release = locks.holdElsewhere()
    const onWaiting = vi.fn()
    let taken = false

    const acquiring = acquireTabLock(onWaiting, locks).then(() => (taken = true))
    await vi.waitFor(() => expect(onWaiting).toHaveBeenCalledOnce())
    expect(taken).toBe(false)

    release()
    await acquiring
    expect(taken).toBe(true)
  })

  it('keeps the lock for the life of the tab, so a second tab has to wait', async () => {
    const locks = new FakeLocks()
    await acquireTabLock(() => {}, locks)
    const secondWaits = vi.fn()

    void acquireTabLock(secondWaits, locks)

    await vi.waitFor(() => expect(secondWaits).toHaveBeenCalledOnce())
  })

  it('lets the tab in where the browser has no lock manager', async () => {
    const onWaiting = vi.fn()

    await acquireTabLock(onWaiting, undefined)

    expect(onWaiting).not.toHaveBeenCalled()
  })
})
