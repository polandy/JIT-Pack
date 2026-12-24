/** Server mode asks the browser to keep its storage (NFR-4.11): once per connect, never in the way of it. */
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createServerBackend, type ServerBackendDeps } from '../server'
import { installHarness } from '@/__tests__/harness'
import { fixedClock } from '@/__tests__/fixedClock'
import { fakeApiClient, MemoryOutboxStore } from '@/__tests__/fakes'
import { useSyncStatus } from '@/composables/useSyncStatus'
import { HLCGenerator } from '@/sync/hlc'

beforeEach(() => {
  installHarness()
})

function build(requestDurability?: ServerBackendDeps['requestDurability']) {
  const syncStatus = useSyncStatus(fixedClock)
  const client = fakeApiClient()
  client.get.mockResolvedValue({ changes: [], next_cursor: 0, has_more: false })
  const onConnected = vi.fn()
  const backend = createServerBackend({
    client,
    hlc: new HLCGenerator(fixedClock, 'abcd1234'),
    baseUrl: 'https://pack.example',
    syncStatus,
    now: fixedClock,
    apply: vi.fn(),
    onEvent: vi.fn(),
    onLive: vi.fn(),
    onMasterPulled: vi.fn(),
    onConnected,
    owner: () => ({ origin: 'https://pack.example', subject: 'alice' }),
    outboxStore: new MemoryOutboxStore(),
    requestDurability,
  })
  return { backend, syncStatus, onConnected }
}

describe('server backend and durable storage (NFR-4.11)', () => {
  it('connect asks for durable storage once', async () => {
    const ask = vi.fn().mockResolvedValue(true)
    const { backend, syncStatus } = build(ask)

    await backend.connect()
    expect(ask).toHaveBeenCalledTimes(1)

    await backend.drainMaster()
    await backend.drainMaster()
    expect(ask).toHaveBeenCalledTimes(1)
    expect(syncStatus.storageDurable.value).toBe(true)
  })

  it('does not wait for the answer, which is unknown until it comes', async () => {
    const { backend, syncStatus, onConnected } = build(() => new Promise<boolean>(() => {}))

    await backend.connect()

    expect(onConnected).toHaveBeenCalled()
    expect(syncStatus.storageDurable.value).toBeNull()
  })

  it('a backend without the dependency connects as before', async () => {
    const { backend, syncStatus, onConnected } = build()

    await backend.connect()

    expect(onConnected).toHaveBeenCalled()
    expect(syncStatus.storageDurable.value).toBeNull()
  })

  it('a refused request is kept as durable false and does not fail the connect', async () => {
    const { backend, syncStatus, onConnected } = build(() => Promise.resolve(false))

    await expect(backend.connect()).resolves.toBeUndefined()

    expect(onConnected).toHaveBeenCalled()
    expect(syncStatus.storageDurable.value).toBe(false)
  })

  it('counts a request the browser throws on as refused', async () => {
    const { backend, syncStatus } = build(() => Promise.reject(new Error('SecurityError')))

    await expect(backend.connect()).resolves.toBeUndefined()

    expect(syncStatus.storageDurable.value).toBe(false)
  })
})
