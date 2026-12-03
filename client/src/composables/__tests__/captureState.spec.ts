/**
 * FR-25.15 — "captured on this device", the signal the sheet's save
 * indicator renders.
 *
 * It is deliberately *not* G-2. G-2 answers "did this reach the server";
 * this answers "is this write still open on my machine", and offline is
 * exactly where the two disagree: a device with no network still writes,
 * and while that write is open the honest answer is "not yet".
 *
 * The indicator is not handed `syncStatus.state`: its precedence returns
 * `offline` before `syncing`, so offline it would read *settled* for every
 * write, including one still in flight, which is the one case the
 * requirement exists for. These cases pin the difference.
 */
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { describe, it, expect, vi, beforeEach } from 'vitest'

import { useSyncOrchestrator } from '../useSyncOrchestrator'
import { fixedClock } from '@/__tests__/fixedClock'
import { IndexedDBPersistence } from '@/local/persistence'
import { installHarness } from '@/__tests__/harness'
import { MemoryOutboxStore } from '@/__tests__/fakes'
import type { Mutation } from '@/api/types'

beforeEach(() => {
  installHarness()
  globalThis.indexedDB = new IDBFactory()
})

/** A device store whose append can be held open, so "in flight" is a state. */
class HeldStore extends MemoryOutboxStore {
  appended = 0
  private releaseAppend: () => void = () => {}
  release() {
    this.releaseAppend()
  }
  override append(partition: string, mutation: Mutation) {
    this.appended += 1
    return new Promise<void>((resolve) => {
      this.releaseAppend = () => {
        void super.append(partition, mutation).then(resolve)
      }
    })
  }
}

describe('capturePending (FR-25.15)', () => {
  it('is false on a device that has written nothing', () => {
    const orch = useSyncOrchestrator({ baseUrl: '', getToken: () => null, now: fixedClock })
    expect(orch.capturePending.value).toBe(false)
  })

  it('is true while a Local Mode write is open and false once it lands', async () => {
    const persistence = new IndexedDBPersistence()
    const orch = useSyncOrchestrator({
      baseUrl: '',
      getToken: () => null,
      local: persistence,
      now: fixedClock,
    })

    orch.packing.quickAddItem('t1', 'Socken', {}, false)

    expect(orch.capturePending.value).toBe(true)
    await vi.waitFor(() => expect(orch.capturePending.value).toBe(false))
  })

  it('is true while the outbox has not yet written the mutation to the device', async () => {
    const store = new HeldStore()
    const orch = useSyncOrchestrator({
      baseUrl: '',
      getToken: () => null,
      outboxStore: store,
      now: fixedClock,
    })

    orch.packing.quickAddItem('t1', 'Socken', {}, false)
    await vi.waitFor(() => expect(store.appended).toBe(1))
    expect(orch.capturePending.value).toBe(true)

    store.release()
    await vi.waitFor(() => expect(orch.capturePending.value).toBe(false))
  })

  it('stays true offline — the state G-2 reports has no say in it', async () => {
    const store = new HeldStore()
    const orch = useSyncOrchestrator({
      baseUrl: '',
      getToken: () => null,
      outboxStore: store,
      now: fixedClock,
    })

    orch.packing.quickAddItem('t1', 'Socken', {}, false)
    await vi.waitFor(() => expect(store.appended).toBe(1))
    orch.syncStatus.setOffline()

    // The regression this file exists for: reading `syncStatus.state` here
    // returns 'offline', which the indicator scored as settled.
    expect(orch.syncStatus.state.value).toBe('offline')
    expect(orch.capturePending.value).toBe(true)

    store.release()
    await vi.waitFor(() => expect(orch.capturePending.value).toBe(false))
  })

  it('is unmoved by a pull that writes nothing of the user’s', async () => {
    const orch = useSyncOrchestrator({ baseUrl: '', getToken: () => null, now: fixedClock })

    orch.syncStatus.setSyncing()

    // A background pull is G-2's business. The sheet has nothing open, so
    // it must not claim to be saving something.
    expect(orch.syncStatus.state.value).toBe('syncing')
    expect(orch.capturePending.value).toBe(false)
  })
})
