/**
 * G-2 — the changes this device parked, in the words the sync sheet shows.
 */
import { computed, ref, type Ref } from 'vue'

import { TABLE } from '@/api/tables'
import type { MutationOp } from '@/api/types'
import { t, type MessageKey } from '@/i18n'
import { ENTITY_LABELS } from '@/lib/fieldLabels'
import { useMasterStore } from '@/stores/masterStore'
import { useTripStore } from '@/stores/tripStore'
import { parseHLC } from '@/sync/hlc'
import type { SyncOutbox } from '@/sync/outbox'
import { partitionRef } from '@/sync/outboxKeys'
import type { ParkedMutation } from '@/sync/outboxStore'
import { rejectionReasonKey } from '@/sync/rejectionReasons'

/** One parked change, ready to render. */
export interface UnsentEntry {
  /** The row and the clock: stable when a resend changes the mutation id. */
  key: string
  mutationId: string
  /** The row's name in quotes, or its kind where no name is known. */
  subject: string
  what: string
  where: string
  /** False for a trip this device no longer holds. */
  tripKnown: boolean
  madeAt: number
  reason: string
  /** The server's own words, never rendered. */
  rawReason: string
}

const WHAT_KEYS: Record<MutationOp, MessageKey> = {
  insert: 'sync.detail.unsent.what.insert',
  upsert: 'sync.detail.unsent.what.upsert',
  delete: 'sync.detail.unsent.what.delete',
}

/**
 * How far the reading of the parked changes got. `incomplete` is a reading
 * that returned fewer entries than the outbox has counted.
 */
export type UnsentReading = 'reading' | 'complete' | 'incomplete' | 'failed'

/** The list behind the sync sheet, read on demand from the outbox. */
export function useUnsentChanges(deps: {
  outbox: SyncOutbox | null
  /** For the outbox's own count, which includes what it could not write. */
  syncStatus?: {
    parkedCount: Readonly<Ref<number>>
    /** The queue itself was not read, so no list of its parked changes is the whole answer. */
    queueUnread?: Readonly<Ref<boolean>>
  } | null
}): {
  entries: Ref<UnsentEntry[]>
  reading: Readonly<Ref<UnsentReading>>
  refresh(): Promise<void>
} {
  const trips = useTripStore()
  const master = useMasterStore()
  const entries = ref<UnsentEntry[]>([])
  const phase = ref<'reading' | 'read' | 'failed'>('reading')
  const reading = computed<UnsentReading>(() => {
    if (phase.value !== 'read') return phase.value
    if (deps.syncStatus?.queueUnread?.value) return 'failed'
    return entries.value.length < (deps.syncStatus?.parkedCount.value ?? 0)
      ? 'incomplete'
      : 'complete'
  })
  let latest = 0

  function storedName(table: string, id: string, tripId: string | null): string | undefined {
    switch (table) {
      case TABLE.trips:
        return trips.getTrip(id)?.name
      case TABLE.items:
        return master.getItem(id)?.name
      case TABLE.templates:
        return master.getTemplate(id)?.name
      case TABLE.tags:
        return master.tagList.find((tag) => tag.id === id)?.name
      case TABLE.tripSeries:
        return master.getSeries(id)?.name
      case TABLE.tripItems:
        return tripId ? trips.getItems(tripId).find((i) => i.id === id)?.name : undefined
      case TABLE.travelers:
        return tripId ? trips.getTravelers(tripId).find((tr) => tr.id === id)?.name : undefined
      case TABLE.containers:
        return tripId ? trips.getContainers(tripId).find((c) => c.id === id)?.name : undefined
      default:
        return undefined
    }
  }

  function madeAt(entry: ParkedMutation): number {
    try {
      return parseHLC(entry.mutation.hlc).millis
    } catch {
      return entry.at
    }
  }

  function describe(entry: ParkedMutation): UnsentEntry {
    const { mutation } = entry
    const { type, id: tripId } = partitionRef(entry.partition)
    const given = mutation.fields?.name
    const name =
      typeof given === 'string' && given !== ''
        ? given
        : storedName(mutation.table, mutation.id, tripId)
    const kind = ENTITY_LABELS[mutation.table]
    const subject = name
      ? t('sync.detail.unsent.quoted', { name })
      : kind
        ? t(kind)
        : mutation.table
    const trip = type === 'trip' && tripId ? trips.getTrip(tripId) : undefined
    const reasonKey = rejectionReasonKey(entry.reason)
    return {
      key: `${mutation.table}:${mutation.id}:${mutation.hlc}`,
      mutationId: mutation.mutation_id,
      subject,
      what: t(WHAT_KEYS[mutation.op], { subject }),
      where:
        type === 'master'
          ? t('sync.detail.unsent.master')
          : (trip?.name ?? t('sync.detail.unsent.tripGone')),
      tripKnown: trip !== undefined,
      madeAt: madeAt(entry),
      reason: reasonKey ? t(reasonKey) : t('sync.detail.unsent.reasonUnknown'),
      rawReason: entry.reason,
    }
  }

  /**
   * Never rejects, and may never settle where the storage does not answer:
   * nothing waits for it, and `reading` says how far it got.
   */
  async function refresh(): Promise<void> {
    const mine = ++latest
    phase.value = 'reading'
    entries.value = []
    let parked: ParkedMutation[]
    try {
      // A change is counted as parked before it is written.
      await deps.outbox?.whenPersisted()
      parked = (await deps.outbox?.loadParked()) ?? []
    } catch {
      if (mine === latest) phase.value = 'failed'
      return
    }
    if (mine !== latest) return
    entries.value = parked.map(describe)
    phase.value = 'read'
  }

  return { entries, reading, refresh }
}
