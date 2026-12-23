/** G-2 — what the glyph says when the pull after a discard does not reach the server. */
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createServerBackend } from '../server'
import { useSyncStatus } from '../../useSyncStatus'
import { useUnsentChanges } from '../../useUnsentChanges'
import { TABLE } from '@/api/tables'
import { useTripStore } from '@/stores/tripStore'
import { HLCGenerator } from '@/sync/hlc'
import { REJECTION_REASON } from '@/sync/rejectionReasons'
import { fakeApiClient, MemoryOutboxStore } from '@/__tests__/fakes'
import { fixedClock } from '@/__tests__/fixedClock'
import { installHarness } from '@/__tests__/harness'

const owner = { origin: 'https://jitpack.example.com', subject: 'alice' }

describe('a discard whose pull fails (G-2)', () => {
  beforeEach(() => void installHarness())

  it('shows as offline, never as synced', async () => {
    useTripStore().applyChange({
      seq: 1,
      table: TABLE.trips,
      id: 't1',
      deleted: false,
      row: { name: 'Sommer', status: 'planning' },
    })
    const store = new MemoryOutboxStore(
      [],
      [
        {
          partition: 'trip:t1',
          owner,
          mutation: {
            mutation_id: 'm1',
            op: 'insert',
            table: TABLE.tripItems,
            id: 'i1',
            fields: { name: 'Zelt' },
            hlc: '0000000001000-0000-abcd1234',
          },
          reason: REJECTION_REASON.stillReferenced,
          at: 1,
        },
      ],
    )
    const client = fakeApiClient()
    client.get.mockRejectedValue(new Error('unreachable'))
    const syncStatus = useSyncStatus(fixedClock)
    const backend = createServerBackend({
      client,
      hlc: new HLCGenerator(fixedClock, 'abcd1234'),
      baseUrl: owner.origin,
      syncStatus,
      now: fixedClock,
      apply: vi.fn(),
      onEvent: vi.fn(),
      onLive: vi.fn(),
      onMasterPulled: vi.fn(),
      onConnected: vi.fn(),
      owner: () => owner,
      outboxStore: store,
    })
    await backend.outbox!.restore()
    const unsent = useUnsentChanges({
      outbox: backend.outbox,
      syncStatus,
      now: fixedClock,
      drainMaster: () => backend.drainMaster(),
      drainTrip: backend.drainTrip,
      confirmDiscard: () => Promise.resolve(true),
    })
    await unsent.refresh()
    syncStatus.setSynced()

    await unsent.discard(unsent.entries.value[0]!.key)

    expect(client.get).toHaveBeenCalled()
    expect(syncStatus.state.value).toBe('offline')
  })
})
