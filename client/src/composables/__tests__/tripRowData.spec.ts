/**
 * A trip's own rows, needed without opening the trip (M2's progress ring,
 * ADR-033).
 *
 * `trip_items` live in the trip partition, which is pulled when a trip is
 * opened — so a list of trips this device has never opened summed nothing and
 * said `0/0 gepackt`, which is the "not pulled yet is not empty" mistake the
 * orchestrator guards against in four other places and M2 committed.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { nextTick, watchEffect } from 'vue'
import { setActivePinia, createPinia } from 'pinia'

import { useSyncOrchestrator } from '../useSyncOrchestrator'
import { fixedClock } from '@/__tests__/fixedClock'
import { IndexedDBPersistence } from '@/local/persistence'
import { installHarness } from '@/__tests__/harness'

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  const harness = installHarness()
  fetchMock = harness.fetch
  harness.mockDrain()
})

const newOrch = () => useSyncOrchestrator({ baseUrl: '', getToken: () => null, now: fixedClock })

/** Pull requests for one trip's partition, which is what the ring waits on. */
const tripPulls = (tripId: string) =>
  fetchMock.mock.calls.filter(
    ([url, init]) =>
      String(url).includes(`/trips/${tripId}/sync`) && (init?.method ?? 'GET') === 'GET',
  ).length

describe('a trip whose own rows are not on the device (ADR-033)', () => {
  it('says so, rather than letting a caller read it as an empty trip', () => {
    const orch = newOrch()

    expect(orch.tripDataLoaded('trip-1')).toBe(false)
  })

  it('is loaded on request, once, however many callers ask at the same time', async () => {
    const orch = newOrch()

    // Eight rows scrolling into view together is the ordinary case, not the
    // edge case: it must be one request, not eight.
    await Promise.all([
      orch.ensureTripData('trip-1'),
      orch.ensureTripData('trip-1'),
      orch.ensureTripData('trip-1'),
    ])

    expect(tripPulls('trip-1')).toBe(1)
    expect(orch.tripDataLoaded('trip-1')).toBe(true)
  })

  it('is not fetched again once it is here', async () => {
    const orch = newOrch()
    await orch.ensureTripData('trip-1')

    await orch.ensureTripData('trip-1')

    expect(tripPulls('trip-1')).toBe(1)
  })

  it('can be asked for again after a failure, rather than being stuck', async () => {
    const orch = newOrch()
    fetchMock.mockRejectedValueOnce(new Error('offline'))

    await orch.ensureTripData('trip-1')
    expect(orch.tripDataLoaded('trip-1')).toBe(false)

    // The in-flight promise must not outlive the failure, or the row would
    // stay blank until the app restarts.
    await orch.ensureTripData('trip-1')
    expect(orch.tripDataLoaded('trip-1')).toBe(true)
  })

  it('needs no request at all in Local Mode, where the rows are already here', async () => {
    setActivePinia(createPinia())
    const orch = useSyncOrchestrator({
      baseUrl: '',
      getToken: () => null,
      local: new IndexedDBPersistence(),
      now: fixedClock,
    })

    await orch.ensureTripData('trip-1')

    expect(fetchMock).not.toHaveBeenCalled()
  })

  /*
   * The property a screen depends on, and the one the first implementation
   * got wrong: `loadedTripPartitions` was a plain `Set`, so M2 rendered
   * "still loading" for ever while the rows sat in the store behind it. A
   * value Vue cannot see change is not a value a template can read.
   */
  it('is a change a screen can see, not only a value a function returns', async () => {
    const orch = newOrch()
    const seen: boolean[] = []
    watchEffect(() => seen.push(orch.tripDataLoaded('trip-1')))

    await orch.ensureTripData('trip-1')
    await nextTick()

    expect(seen).toEqual([false, true])
  })

  /*
   * The G-2 glyph reports what the *user* asked for. Since a list now loads
   * rows by itself, a row that fails must not tell the whole app it is
   * offline: a trip the user was removed from answers 403 while the network
   * is perfectly fine, and the glyph would announce an outage nobody caused.
   */
  it('does not report the app offline when one row fails to load', async () => {
    const orch = newOrch()
    // The orchestrator's own status, not a fresh `useSyncStatus()` — that
    // composable builds new refs per call, so a second instance would have
    // asserted nothing at all. (It did, for about two minutes.)
    const status = orch.syncStatus
    fetchMock.mockRejectedValue(new Error('403'))

    await orch.ensureTripData('trip-1')

    expect(orch.tripDataLoaded('trip-1')).toBe(false)
    expect(status.state.value).not.toBe('offline')
  })

  it('leaves the indicator alone even when the row loads fine', async () => {
    const orch = newOrch()
    const status = orch.syncStatus
    const before = status.state.value

    await orch.ensureTripData('trip-1')

    expect(orch.tripDataLoaded('trip-1')).toBe(true)
    expect(status.state.value).toBe(before)
  })
})

/**
 * The same question one partition up (FR-2.8): are the *trips* here? M2 picks
 * its opening segment from the list, and a list that has not arrived is not an
 * empty one — deciding on it sends every cold start to the archive.
 */
describe('whether the master partition is on the device (FR-2.8)', () => {
  it('says no before anything has been pulled', () => {
    expect(newOrch().masterDataLoaded()).toBe(false)
  })

  it('says yes once the partition has drained', async () => {
    const orch = newOrch()

    await orch.drainMaster()

    expect(orch.masterDataLoaded()).toBe(true)
  })

  it('still says no when the drain failed — offline is not empty', async () => {
    const orch = newOrch()
    fetchMock.mockRejectedValue(new Error('offline'))

    await orch.drainMaster()

    expect(orch.masterDataLoaded()).toBe(false)
  })

  // Same trap as the ring's above: a screen reads this through a computed,
  // and a value Vue cannot see change would freeze M2 on the label-only state.
  it('is a change a screen can see', async () => {
    const orch = newOrch()
    const seen: boolean[] = []
    watchEffect(() => seen.push(orch.masterDataLoaded()))

    await orch.drainMaster()
    await nextTick()

    expect(seen).toEqual([false, true])
  })

  it('answers with Local Mode’s own hydration where there is no server', async () => {
    setActivePinia(createPinia())
    const orch = useSyncOrchestrator({
      baseUrl: '',
      getToken: () => null,
      local: new IndexedDBPersistence(),
      now: fixedClock,
    })

    // Not loaded — a Local Mode device never pulls, so the answer has to come
    // from its own hydration rather than from a request it will never make.
    // The other half of that, after `connect()`, is in `localMode.spec.ts`,
    // where the IndexedDB fake lives.
    expect(orch.masterDataLoaded()).toBe(false)
  })
})

// U1: the shell needs to know the boot pull failed, and that it is over once one succeeds.
describe('whether the boot pull of the master partition failed (U1)', () => {
  it('says no before anything was tried', () => {
    expect(newOrch().masterPullFailed()).toBe(false)
  })

  it('says yes once a drain failed and nothing arrived', async () => {
    const orch = newOrch()
    fetchMock.mockRejectedValue(new Error('offline'))

    await orch.drainMaster()

    expect(orch.masterPullFailed()).toBe(true)
  })

  it('says no when the server answered with a refusal — it is reachable', async () => {
    const orch = newOrch()
    fetchMock.mockResolvedValue(new Response('{}', { status: 401 }))

    await orch.drainMaster()

    expect(orch.masterPullFailed()).toBe(false)
  })

  it('says yes when a proxy answered for a server behind it that is down', async () => {
    const orch = newOrch()
    fetchMock.mockResolvedValue(new Response('', { status: 502 }))

    await orch.drainMaster()

    expect(orch.masterPullFailed()).toBe(true)
  })

  it('says no again once a later drain succeeds', async () => {
    const orch = newOrch()
    const drain = fetchMock.getMockImplementation()
    fetchMock.mockRejectedValue(new Error('offline'))
    await orch.drainMaster()
    fetchMock.mockImplementation(drain!)

    await orch.drainMaster()

    expect(orch.masterPullFailed()).toBe(false)
    expect(orch.masterDataLoaded()).toBe(true)
  })

  it('never says yes in Local Mode, which has no server to fail', () => {
    setActivePinia(createPinia())
    const orch = useSyncOrchestrator({
      baseUrl: '',
      getToken: () => null,
      local: new IndexedDBPersistence(),
      now: fixedClock,
    })

    expect(orch.masterPullFailed()).toBe(false)
  })
})
