/**
 * What a refused row does not take with it (Sync-API §5.1, FR-13.1).
 *
 * A row made offline can name another one made offline: a trip its new series, a trip row
 * its new item. When the server refuses the first, the second is refused for naming it, and
 * so is everything that hangs on the second. A row that can do without the refused one is
 * sent again without it, and what was refused only for its sake is sent again as it was.
 */
import {
  MUTATION_OP,
  MUTATION_OUTCOME,
  type Mutation,
  type PullChange,
  type PushResponse,
} from '@/api/types'
import { OPTIONAL_PARENTS } from '@/api/tables'
import { clockAfter } from '@/sync/hlc'
import { rowKey } from '@/sync/outboxKeys'
import type { QueueMarks } from '@/sync/outboxStore'
import { PARK_REASON } from '@/sync/parkReasons'
import type { RejectionReport } from '@/sync/pushReports'
import { isRepeatable, REJECTION_REASON } from '@/sync/rejectionReasons'
import { newId } from '@/lib/ids'

/** The rows of a partition the last pull left on the server, by `rowKey`. */
type Held = ReadonlySet<string> | undefined

const OPTIONAL_COLUMNS: Partial<Record<string, readonly { column: string }[]>> = OPTIONAL_PARENTS

/** The reason recorded when the server refused the envelope without words. */
const UNSPECIFIED_REJECTION = 'the server refused the change'

/** What one drain has already sent again, so nothing is sent again twice for the same reason. */
export class SecondChances {
  /** Rows the server did not have and is asked to take again. */
  readonly rows = new Set<string>()
  readonly mutations = new Set<string>()
}

/** What one drain remembers across its batches, and what it has to say at its end. */
export class Drain {
  clockReset = false
  readonly chances = new SecondChances()
  /** What took the place of a change after this drain read its queue, by the replaced id. */
  readonly changed = new Map<string, Mutation>()
  /** Whether the pull put changes back into the queue, which this drain still sends. */
  putBack = false
  /** Refused changes that wait for the pull to show whether a row they hang on is missing. */
  private deferred: RefusedChange[] = []
  /** Changes with a lost answer whose row does not show them. */
  private unshown: RefusedChange[] = []
  private readonly deferredRows = new Set<string>()
  private count = 0
  private reason: string | null = null
  private kept = 0

  /**
   * Keeps back what only the pull can decide, and returns the rest: a change refused perhaps
   * only because a row is missing whose own refusal went unheard (`open` holds the changes
   * whose answer was lost), and the insert of a row that was `held` before this push.
   */
  holdBack(refused: RefusedChange[], open: Mutation[], held: Held): RefusedChange[] {
    for (const { op, id } of open) if (op === MUTATION_OP.insert) this.deferredRows.add(id)
    return refused.filter((change) => {
      const { mutation, reason } = change
      const undecided = isHeldInsert(mutation, held) || hangsOnAny(mutation, this.deferredRows)
      if (!isRepeatable(reason) || !undecided) return true
      this.deferredRows.add(mutation.id)
      this.deferred.push(change)
      return false
    })
  }

  /** Keeps back what the pull did not show, to be decided together with what `holdBack` kept. */
  addUnshown(changes: Mutation[]): void {
    const reason = PARK_REASON.unconfirmed
    this.unshown.push(...changes.map((mutation) => ({ mutation, reason })))
  }

  /** What was kept back and has not been replaced since, once the pull was read to its end. */
  takeDeferred(): RefusedChange[] {
    const left = [...this.unshown, ...this.deferred].filter(
      ({ mutation }) => !this.changed.has(mutation.mutation_id),
    )
    this.deferred = []
    this.unshown = []
    this.deferredRows.clear()
    return left
  }

  /** Counts changes the server refused for good; of an unconfirmed one nobody knows that. */
  addRefused(parked: RefusedChange[]): void {
    const refused = parked.filter(({ reason }) => reason !== PARK_REASON.unconfirmed)
    this.count += refused.length
    this.reason = refused.at(-1)?.reason ?? this.reason
  }

  /** Counts changes the server took without a row they had named. */
  addKept(kept: number): void {
    this.kept += kept
  }

  /** What the person is told about this drain, or null when nothing was refused or cut. */
  report(): Pick<RejectionReport, 'count' | 'reason' | 'kept'> | null {
    const { count, reason, kept } = this
    return count + kept > 0 ? { count, reason, kept } : null
  }
}

/** A queued change as the outbox hands it over, with the reason where the server gave one. */
export interface RefusedChange {
  mutation: Mutation
  reason: string
}

export class RefusedParents {
  private readonly ids = new Set<string>()
  /** What is remembered of queued changes, by mutation id; stored beside each of them. */
  private readonly marks = new Map<string, QueueMarks>()

  marksOf({ mutation_id }: Mutation): QueueMarks | undefined {
    return this.marks.get(mutation_id)
  }

  /** Adds to what is remembered of a change: found in storage, or learned now. */
  mark({ mutation_id }: Mutation, { cut, refused }: QueueMarks): void {
    if (!cut && refused === undefined) return
    const marks = { ...(cut && { cut }), ...(refused !== undefined && { refused }) }
    this.marks.set(mutation_id, { ...this.marks.get(mutation_id), ...marks })
  }

  /** Forgets these changes and returns how many of them were cut. */
  takeCut(mutations: Mutation[]): number {
    const cut = mutations.filter((m) => this.marksOf(m)?.cut).length
    for (const { mutation_id } of mutations) this.marks.delete(mutation_id)
    return cut
  }

  /**
   * The mutations of `chunk` the server refused (§9), now or on an earlier push, in the order they
   * were queued. An older server's `duplicate` counts only where the refusal was heard before.
   */
  refusedOf(chunk: Mutation[], resp: PushResponse): RefusedChange[] {
    const results = new Map(resp.results.map((r) => [r.mutation_id, r]))
    return chunk.flatMap((mutation) => {
      const result = results.get(mutation.mutation_id)
      const heard =
        result?.outcome === MUTATION_OUTCOME.duplicate ? this.marksOf(mutation)?.refused : undefined
      const outcome = result?.recorded ?? result?.outcome
      if (outcome !== MUTATION_OUTCOME.rejected && heard === undefined) return []
      return [{ mutation, reason: result?.error ?? heard ?? UNSPECIFIED_REJECTION }]
    })
  }

  /** Notes a row the server refused to create, unless it is known to hold it all the same. */
  note(mutation: Mutation, held: Held): void {
    if (mutation.op === MUTATION_OP.insert && !isHeldInsert(mutation, held)) {
      this.ids.add(mutation.id)
    }
  }

  /** The row is on the server after all, or is on its way there again. */
  forget(id: string): void {
    this.ids.delete(id)
  }

  /**
   * Finds the changes among `refused` that can be sent again and builds them anew, in the order
   * of `queue`, which holds them all. A new id, because the old one is only answered `duplicate`.
   *
   * A row is created again under the next clock after this device's refused changes of it: their
   * tombstones carry those clocks, and the server takes nothing older. No later one, because the
   * device cannot tell a refusal it did not hear from a row that was taken and then changed or
   * deleted by somebody else, and that has to win. For the same reason a row the server holds is
   * never created again. A later change of the row moves only where it would lose to the new clock.
   * Returns what takes the place of queued changes, by the id of the one replaced.
   */
  salvage(
    refused: RefusedChange[],
    queue: Mutation[],
    held: Held,
    chances: SecondChances,
  ): Map<string, Mutation> {
    const changed = new Map<string, Mutation>()
    const reasons = new Map(refused.map((c) => [c.mutation.mutation_id, c.reason]))
    const leftTombstone = (m: Mutation) => {
      const reason = reasons.get(m.mutation_id) ?? this.marksOf(m)?.refused
      return reason !== undefined && isRepeatable(reason)
    }
    /** The clock of the last change so far of each row that is created again. */
    const newest = new Map<string, string>()
    const replace = (old: Mutation, again: Mutation, cut: boolean) => {
      changed.set(old.mutation_id, again)
      this.mark(again, { cut: this.takeCut([old]) > 0 || cut })
    }
    /** The change's own clock, or the next one after the row's last where that is not newer. */
    const inOrder = ({ id, hlc }: Mutation) => {
      const last = newest.get(id)
      if (last === undefined) return hlc
      newest.set(id, hlc > last ? hlc : clockAfter(last))
      return newest.get(id)!
    }
    for (const [at, mutation] of queue.entries()) {
      const reason = reasons.get(mutation.mutation_id)
      if (reason === undefined) {
        const hlc = inOrder(mutation)
        if (hlc !== mutation.hlc)
          replace(mutation, { ...mutation, mutation_id: newId(), hlc }, false)
        continue
      }
      const later = queue.slice(at + 1).filter((m) => rowKey(m) === rowKey(mutation))
      const without = this.withoutRefused(mutation, chances)
      const wanted =
        isRepeatable(reason) &&
        !isHeldInsert(mutation, held) &&
        without !== null &&
        (without.cut || !chances.mutations.has(mutation.mutation_id)) &&
        !later.some((m) => m.op === MUTATION_OP.delete)
      if (!wanted) {
        this.note(mutation, held)
        continue
      }
      if (mutation.op === MUTATION_OP.insert) {
        const clocks = [mutation, ...later.filter(leftTombstone)].map(({ hlc }) => hlc)
        newest.set(
          mutation.id,
          clocks.reduce((a, b) => (a > b ? a : b)),
        )
        chances.rows.add(mutation.id)
      }
      const again = {
        ...mutation,
        fields: without.fields,
        mutation_id: newId(),
        hlc: inOrder(mutation),
      }
      replace(mutation, again, without.cut)
      chances.mutations.add(again.mutation_id)
    }
    return changed
  }

  /**
   * The change's fields without the refused rows it can do without; null when it needs one
   * of them, when nothing is left of it, or when no refused row had a part in its refusal.
   */
  private withoutRefused(
    { op, table, id, fields }: Mutation,
    chances: SecondChances,
  ): { fields: Record<string, unknown>; cut: boolean } | null {
    if (op === MUTATION_OP.delete || !fields) return null
    const left = { ...fields }
    const createsRow = op === MUTATION_OP.insert || chances.rows.has(id)
    let cut = false
    for (const { column } of OPTIONAL_COLUMNS[table] ?? []) {
      if (!this.ids.has(left[column] as string)) continue
      cut = true
      // An edit says nothing about the column instead: the server's own value stands.
      if (createsRow) left[column] = null
      else delete left[column]
    }
    const named = Object.values(left) as string[]
    if (named.length === 0 || named.some((value) => this.ids.has(value))) return null
    return cut || hangsOnAny({ id, fields: left }, chances.rows) ? { fields: left, cut } : null
  }
}

/** Whether the change is of one of `rows` or names one. */
function hangsOnAny({ id, fields }: Pick<Mutation, 'id' | 'fields'>, rows: ReadonlySet<string>) {
  return rows.has(id) || Object.values(fields ?? {}).some((value) => rows.has(value as string))
}

/** Whether the change would create a row that `held` says is there. */
function isHeldInsert(mutation: Mutation, held: Held): boolean {
  return mutation.op === MUTATION_OP.insert && !!held?.has(rowKey(mutation))
}

/**
 * The rows only this device can take back (ADR-031). The server re-logs the row it refused, and
 * the next pull replaces the optimistic copy. It cannot do so for `out_of_scope`: the row belongs
 * to another trip, and an entry for it in this partition would hand over a foreign row's snapshot
 * (P-3). A row this partition may not touch is a row it must not keep.
 */
export function rowsToDrop(parked: RefusedChange[]): PullChange[] {
  return parked
    .filter(({ reason }) => reason === REJECTION_REASON.outOfScope)
    .map(({ mutation: { table, id } }) => ({ seq: 0, table, id, deleted: true, row: null }))
}

/** Follows a change to what took its place, however often it was replaced. */
export function currentOf(
  changed: ReadonlyMap<string, Mutation>,
): (mutation: Mutation) => Mutation {
  return (mutation) => {
    let current = mutation
    while (changed.has(current.mutation_id)) current = changed.get(current.mutation_id)!
    return current
  }
}
