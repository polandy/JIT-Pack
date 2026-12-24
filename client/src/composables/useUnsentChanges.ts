/**
 * G-2 — the changes this device parked, in the words the sync sheet shows.
 */
import { computed, ref, shallowRef, watch, type Ref } from 'vue'

import { TABLE } from '@/api/tables'
import type { MutationOp } from '@/api/types'
import { intlLocale, t, type MessageKey } from '@/i18n'
import { copyText } from '@/lib/clipboard'
import { ENTITY_LABELS } from '@/lib/fieldLabels'
import { useMasterStore } from '@/stores/masterStore'
import { useTripStore } from '@/stores/tripStore'
import { parseHLC } from '@/sync/hlc'
import type { SyncOutbox } from '@/sync/outbox'
import { changeKey, partitionRef } from '@/sync/outboxKeys'
import type { ParkedMutation } from '@/sync/outboxStore'
import { PARK_REASON } from '@/sync/parkReasons'
import { resendOutlook, type ResendOutlook } from '@/sync/parkedOutlook'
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
  outlook: ResendOutlook
  /** From the press on "send again" until the server's answer. */
  sending: boolean
  /** When a resend of this change was last refused, or null. */
  refusedAgainAt: number | null
}

/** What became of a resend: gone to the server, or listed again. */
export interface ResendResult {
  sent: number
  left: number
}

/** A change's time as the sheet shows it: the day only where it is not `now`'s. */
export function unsentWhen(at: number, now: number): string {
  const date = new Date(at)
  const time = date.toLocaleTimeString(intlLocale(), { timeStyle: 'short' })
  const today = new Date(now)
  if (date.toDateString() === today.toDateString()) return time
  today.setDate(today.getDate() - 1)
  const day =
    date.toDateString() === today.toDateString()
      ? new Intl.RelativeTimeFormat(intlLocale(), { numeric: 'auto' }).format(-1, 'day')
      : date.toLocaleDateString(intlLocale(), {
          weekday: 'short',
          day: '2-digit',
          month: '2-digit',
        })
  return `${day}, ${time}`
}

/**
 * Whether "send all again" takes this change. An unconfirmed one asks to be
 * checked first, so only its own card sends it.
 */
export function sendableInBulk({ outlook, rawReason }: UnsentEntry): boolean {
  return outlook.kind === 'ok' && rawReason !== PARK_REASON.unconfirmed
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
  syncStatus: {
    /** The outbox's own count, which includes what it could not write. */
    parkedCount: Readonly<Ref<number>>
    /** The queue itself was not read, so no list of its parked changes is the whole answer. */
    queueUnread: Readonly<Ref<boolean>>
    setParked(n: number, reason: string | null): void
    setPendingCount(n: number): void
  }
  now: () => number
  drainMaster: () => Promise<void>
  drainTrip: (tripId: string) => Promise<void>
  /** Offers the undo: true to go on, false where the discard was taken back. */
  confirmDiscard: () => Promise<boolean>
}): {
  entries: Readonly<Ref<UnsentEntry[]>>
  reading: Readonly<Ref<UnsentReading>>
  refresh(): Promise<void>
  resend(keys: string[]): Promise<ResendResult>
  discard(key: string): Promise<void>
  /** Puts every listed change on the clipboard as text. */
  copyAll(): Promise<{ ok: boolean; count: number }>
} {
  const trips = useTripStore()
  const master = useMasterStore()
  const listed = shallowRef<ParkedMutation[]>([])
  const sending = ref(new Set<string>())
  /** Discarded on screen, while the undo is still on offer or the outbox is at it. */
  const hidden = ref(new Set<string>())
  const refused = ref(new Map<string, number>())
  const phase = ref<'reading' | 'read' | 'failed'>('reading')
  /** A list already read is being read again; until then its count is not judged. */
  const rereading = ref(false)
  const entries = computed(() =>
    listed.value.filter((entry) => !hidden.value.has(keyOf(entry))).map(describe),
  )
  const reading = computed<UnsentReading>(() => {
    if (phase.value !== 'read') return phase.value
    if (deps.syncStatus.queueUnread.value) return 'failed'
    return !rereading.value && listed.value.length < deps.syncStatus.parkedCount.value
      ? 'incomplete'
      : 'complete'
  })
  let latest = 0
  let current: Promise<void> = Promise.resolve()

  // A change parked while the list is open belongs in it. A resend reads for itself.
  watch(
    deps.syncStatus.parkedCount,
    (count, before) => {
      if (count > before && latest > 0 && sending.value.size === 0) void reread()
    },
    { flush: 'sync' },
  )

  function keyOf({ mutation }: ParkedMutation): string {
    return changeKey(mutation)
  }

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
    const key = keyOf(entry)
    return {
      key,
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
      outlook: resendOutlook(entry, deps.outbox?.canRequeue(entry) ?? false, deps.now()),
      sending: sending.value.has(key),
      refusedAgainAt: refused.value.get(key) ?? null,
    }
  }

  /**
   * Never rejects, and may never settle where the storage does not answer:
   * nothing waits for it, and `reading` says how far it got.
   */
  function refresh(): Promise<void> {
    phase.value = 'reading'
    listed.value = listed.value.filter((entry) => sending.value.has(keyOf(entry)))
    rereading.value = false
    return read()
  }

  /** Reads again without emptying the list, so what is on screen stays where it is. */
  function reread(): Promise<void> {
    rereading.value = phase.value === 'read'
    return read()
  }

  function read(): Promise<void> {
    const mine = ++latest
    current = (async () => {
      let parked: ParkedMutation[]
      try {
        // A change is counted as parked before it is written.
        await deps.outbox?.whenPersisted()
        parked = (await deps.outbox?.loadParked()) ?? []
      } catch {
        if (mine !== latest) return current
        listed.value = []
        phase.value = 'failed'
        rereading.value = false
        return
      }
      // Overtaken: whoever waits for this one gets the newer answer.
      if (mine !== latest) return current
      listed.value = inListedOrder(parked)
      phase.value = 'read'
      rereading.value = false
    })()
    return current
  }

  /**
   * A change refused again is parked anew, at the store's end; on screen it stays where it stood.
   * One still being sent is in no store of parked changes, and keeps its card.
   */
  function inListedOrder(read: ParkedMutation[]): ParkedMutation[] {
    const known = new Set(read.map(keyOf))
    const inFlight = listed.value.filter(
      (entry) => sending.value.has(keyOf(entry)) && !known.has(keyOf(entry)),
    )
    const parked = [...read, ...inFlight]
    const places = new Map(listed.value.map((entry, place) => [keyOf(entry), place]))
    const placeOf = (entry: ParkedMutation) => places.get(keyOf(entry)) ?? places.size
    return parked.sort((a, b) => placeOf(a) - placeOf(b))
  }

  function recount(outbox: SyncOutbox): void {
    deps.syncStatus.setParked(outbox.parkedCount(), outbox.lastParkedReason())
  }

  async function resend(keys: string[]): Promise<ResendResult> {
    const { outbox } = deps
    const chosen = listed.value.filter((entry) => {
      const key = keyOf(entry)
      if (!keys.includes(key) || sending.value.has(key) || !outbox) return false
      return resendOutlook(entry, outbox.canRequeue(entry), deps.now()).kind === 'ok'
    })
    if (!outbox || chosen.length === 0) return { sent: 0, left: 0 }
    const taken = new Set(chosen.map(keyOf))
    taken.forEach((key) => {
      sending.value.add(key)
      refused.value.delete(key)
    })
    const parkedAgain = new Map<string, ParkedMutation>()
    const watcher = (entry: ParkedMutation) => {
      if (taken.has(keyOf(entry))) parkedAgain.set(keyOf(entry), entry)
    }
    outbox.parkWatchers.add(watcher)
    try {
      const parts = await outbox.requeue(chosen.map((entry) => entry.mutation.mutation_id))
      recount(outbox)
      deps.syncStatus.setPendingCount(outbox.totalPending())
      // In the order given: a trip's rows refer to the master feed's.
      for (const { id } of parts) {
        if (id === null) await deps.drainMaster()
        else await deps.drainTrip(id)
      }
      recount(outbox)
      // An unconfirmed one was answered, but not refused.
      parkedAgain.forEach((entry, key) => {
        if (entry.reason !== PARK_REASON.unconfirmed) refused.value.set(key, entry.at)
      })
      listed.value = listed.value.flatMap((entry) =>
        taken.has(keyOf(entry)) ? (parkedAgain.get(keyOf(entry)) ?? []) : [entry],
      )
    } finally {
      outbox.parkWatchers.delete(watcher)
      taken.forEach((key) => sending.value.delete(key))
    }
    await reread()
    const listedStill = new Set(listed.value.map(keyOf))
    const went = chosen.filter(
      (entry) =>
        !parkedAgain.has(keyOf(entry)) && !listedStill.has(keyOf(entry)) && !outbox.isQueued(entry),
    )
    return { sent: went.length, left: parkedAgain.size }
  }

  async function discard(key: string): Promise<void> {
    const { outbox } = deps
    const entry = listed.value.find((candidate) => keyOf(candidate) === key)
    if (!outbox || !entry || hidden.value.has(key) || sending.value.has(key)) return
    const tripKnown = describe(entry).tripKnown
    hidden.value.add(key)
    try {
      if (!(await deps.confirmDiscard())) return
      const parts = await outbox.discard([entry.mutation.mutation_id])
      if (parts.length === 0) {
        await reread()
        return
      }
      listed.value = listed.value.filter((other) => keyOf(other) !== key)
      recount(outbox)
      // The pull brings the server's rows back. A trip this device does not hold has
      // nothing on screen to repair, and its pull would be refused.
      for (const { id } of parts) {
        if (id === null) await deps.drainMaster()
        // In the foreground: a pull that fails must show, the discarded row still stands.
        else if (tripKnown) await deps.drainTrip(id)
      }
      await reread()
    } finally {
      hidden.value.delete(key)
    }
  }

  async function copyAll(): Promise<{ ok: boolean; count: number }> {
    const listedNow = entries.value
    const line = (label: MessageKey, value: string) => `${t(label)}: ${value}`
    const text = listedNow
      .map((entry) =>
        [
          entry.what,
          line('sync.detail.unsent.copy.trip', entry.where),
          line('sync.detail.unsent.copy.when', unsentWhen(entry.madeAt, deps.now())),
          line('sync.detail.unsent.copy.why', entry.reason),
          line('sync.detail.unsent.copy.server', entry.rawReason),
        ].join('\n'),
      )
      .join('\n\n')
    return { ok: await copyText(text), count: listedNow.length }
  }

  return { entries, reading, refresh, resend, discard, copyAll }
}
