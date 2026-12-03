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

  /** Another tab holds the lock until it lets go, by settling or by failing. */
  holdElsewhere(): { release(): void; crash(): void } {
    let settle!: { release(): void; crash(): void }
    this.grant(
      TAB_LOCK_NAME,
      () =>
        new Promise<void>((resolve, reject) => {
          settle = { release: () => resolve(), crash: () => reject(new Error('tab crashed')) }
        }),
    )
    return settle
  }

  private grant(name: string, callback: Callback) {
    this.held = true
    const release = () => {
      this.held = false
      const next = this.waiters.shift()
      if (next) this.grant(name, next)
    }
    // A holder that fails lets go too, as a crashed tab's lock is released by the browser.
    void Promise.resolve(callback({ name })).then(release, release)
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
    const holder = locks.holdElsewhere()
    const waiting: boolean[] = []
    let saidWaiting!: () => void
    const waitingSaid = new Promise<void>((r) => (saidWaiting = r))
    let taken = false

    const acquiring = acquireTabLock((w) => {
      waiting.push(w)
      if (w) saidWaiting()
    }, locks).then(() => (taken = true))
    await waitingSaid
    expect(taken).toBe(false)

    holder.release()
    await acquiring
    expect(taken).toBe(true)
    expect(waiting).toEqual([true, false])
  })

  it('is taken once the holding tab crashes, and the waiting notice is cleared', async () => {
    const locks = new FakeLocks()
    const holder = locks.holdElsewhere()
    const waiting: boolean[] = []
    let saidWaiting!: () => void
    const waitingSaid = new Promise<void>((r) => (saidWaiting = r))

    const acquiring = acquireTabLock((w) => {
      waiting.push(w)
      if (w) saidWaiting()
    }, locks)
    await waitingSaid
    holder.crash()
    await acquiring

    expect(waiting).toEqual([true, false])
  })

  it('keeps the lock for the life of the tab, so a second tab has to wait', async () => {
    const locks = new FakeLocks()
    await acquireTabLock(() => {}, locks)
    let secondWaits!: (waiting: boolean) => void
    const waitingSaid = new Promise<boolean>((r) => (secondWaits = r))

    void acquireTabLock((w) => secondWaits(w), locks)

    expect(await waitingSaid).toBe(true)
  })

  it('lets the tab in where the browser has no lock manager', async () => {
    const onWaiting = vi.fn()

    await acquireTabLock(onWaiting, undefined)

    expect(onWaiting).not.toHaveBeenCalled()
  })
})
