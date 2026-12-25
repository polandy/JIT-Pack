// @vitest-environment jsdom
/** C2: the orchestrator hands the page's own account to its requests and its queue, so another login reaches neither. */
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useSyncOrchestrator } from '../useSyncOrchestrator'
import { createPageAccount } from '@/auth/pageAccount'
import { loadTokens, saveTokens } from '@/auth/tokens'
import type { Mutation } from '@/api/types'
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
})
