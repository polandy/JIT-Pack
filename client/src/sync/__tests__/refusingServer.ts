/**
 * A small stand-in for the server that keeps the rules a refused parent turns on: a foreign
 * key refuses the row that names a missing parent, a refusal is remembered under its mutation id,
 * it leaves a tombstone a re-sent insert has to outrank, and each field keeps its newest write.
 */
import type { Mutation, MutationResult, PullChange } from '@/api/types'
import { TABLE } from '@/api/tables'
import { fixedClock } from '@/__tests__/fixedClock'
import { MAX_CLOCK_AHEAD_MS, parseHLC } from '@/sync/hlc'
import { REJECTION_REASON } from '@/sync/rejectionReasons'

export class FakeServer {
  readonly rows = new Map<string, Record<string, unknown>>()
  readonly takenNames = new Set<string>()
  /** Rows refused whatever they name. */
  readonly refusedIds = new Set<string>()
  pushes = 0
  private readonly memo = new Map<string, MutationResult>()
  /** The clock of each field's newest write, by `id/field`. */
  private readonly clocks = new Map<string, string>()
  private readonly tombstones = new Map<string, string>()
  private readonly feeds = new Map<string, PullChange[]>()

  /** `namesRecorded`: whether a replay carries the recorded outcome, as an older server's does not. */
  constructor(private readonly namesRecorded: boolean) {}

  private feed(path: string): PullChange[] {
    const key = path.includes('/master') ? 'master' : 'trip'
    if (!this.feeds.has(key)) this.feeds.set(key, [])
    return this.feeds.get(key)!
  }

  push(path: string, mutations: Mutation[]) {
    this.pushes++
    const results = mutations.map((m) => this.apply(this.feed(path), m))
    return { results, pull_hint: { next_cursor: 0 } }
  }

  private apply(feed: PullChange[], m: Mutation): MutationResult {
    const recorded = this.memo.get(m.mutation_id)
    if (recorded) {
      const { outcome, ...rest } = recorded
      return this.namesRecorded
        ? { ...rest, outcome: 'duplicate', recorded: outcome }
        : { mutation_id: m.mutation_id, outcome: 'duplicate' }
    }
    const seq = feed.length + 1
    if (parseHLC(m.hlc).millis > fixedClock() + MAX_CLOCK_AHEAD_MS) {
      const row = this.rows.get(m.id) ?? null
      feed.push({ seq, table: m.table, id: m.id, deleted: !row, row })
      return { mutation_id: m.mutation_id, outcome: 'rejected', error: REJECTION_REASON.clockAhead }
    }
    const reason = this.refusalOf(m)
    this.memo.set(m.mutation_id, {
      mutation_id: m.mutation_id,
      outcome: reason ? 'rejected' : 'applied',
      ...(reason && { error: reason }),
    })
    if (reason) {
      const row = this.rows.get(m.id) ?? null
      if (!row) this.bury(m)
      feed.push({ seq, table: m.table, id: m.id, deleted: !row, row })
      return { mutation_id: m.mutation_id, outcome: 'rejected', error: reason }
    }
    if (m.op === 'delete') {
      this.rows.delete(m.id)
      this.bury(m)
      feed.push({ seq, table: m.table, id: m.id, deleted: true, row: null })
      return { mutation_id: m.mutation_id, outcome: 'applied' }
    }
    const held = this.rows.get(m.id)
    const clockOf = (field: string) => (held && this.clocks.get(`${m.id}/${field}`)) ?? ''
    const newer = Object.entries(m.fields ?? {}).filter(([field]) => m.hlc > clockOf(field))
    for (const [field] of newer) this.clocks.set(`${m.id}/${field}`, m.hlc)
    const before = String(held?.updated_hlc ?? '')
    this.rows.set(m.id, {
      ...held,
      ...Object.fromEntries(newer),
      id: m.id,
      updated_hlc: m.hlc > before ? m.hlc : before,
    })
    feed.push({ seq, table: m.table, id: m.id, deleted: false, row: this.rows.get(m.id)! })
    return { mutation_id: m.mutation_id, outcome: 'applied' }
  }

  private refusalOf(m: Mutation): string | null {
    if (m.table === TABLE.tripMembers && !this.rows.has(String(m.fields?.trip_id))) {
      return REJECTION_REASON.notAuthorized
    }
    if (!this.rows.has(m.id)) {
      if (m.op !== 'insert') return REJECTION_REASON.constraintViolated
      if (m.hlc <= (this.tombstones.get(m.id) ?? '')) return REJECTION_REASON.rowDeleted
      if (this.takenNames.has(String(m.fields?.name))) return REJECTION_REASON.constraintViolated
    }
    const missing = Object.entries(m.fields ?? {}).some(
      ([column, value]) =>
        column.endsWith('_id') && value !== null && !this.rows.has(String(value)),
    )
    return missing || this.refusedIds.has(m.id) ? REJECTION_REASON.constraintViolated : null
  }

  private bury({ id, hlc }: Mutation) {
    if (hlc > (this.tombstones.get(id) ?? '')) this.tombstones.set(id, hlc)
  }

  /** Lets a row be created again under the clock it was refused with. */
  forgetTombstone(id: string) {
    this.tombstones.delete(id)
  }

  pull(path: string) {
    const cursor = Number(/cursor=(\d+)/.exec(path)?.[1] ?? 0)
    const feed = this.feed(path)
    const latest = new Map(feed.slice(cursor).map((c) => [c.id, c]))
    return { changes: [...latest.values()], next_cursor: feed.length, has_more: false }
  }
}
