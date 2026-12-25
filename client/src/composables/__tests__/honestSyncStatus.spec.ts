/**
 * G-2 tells the truth about a drain: a pass in which a partition failed never
 * ends in *synced* (review 2026-11-20, C-1).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

import { useSyncOrchestrator } from '../useSyncOrchestrator'
import { fixedClock } from '@/__tests__/fixedClock'
import { MemoryOutboxStore } from '@/__tests__/fakes'
import { installHarness } from '@/__tests__/harness'

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  fetchMock = installHarness().fetch
})

/** A fresh Response per call: a body can be read once. */
function emptyAnswer(): Promise<Response> {
  return Promise.resolve(
    new Response(
      JSON.stringify({
        results: [],
        pull_hint: { next_cursor: 1 },
        changes: [],
        next_cursor: 1,
        has_more: false,
      }),
      { status: 200 },
    ),
  )
}

function answerEmpty() {
  fetchMock.mockImplementation(emptyAnswer)
}

function orchestrator() {
  return useSyncOrchestrator({
    baseUrl: 'http://localhost',
    getToken: () => null,
    outboxStore: new MemoryOutboxStore(),
    now: fixedClock,
  })
}

describe('drainAll and the G-2 status (C-1)', () => {
  it('ends offline, not synced, when the master pull fails', async () => {
    fetchMock.mockRejectedValue(new TypeError('Load failed'))
    const orch = orchestrator()

    await orch.drainAll(['trip-1'])

    expect(orch.syncStatus.state.value).toBe('offline')
  })

  it('ends offline, not synced, when only a trip fails', async () => {
    const orch = orchestrator()
    answerEmpty()
    await orch.drainMaster()
    fetchMock.mockRejectedValue(new TypeError('Load failed'))

    await orch.drainAll(['trip-1'])

    expect(orch.syncStatus.state.value).toBe('offline')
  })

  it('ends offline, not synced, when a trip fails and a later one drains', async () => {
    const orch = orchestrator()
    fetchMock.mockImplementation((url: string) =>
      url.includes('trip-1') ? Promise.reject(new TypeError('Load failed')) : emptyAnswer(),
    )

    await orch.drainAll(['trip-1', 'trip-2'])

    expect(orch.syncStatus.state.value).toBe('offline')
  })

  it('says syncing, not synced, before the first cycle has answered (G-2)', async () => {
    answerEmpty()
    const orch = orchestrator()

    expect(orch.syncStatus.state.value).toBe('syncing')

    await orch.drainMaster()

    expect(orch.syncStatus.state.value).toBe('synced')
  })

  it('ends synced when every partition drained', async () => {
    const orch = orchestrator()
    answerEmpty()

    await orch.drainAll(['trip-1'])

    expect(orch.syncStatus.state.value).toBe('synced')
  })
})
