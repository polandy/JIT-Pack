// @vitest-environment jsdom
/** C2: the orchestrator hands the page's own account to its requests and its queue, so another login reaches neither. */
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useSyncOrchestrator } from '../useSyncOrchestrator'
import { createPageAccount, restartWhenPersisted } from '@/auth/pageAccount'
import { loadTokens, saveTokens, TOKENS_KEY } from '@/auth/tokens'
import type { Mutation, PullChange } from '@/api/types'
import { IndexedDBPersistence } from '@/local/persistence'
import { createRowCache, SERVER_CACHE_DB, type RowCache } from '@/local/rowCache'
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
    const { orch, reload } = openAsAlice(held)
    const reloaded = new Promise<void>((resolve) => reload.mockImplementation(resolve))
    orch.outbox!.enqueue('master', null, mutation)
    signIn('bob')

    await orch.drainMaster()
    expect(reload).not.toHaveBeenCalled()

    finishWrite()
    await reloaded
    expect(held.pending.map((p) => p.mutation.mutation_id)).toEqual(['m1'])
    expect(reload).toHaveBeenCalledTimes(1)
  })

  /** The first account's page, whose restart is the app's: it waits for the queue. */
  function openAsAlice(outboxStore: MemoryOutboxStore, rowCache?: RowCache) {
    signIn('alice')
    const reload = vi.fn()
    const account = createPageAccount(
      restartWhenPersisted(() => orch.outbox!.whenPersisted(), reload),
    )
    const orch = useSyncOrchestrator({
      baseUrl: 'https://pack.example',
      getToken: () => loadTokens()?.access_token ?? null,
      account,
      outboxStore,
      rowCache,
      now: fixedClock,
    })
    return { orch, account, reload }
  }

  /** Holds the next request open; `sent` resolves once it left, `answer` ends it. */
  function holdNextRequest() {
    let answer!: (body: unknown) => void
    const sent = new Promise<void>((left) => {
      fetchMock.mockImplementationOnce(() => {
        left()
        return new Promise<Response>((resolve) => {
          answer = (body) => resolve(new Response(JSON.stringify(body), { status: 200 }))
        })
      })
    })
    return { sent, answer: (body: unknown) => answer(body) }
  }

  /** What the browser tells this page once another tab wrote the session. */
  const storedElsewhere = () =>
    window.dispatchEvent(new StorageEvent('storage', { key: TOKENS_KEY }))

  it("keeps the rows of a pull the switch ran into out of the new account's cache, and asks for no further page", async () => {
    globalThis.indexedDB = new IDBFactory()
    const persistence = () => new IndexedDBPersistence({ name: SERVER_CACHE_DB })
    const cache = createRowCache(persistence())
    await cache.open({ origin: 'https://pack.example', subject: 'alice' })
    const { orch, account, reload } = openAsAlice(store, cache)
    const stop = account.listen(window)
    const pull = holdNextRequest()
    const drained = orch.drainMaster()
    await pull.sent

    signIn('bob')
    const bob = { origin: 'https://pack.example', subject: 'bob' }
    await createRowCache(persistence()).open(bob)
    storedElsewhere()
    const row = { seq: 1, table: 'tags', id: 'tag-alice', deleted: false, row: { name: 'Alice' } }
    pull.answer({ changes: [row], next_cursor: 1, has_more: true })
    await drained
    await cache.whenSaved()
    stop()

    expect(sentWith().map((h) => h.Authorization)).toEqual([`Bearer ${token('alice')}`])
    expect(await createRowCache(persistence()).open(bob)).toEqual({ changes: [], partitions: [] })
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('takes the answer of a push the switch ran into, and keeps what was queued behind it for its own account', async () => {
    const { orch, account, reload } = openAsAlice(store)
    const stop = account.listen(window)
    const push = holdNextRequest()
    orch.outbox!.enqueue('master', null, mutation)
    const drained = orch.drainMaster()
    await push.sent
    orch.outbox!.enqueue('master', null, { ...mutation, mutation_id: 'm2', id: 'tag2' })

    signIn('bob')
    storedElsewhere()
    push.answer({
      results: [{ mutation_id: 'm1', outcome: 'applied' }],
      pull_hint: { next_cursor: 0 },
    })
    await drained
    await orch.outbox!.whenPersisted()
    stop()

    expect(sentWith().map((h) => h.Authorization)).toEqual([`Bearer ${token('alice')}`])
    expect(store.pending.map((p) => [p.mutation.mutation_id, p.owner?.subject])).toEqual([
      ['m2', 'alice'],
    ])
    expect(reload).toHaveBeenCalledTimes(1)
  })

  describe('while the device refuses to store a change', () => {
    class RefusingStore extends MemoryOutboxStore {
      full = true
      append(partition: string, m: Mutation, owner?: OutboxOwner) {
        return this.full ? Promise.reject(new Error('full')) : super.append(partition, m, owner)
      }
      replace(...args: Parameters<MemoryOutboxStore['replace']>) {
        return this.full ? Promise.reject(new Error('full')) : super.replace(...args)
      }
    }

    /** Resolves once the page has decided whether it restarts: its last act on the queue is done. */
    const decided = (orch: ReturnType<typeof openAsAlice>['orch']) => orch.outbox!.saveAll()

    it('does not restart, so the change is not lost with the page, and sends nothing', async () => {
      const refusing = new RefusingStore()
      const { orch, reload } = openAsAlice(refusing)
      orch.outbox!.enqueue('master', null, mutation)
      signIn('bob')

      await orch.drainMaster()
      expect(await decided(orch)).toBe(false)

      expect(reload).not.toHaveBeenCalled()
      expect(orch.outbox!.totalPending()).toBe(1)
      expect(sentWith()).toEqual([])
    })

    it("restarts at the next check once the device stores it again, as its own account's", async () => {
      const refusing = new RefusingStore()
      const { orch, reload } = openAsAlice(refusing)
      const reloaded = new Promise<void>((resolve) => reload.mockImplementation(resolve))
      orch.outbox!.enqueue('master', null, mutation)
      signIn('bob')
      await orch.drainMaster()
      await decided(orch)

      refusing.full = false
      await orch.drainMaster()
      await reloaded

      expect(refusing.pending.map((p) => [p.mutation.mutation_id, p.owner?.subject])).toEqual([
        ['m1', 'alice'],
      ])
      expect(reload).toHaveBeenCalledTimes(1)
      expect(sentWith()).toEqual([])
    })

    it('sends the change after all when its account signs in again, without a restart', async () => {
      const refusing = new RefusingStore()
      const { orch, reload } = openAsAlice(refusing)
      orch.outbox!.enqueue('master', null, mutation)
      signIn('bob')
      await orch.drainMaster()
      await decided(orch)

      signIn('alice')
      await orch.drainMaster()

      expect(sentWith()[0]?.Authorization).toBe(`Bearer ${token('alice')}`)
      expect(reload).not.toHaveBeenCalled()
    })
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
