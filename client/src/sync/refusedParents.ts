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
import { rowKey } from '@/sync/outboxKeys'
import type { RejectionReport } from '@/sync/pushReports'
import { isRepeatable, REJECTION_REASON } from '@/sync/rejectionReasons'
import { newId } from '@/lib/ids'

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
  private readonly deferredRows = new Set<string>()
  private count = 0
  private reason: string | null = null
  private kept = 0

  /**
   * Keeps back what may have been refused only because a row is missing whose own refusal went
   * unheard: `open` holds the changes whose answer was lost. Returns what can be decided now.
   */
  holdBack(refused: RefusedChange[], open: Mutation[]): RefusedChange[] {
    for (const { op, id } of open) if (op === MUTATION_OP.insert) this.deferredRows.add(id)
    return refused.filter((change) => {
      const { mutation, reason } = change
      if (!isRepeatable(reason) || !hangsOnAny(mutation, this.deferredRows)) return true
      this.deferredRows.add(mutation.id)
      this.deferred.push(change)
      return false
    })
  }

  /** What was kept back and has not been replaced since, once the pull was read to its end. */
  takeDeferred(): RefusedChange[] {
    const left = this.deferred.filter(({ mutation }) => !this.changed.has(mutation.mutation_id))
    this.deferred = []
    this.deferredRows.clear()
    return left
  }

  /** Counts changes the server refused for good. */
  addRefused(parked: RefusedChange[]): void {
    this.count += parked.length
    this.reason = parked.at(-1)?.reason ?? this.reason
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
  /** The queued changes, by mutation id, that no longer name a refused row they named. */
  private readonly cut = new Set<string>()

  isCut({ mutation_id }: Mutation): boolean {
    return this.cut.has(mutation_id)
  }

  /** Remembers a change an earlier session had cut, or one that is queued again. */
  markCut({ mutation_id }: Mutation): void {
    this.cut.add(mutation_id)
  }

  /** Forgets these changes and returns how many of them were cut. */
  takeCut(mutations: Mutation[]): number {
    return mutations.filter(({ mutation_id }) => this.cut.delete(mutation_id)).length
  }

  /** Notes a row the server refused to create, unless it is known to hold it all the same. */
  note(mutation: Mutation, held: ReadonlySet<string> | undefined): void {
    if (mutation.op === MUTATION_OP.insert && !held?.has(rowKey(mutation))) {
      this.ids.add(mutation.id)
    }
  }

  /** The row is on the server after all, or is on its way there again. */
  forget(id: string): void {
    this.ids.delete(id)
  }

  /**
   * Finds the changes among `refused` that can be sent again and builds them anew, in order.
   * A new id, because the old one is only answered `duplicate`. A row that is created again
   * takes a new clock too, because its refusal left a tombstone with the old one, and so does
   * every later change of that row in `queue`, which would lose to the new clock otherwise.
   * Returns what takes the place of queued changes, by the id of the one replaced.
   */
  salvage(
    refused: RefusedChange[],
    queue: Mutation[],
    held: ReadonlySet<string> | undefined,
    chances: SecondChances,
    nextClock: () => string,
  ): Map<string, Mutation> {
    const changed = new Map<string, Mutation>()
    const recreated = new Set<string>()
    const replace = (old: Mutation, again: Mutation, cut: boolean) => {
      changed.set(old.mutation_id, again)
      if (this.cut.delete(old.mutation_id) || cut) this.markCut(again)
    }
    for (const { mutation, reason } of refused) {
      const without = this.withoutRefused(mutation, chances)
      const wanted =
        isRepeatable(reason) &&
        without !== null &&
        (without.cut || !chances.mutations.has(mutation.mutation_id)) &&
        !isDeletedLater(mutation, queue)
      if (!wanted) {
        this.note(mutation, held)
        continue
      }
      const creates = mutation.op === MUTATION_OP.insert || chances.rows.has(mutation.id)
      const again = {
        ...mutation,
        fields: without.fields,
        mutation_id: newId(),
        hlc: creates ? nextClock() : mutation.hlc,
      }
      replace(mutation, again, without.cut)
      chances.mutations.add(again.mutation_id)
      if (creates) {
        chances.rows.add(mutation.id)
        recreated.add(mutation.id)
      }
    }
    const answered = new Set(refused.map(({ mutation }) => mutation.mutation_id))
    for (const later of queue) {
      if (!recreated.has(later.id) || answered.has(later.mutation_id)) continue
      replace(later, { ...later, mutation_id: newId(), hlc: nextClock() }, false)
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

function isDeletedLater(mutation: Mutation, queue: Mutation[]): boolean {
  return queue
    .slice(queue.indexOf(mutation) + 1)
    .some((m) => m.op === MUTATION_OP.delete && rowKey(m) === rowKey(mutation))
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

/** The mutations of `chunk` the push response reports as rejected (§9), in the order they were queued. */
export function refusedOf(chunk: Mutation[], resp: PushResponse): RefusedChange[] {
  const rejected = new Map(
    resp.results
      .filter((r) => r.outcome === MUTATION_OUTCOME.rejected)
      .map((r) => [r.mutation_id, r]),
  )
  return chunk.flatMap((mutation) => {
    const result = rejected.get(mutation.mutation_id)
    return result ? [{ mutation, reason: result.error ?? UNSPECIFIED_REJECTION }] : []
  })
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
