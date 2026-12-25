// @vitest-environment jsdom
/** C2: the orchestrator hands the page's own account to its requests and its queue, so another login reaches neither. */
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useSyncOrchestrator } from '../useSyncOrchestrator'
import { createPageAccount, restartWhenPersisted } from '@/auth/pageAccount'
import { loadTokens, saveTokens } from '@/auth/tokens'
import type { Mutation, PullChange } from '@/api/types'
import { IndexedDBPersistence } from '@/local/persistence'
import { createRowCache, SERVER_CACHE_DB } from '@/local/rowCache'
import { useMasterStore } from '@/stores/masterStore'
import { MASTER_PARTITION } from '@/sync/partition'
import type { OutboxOwner } from '@/sync/outboxStore'
import { MemoryOutboxStore } from '@/__tests__/fakes'
import { fixedClock } from '@/__tests__/fixedClock'
import { installHarness } from '@/__tests__/harness'

const token = (sub: string) => `h.${btoa(JSON.stringify({ sub }))}.s`
const signIn = (sub: string) =>
  saveTokens({ access_token: token(sub), refresh_token: sub, expires_in: 300 }, fixedClock)

const mutation: Mutation = {
  mutation_id: 'm1',
  op: 'upsert',
  table: 'tags',
  id: 'tag1',
  fields: { name: 'Winter' },
  hlc: '0000000001000-0000-abcd1234',
}

describe("the orchestrator under a page's own account (C2)", () => {
  let fetchMock: ReturnType<typeof vi.fn>
  let store: MemoryOutboxStore

  beforeEach(() => {
    ;({ fetch: fetchMock } = installHarness())
    fetchMock.mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ changes: [], next_cursor: 0, has_more: false }), {
          status: 200,
        }),
      ),
    )
    localStorage.clear()
    store = new MemoryOutboxStore()
  })

  function aliceOpenWhileBobSignsIn() {
    signIn('alice')
    const restart = vi.fn()
    const orch = useSyncOrchestrator({
      baseUrl: 'https://pack.example',
      getToken: () => loadTokens()?.access_token ?? null,
      account: createPageAccount(restart),
      outboxStore: store,
      now: fixedClock,
    })
    signIn('bob')
    return { orch, restart }
  }

  const sentWith = () =>
    fetchMock.mock.calls.map(([, init]) => (init as RequestInit).headers as Record<string, string>)

  it("pulls nothing with the new account's token, and restarts the page instead", async () => {
    const { orch, restart } = aliceOpenWhileBobSignsIn()

    await orch.drainMaster()

    expect(sentWith().filter((h) => h.Authorization === `Bearer ${token('bob')}`)).toEqual([])
    expect(restart).toHaveBeenCalledTimes(1)
  })

  it("queues a change made on the page as its own account's, never as the new one's", async () => {
    const { orch } = aliceOpenWhileBobSignsIn()

    const outbox = orch.outbox!
    outbox.enqueue('master', null, mutation)
    await outbox.whenPersisted()

    expect(store.pending.map((p) => p.owner?.subject)).toEqual(['alice'])
  })

  it('restarts only once the change being written is on the device, not while its write is open', async () => {
    let finishWrite!: () => void
    const held = new (class extends MemoryOutboxStore {
      append(partition: string, m: Mutation, owner?: OutboxOwner) {
        return new Promise<void>((resolve) => {
          finishWrite = () => void super.append(partition, m, owner).then(resolve)
        })
      }
    })()
    signIn('alice')
    const reload = vi.fn()
    const orch = useSyncOrchestrator({
      baseUrl: 'https://pack.example',
      getToken: () => loadTokens()?.access_token ?? null,
      account: createPageAccount(restartWhenPersisted(() => orch.outbox!.whenPersisted(), reload)),
      outboxStore: held,
      now: fixedClock,
    })
    orch.outbox!.enqueue('master', null, mutation)
    signIn('bob')

    await orch.drainMaster()
    expect(reload).not.toHaveBeenCalled()

    finishWrite()
    await orch.outbox!.whenPersisted()
    expect(held.pending.map((p) => p.mutation.mutation_id)).toEqual(['m1'])
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it("leaves the new account's cached rows and cursor alone when it connects after the login changed", async () => {
    globalThis.indexedDB = new IDBFactory()
    const persistence = () => new IndexedDBPersistence({ name: SERVER_CACHE_DB })
    const bob = { origin: 'https://pack.example', subject: 'bob' }
    const bobTag: PullChange = {
      seq: 3,
      table: 'tags',
      id: 'tag-bob',
      deleted: false,
      row: { name: 'Bob' },
    }
    const bobPage = createRowCache(persistence())
    await bobPage.open(bob)
    await bobPage.saveRows([bobTag])
    await bobPage.savePartition(MASTER_PARTITION, { cursor: 3, held: ['tags/tag-bob'] })
    await bobPage.whenSaved()

    signIn('alice')
    const orch = useSyncOrchestrator({
      baseUrl: 'https://pack.example',
      getToken: () => loadTokens()?.access_token ?? null,
      account: createPageAccount(vi.fn()),
      outboxStore: store,
      rowCache: createRowCache(persistence()),
      now: fixedClock,
    })
    signIn('bob')

    await orch.connect()

    const kept = await createRowCache(persistence()).open(bob)
    expect(kept?.changes.map((c) => c.id)).toEqual(['tag-bob'])
    expect(kept?.partitions).toEqual([[MASTER_PARTITION, { cursor: 3, held: ['tags/tag-bob'] }]])
    expect(useMasterStore().tags.size).toBe(0)
  })
})
