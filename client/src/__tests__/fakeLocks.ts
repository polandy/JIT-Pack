/** The browser's Web Locks in memory, for the specs of what only one tab may do. */
import { TAB_LOCK_NAME, type TabLocks } from '@/local/tabLock'

type Callback = (lock: { name: string } | null) => unknown

/** An exclusive lock manager in memory: one holder, a queue of waiters, release when the holder's promise settles. */
export class FakeLocks implements TabLocks {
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
