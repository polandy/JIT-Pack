// U1: a server that does not answer at boot is a state with a way out, not endless loading.
import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

import { APIRequestError } from '@/sync/apiClient'
import { useServerReach, type ServerReachDeps } from '../useServerReach'

function build(overrides: Partial<ServerReachDeps> = {}) {
  const loaded = ref(false)
  const pullFailed = ref(false)
  const deps: ServerReachDeps = {
    probe: vi.fn(async () => {}),
    masterLoaded: () => loaded.value,
    masterPullFailed: () => pullFailed.value,
    pullAgain: vi.fn(async () => {}),
    timeoutSignal: () => new AbortController().signal,
    ...overrides,
  }
  return { reach: useServerReach(deps), deps, loaded, pullFailed }
}

describe('the boot reachability notice (U1)', () => {
  it('is not due while the server answers', async () => {
    const { reach } = build()

    await reach.probe()

    expect(reach.unreachable.value).toBe(false)
  })

  it('is due once the boot request went unanswered and nothing has arrived', async () => {
    const { reach } = build({ probe: vi.fn(async () => Promise.reject(new Error('timeout'))) })

    await reach.probe()

    expect(reach.unreachable.value).toBe(true)
  })

  it('is not due when the server answered the boot request with a refusal', async () => {
    const { reach } = build({
      probe: vi.fn(async () => Promise.reject(new APIRequestError(404, null))),
    })

    await reach.probe()

    expect(reach.unreachable.value).toBe(false)
  })

  it('is due once the boot pull failed, even before the probe gave up', () => {
    const { reach, pullFailed } = build()

    pullFailed.value = true

    expect(reach.unreachable.value).toBe(true)
  })

  it('ends once the master partition arrives — from then on G-2 speaks for the connection', async () => {
    const { reach, loaded } = build({ probe: vi.fn(async () => Promise.reject(new Error('x'))) })
    await reach.probe()

    loaded.value = true

    expect(reach.unreachable.value).toBe(false)
  })

  it('hands the probe a deadline of its own', async () => {
    const signal = new AbortController().signal
    const probe = vi.fn(async () => {})
    const { reach } = build({ probe, timeoutSignal: () => signal })

    await reach.probe()

    expect(probe).toHaveBeenCalledWith(signal)
  })

  it('retries by asking again and pulling again, and clears once the server answers', async () => {
    let answers = false
    const probe = vi.fn(async () => (answers ? undefined : Promise.reject(new Error('down'))))
    const { reach, deps } = build({ probe })
    await reach.probe()
    expect(reach.unreachable.value).toBe(true)

    answers = true
    await reach.retry()

    expect(deps.pullAgain).toHaveBeenCalledTimes(1)
    expect(reach.unreachable.value).toBe(false)
    expect(reach.retrying.value).toBe(false)
  })

  it('runs one retry at a time', async () => {
    let release!: () => void
    const pullAgain = vi.fn(() => new Promise<void>((resolve) => (release = resolve)))
    const { reach } = build({ pullAgain })

    const first = reach.retry()
    expect(reach.retrying.value).toBe(true)
    await reach.retry()
    release()
    await first

    expect(pullAgain).toHaveBeenCalledTimes(1)
  })
})
