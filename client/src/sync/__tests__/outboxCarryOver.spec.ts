// @vitest-environment jsdom
/**
 * What a queue may not do across a lost answer, a change of account and a
 * storage that could not be read (Sync-API §5.1): apply a change twice, send it
 * under somebody else's name, or forget that it is there.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { SyncOutbox } from '../outbox'
import { APIClient, APIRequestError, SendWithheldError } from '@/sync/apiClient'
import { HLCGenerator } from '@/sync/hlc'
import type { OutboxOwner } from '@/sync/outboxStore'
import { PARK_REASON } from '@/sync/parkReasons'
import type { Mutation, PullResponse, PushResponse } from '@/api/types'
import { fakeApiClient, MemoryOutboxStore, type FakeApiClient } from '@/__tests__/fakes'
import { fixedClock } from '@/__tests__/fixedClock'
import { installHarness } from '@/__tests__/harness'
import { createPageAccount } from '@/auth/pageAccount'
import { saveTokens } from '@/auth/tokens'

const ALICE: OutboxOwner = { origin: 'https://jitpack.example.com', subject: 'alice' }
const BOB: OutboxOwner = { ...ALICE, subject: 'bob' }

const EMPTY_PAGE: PullResponse = { changes: [], next_cursor: 0, has_more: false }
const ACCEPTED: PushResponse = { results: [], pull_hint: { next_cursor: 0 } }

function mutation(id: string): Mutation {
  return {
    mutation_id: id,
    op: 'upsert',
    table: 'trip_items',
    id: 'i1',
    fields: { quantity: 3 },
    hlc: '0000000001000-0000-abcd1234',
  }
}

const batchRefusal = () =>
  new APIRequestError(403, { code: 'forbidden', message: 'not a member of this trip' })

describe('SyncOutbox carrying a queue over', () => {
  let client: FakeApiClient
  let store: MemoryOutboxStore
  let account: OutboxOwner

  function makeOutbox(api: FakeApiClient | APIClient = client) {
    return new SyncOutbox(api, new HLCGenerator(fixedClock, 'abcd1234'), () => {}, {
      store,
      now: fixedClock,
      owner: () => account,
    })
  }

  const sentIds = () =>
    client.post.mock.calls.flatMap(([, body]) =>
      (body as { mutations: Mutation[] }).mutations.map((m) => m.mutation_id),
    )

  beforeEach(() => {
    client = fakeApiClient()
    client.get.mockResolvedValue(EMPTY_PAGE)
    client.post.mockResolvedValue(ACCEPTED)
    store = new MemoryOutboxStore()
    account = ALICE
  })

  describe('a whole-batch refusal after a lost answer (P-5)', () => {
    /** The first push may have been applied, its answer is lost, the second is refused whole. */
    async function lostThenRefused() {
      const outbox = makeOutbox()
      client.post.mockRejectedValueOnce(new Error('answer lost'))
      client.post.mockRejectedValueOnce(batchRefusal())
      outbox.enqueue('trip', 't1', mutation('m1'))
      await expect(outbox.drain('trip', 't1')).rejects.toThrow('answer lost')
      await outbox.drain('trip', 't1')
      await outbox.whenPersisted()
      expect(outbox.parkedCount()).toBe(1)
      return outbox
    }

    it('sends the change again under its old id, the only one the server recognises', async () => {
      const outbox = await lostThenRefused()

      await outbox.requeue(['m1'])
      await outbox.drain('trip', 't1')

      expect(sentIds()).toEqual(['m1', 'm1', 'm1'])
    })

    it('still does after a restart', async () => {
      await lostThenRefused()
      const next = makeOutbox()
      await next.restore()

      await next.requeue(['m1'])
      await next.drain('trip', 't1')

      expect(sentIds()).toEqual(['m1', 'm1', 'm1'])
    })
  })

  describe('a login change while the page is open (C2)', () => {
    const parkedAs = () => store.parked.map((p) => [p.mutation.mutation_id, p.reason, p.owner])

    it("sets the first account's queued change aside instead of sending it", async () => {
      const outbox = makeOutbox()
      outbox.enqueue('trip', 't1', mutation('m1'))

      account = BOB
      outbox.enqueue('trip', 't1', mutation('m2'))
      await outbox.drain('trip', 't1')
      await outbox.whenPersisted()

      expect(sentIds()).toEqual(['m2'])
      expect(parkedAs()).toEqual([['m1', PARK_REASON.otherAccount, ALICE]])
      expect(outbox.totalPending()).toBe(0)
    })

    it('does so for a change an earlier session had queued', async () => {
      store.pending.push({ partition: 'trip:t1', mutation: mutation('m1'), owner: ALICE })
      store.pending.push({ partition: 'trip:t1', mutation: mutation('unstamped') })
      const outbox = makeOutbox()
      await outbox.restore()

      account = BOB
      await outbox.drain('trip', 't1')

      expect(client.post).not.toHaveBeenCalled()
      expect(outbox.parkedCount()).toBe(2)
    })

    it('keeps the change queued while nobody is logged in', async () => {
      const outbox = makeOutbox()
      outbox.enqueue('trip', 't1', mutation('m1'))
      client.post.mockRejectedValueOnce(new APIRequestError(401, null))

      account = { ...ALICE, subject: null }
      await expect(outbox.drain('trip', 't1')).rejects.toBeInstanceOf(APIRequestError)

      expect(outbox.pendingCount('trip', 't1')).toBe(1)
      expect(outbox.parkedCount()).toBe(0)
    })

    it('stamps a change refused after the switch with the account that made it', async () => {
      const outbox = makeOutbox()
      outbox.enqueue('trip', 't1', mutation('m1'))
      client.post.mockImplementationOnce(() => {
        account = BOB
        return Promise.reject(batchRefusal())
      })

      await outbox.drain('trip', 't1')
      await outbox.whenPersisted()

      expect(store.parked.map((p) => p.owner)).toEqual([ALICE])
    })

    it("keeps what the first account's open page queued after the switch for that account, until it signs in again", async () => {
      const signIn = (sub: string) =>
        saveTokens(
          {
            access_token: `h.${btoa(JSON.stringify({ sub }))}.s`,
            refresh_token: sub,
            expires_in: 300,
          },
          fixedClock,
        )
      signIn('alice')
      const page = createPageAccount(() => {})
      account = ALICE
      const alicePage = new SyncOutbox(client, new HLCGenerator(fixedClock, 'abcd1234'), () => {}, {
        store,
        now: fixedClock,
        owner: () => ({ ...ALICE, subject: page.subject() }),
      })

      signIn('bob')
      alicePage.enqueue('trip', 't1', mutation('m1'))
      await alicePage.whenPersisted()

      account = BOB
      const bobPage = makeOutbox()
      await bobPage.restore()
      await bobPage.drain('trip', 't1')
      await bobPage.whenPersisted()
      expect(sentIds()).toEqual([])
      expect(parkedAs()).toEqual([['m1', PARK_REASON.otherAccount, ALICE]])

      account = ALICE
      const aliceAgain = makeOutbox()
      await aliceAgain.restore()
      await aliceAgain.requeue(['m1'])
      await aliceAgain.drain('trip', 't1')
      expect(sentIds()).toEqual(['m1'])
    })

    describe('during the request', () => {
      let fetchMock: ReturnType<typeof installHarness>['fetch']
      const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')

      beforeEach(() => {
        fetchMock = installHarness().fetch
        fetchMock.mockImplementation(() =>
          Promise.resolve(new Response(JSON.stringify({ ...EMPTY_PAGE, ...ACCEPTED }))),
        )
      })

      it('sends nothing when the login changes while the token is fetched', async () => {
        const api = new APIClient(
          ALICE.origin,
          async () => {
            account = BOB
            return 'bob-token'
          },
          { now: fixedClock },
        )
        const outbox = makeOutbox(api)
        outbox.enqueue('trip', 't1', mutation('m1'))

        await outbox.drain('trip', 't1')
        await outbox.whenPersisted()

        expect(posts()).toEqual([])
        expect(parkedAs()).toEqual([['m1', PARK_REASON.otherAccount, ALICE]])
      })

      it("keeps a change queued rather than send it with another account's token", async () => {
        const token = (sub: string) => `h.${btoa(JSON.stringify({ sub }))}.s`
        let handedOut = token('bob')
        const api = new APIClient(ALICE.origin, () => handedOut, { now: fixedClock })
        const outbox = makeOutbox(api)
        outbox.enqueue('trip', 't1', mutation('m1'))

        await expect(outbox.drain('trip', 't1')).rejects.toBeInstanceOf(SendWithheldError)
        expect(posts()).toEqual([])
        expect(outbox.pendingCount('trip', 't1')).toBe(1)
        expect(outbox.parkedCount()).toBe(0)

        handedOut = token('alice')
        await outbox.drain('trip', 't1')
        expect(posts()).toHaveLength(1)
      })

      it("does not repeat a 401 push with another account's token", async () => {
        const api = new APIClient(ALICE.origin, () => 'alice-token', {
          now: fixedClock,
          onUnauthorized: async () => {
            account = BOB
            return 'bob-token'
          },
        })
        fetchMock.mockImplementationOnce(() => Promise.resolve(new Response(null, { status: 401 })))
        const outbox = makeOutbox(api)
        outbox.enqueue('trip', 't1', mutation('m1'))

        await outbox.drain('trip', 't1')

        expect(posts()).toHaveLength(1)
        expect(outbox.lastParkedReason()).toBe(PARK_REASON.otherAccount)
      })
    })
  })

  describe('a queue that could not be read at start (NFR-4.1)', () => {
    async function unread() {
      store.pending.push({ partition: 'trip:t1', mutation: mutation('old'), owner: ALICE })
      const outbox = makeOutbox()
      vi.spyOn(store, 'loadPending').mockRejectedValueOnce(new Error('storage timeout'))
      expect(await outbox.restore()).toEqual([])
      return outbox
    }

    it('remembers that the queue was not read, until a later reading succeeds', async () => {
      const outbox = await unread()
      expect(outbox.isQueueUnread()).toBe(true)

      expect(await outbox.restore()).toEqual([{ type: 'trip', id: 't1' }])

      expect(outbox.isQueueUnread()).toBe(false)
      expect(outbox.pendingCount('trip', 't1')).toBe(1)
    })

    it('counts it as unread too when only the parked changes could not be read', async () => {
      const outbox = makeOutbox()
      vi.spyOn(store, 'loadParked').mockRejectedValueOnce(new Error('storage timeout'))

      await outbox.restore()

      expect(outbox.isQueueUnread()).toBe(true)
    })

    it('puts the older changes first and takes none of this session twice', async () => {
      const outbox = await unread()
      outbox.enqueue('trip', 't1', mutation('sent'))
      await outbox.drain('trip', 't1')
      outbox.enqueue('trip', 't1', mutation('new'))
      await outbox.whenPersisted()

      await outbox.restore()
      await outbox.drain('trip', 't1')

      expect(sentIds()).toEqual(['sent', 'old', 'new'])
    })

    it('keeps counting a change it parked meanwhile, though the device refused to store that', async () => {
      const outbox = await unread()
      vi.spyOn(store, 'park').mockRejectedValueOnce(new Error('quota'))
      client.post.mockRejectedValueOnce(batchRefusal())
      outbox.enqueue('trip', 't1', mutation('new'))
      await outbox.drain('trip', 't1')
      await outbox.whenPersisted()
      expect(store.parked).toEqual([])

      await outbox.restore()

      expect(outbox.isQueueUnread()).toBe(false)
      expect(outbox.parkedCount()).toBe(1)
    })

    it('reads once for two callers at the same time', async () => {
      const outbox = await unread()

      await Promise.all([outbox.restore(), outbox.restore()])

      expect(outbox.pendingCount('trip', 't1')).toBe(1)
    })
  })
})
