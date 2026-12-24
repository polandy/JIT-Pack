/**
 * What a refused row does not take with it (Sync-API §5.1, FR-13.1).
 *
 * A row made offline can name another one made offline: a trip its new series, a trip row
 * its new item. When the server refuses the first, the second is refused for naming it, and
 * so is everything that hangs on the second. A row that can do without the refused one is
 * sent again without it, and what was refused only for its sake is sent again as it was.
 */
import { MUTATION_OP, MUTATION_OUTCOME, type Mutation, type PushResponse } from '@/api/types'
import { OPTIONAL_PARENTS } from '@/api/tables'
import { rowKey } from '@/sync/outboxKeys'
import { isRepeatable } from '@/sync/rejectionReasons'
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

/** What one drain remembers across its batches. */
export class Drain {
  clockReset = false
  readonly chances = new SecondChances()
  /** What took the place of a change after this drain read its queue, by the replaced id. */
  readonly changed = new Map<string, Mutation>()
  /** Whether the pull put changes back into the queue, which this drain still sends. */
  putBack = false
}

/** A queued change as the outbox hands it over, with the reason where the server gave one. */
export interface RefusedChange {
  mutation: Mutation
  reason: string
}

export interface Salvage {
  /** The changes that take the place of queued ones, by the id of the one replaced. */
  changed: Map<string, Mutation>
  /** How many of them were sent without a row they had named. */
  kept: number
}

export class RefusedParents {
  private readonly ids = new Set<string>()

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
   */
  salvage(
    refused: RefusedChange[],
    queue: Mutation[],
    held: ReadonlySet<string> | undefined,
    chances: SecondChances,
    nextClock: () => string,
  ): Salvage {
    const changed = new Map<string, Mutation>()
    const recreated = new Set<string>()
    let kept = 0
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
      changed.set(mutation.mutation_id, again)
      chances.mutations.add(again.mutation_id)
      if (creates) {
        chances.rows.add(mutation.id)
        recreated.add(mutation.id)
      }
      if (without.cut) kept++
    }
    const answered = new Set(refused.map(({ mutation }) => mutation.mutation_id))
    for (const later of queue) {
      if (!recreated.has(later.id) || answered.has(later.mutation_id)) continue
      changed.set(later.mutation_id, { ...later, mutation_id: newId(), hlc: nextClock() })
    }
    return { changed, kept }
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
    const hangsOn = chances.rows.has(id) || named.some((value) => chances.rows.has(value))
    return cut || hangsOn ? { fields: left, cut } : null
  }
}

function isDeletedLater(mutation: Mutation, queue: Mutation[]): boolean {
  return queue
    .slice(queue.indexOf(mutation) + 1)
    .some((m) => m.op === MUTATION_OP.delete && rowKey(m) === rowKey(mutation))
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
