/** U7: one tab at a time owns the Local Mode store, so two tabs never overwrite each other's rows. */
import { describe, expect, it, vi } from 'vitest'

import { acquireTabLock } from '../tabLock'
import { FakeLocks } from '@/__tests__/fakeLocks'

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
