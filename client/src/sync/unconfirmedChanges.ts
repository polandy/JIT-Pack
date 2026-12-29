/**
 * The changes a push answered with `duplicate` and no recorded outcome, as a server older than
 * that field does (Sync-API §5.1). Such an answer says that the server knows them, not whether it
 * took or refused them, so each stays queued until the pull that follows shows its row.
 */
import { MUTATION_OUTCOME, type Mutation, type PullChange, type PushResponse } from '@/api/types'
import { rowKey } from '@/sync/outboxKeys'
import type { PartitionKey } from '@/sync/outboxStore'

interface Unconfirmed {
  mutation: Mutation
  /** This device's later changes of the same row, whose values stand in its place. */
  later: Mutation[]
}

/** What the server's rows say: taken, or still open. */
export interface Verdict {
  taken: Mutation[]
  open: Mutation[]
}

export class UnconfirmedChanges {
  private readonly waiting = new Map<PartitionKey, Unconfirmed[]>()

  /** Starts a drain, whose push answers anew. */
  clear(key: PartitionKey): void {
    this.waiting.delete(key)
  }

  /** Notes the changes `resp` leaves open, and returns the others of `pushed`. `queue` holds no refused one. */
  note(key: PartitionKey, pushed: Mutation[], resp: PushResponse, queue: Mutation[]): Mutation[] {
    // Recorded conflicts are those of a merge, which is a change that was taken.
    const open = new Set(
      resp.results
        .filter(
          (r) => r.outcome === MUTATION_OUTCOME.duplicate && !r.recorded && !r.conflicts?.length,
        )
        .map((r) => r.mutation_id),
    )
    const noted: Unconfirmed[] = []
    const settled = pushed.filter((mutation) => {
      if (!open.has(mutation.mutation_id)) return true
      const later = queue
        .slice(queue.indexOf(mutation) + 1)
        .filter((m) => rowKey(m) === rowKey(mutation))
      // A later delete, or a row made again after this one, leaves nothing of the change to look for.
      if (later.some((m) => m.op === 'delete' || mutation.op === 'delete')) return true
      noted.push({ mutation, later })
      return false
    })
    this.waiting.set(key, [...(this.waiting.get(key) ?? []), ...noted])
    return settled
  }

  /** The changes still without a verdict. */
  open(key: PartitionKey): Mutation[] {
    return (this.waiting.get(key) ?? []).map(({ mutation }) => mutation)
  }

  /** Judges the changes whose row is among `pulled`. */
  judge(key: PartitionKey, pulled: PullChange[]): Verdict {
    const rows = new Map(pulled.map((change) => [rowKey(change), change]))
    return this.settle(key, (entry) => {
      const row = rows.get(rowKey(entry.mutation))
      return row && shows(row, entry)
    })
  }

  /** Judges what no page brought, once the feed is read to its end: only whether the row is there can be told. */
  judgeRest(key: PartitionKey, held: ReadonlySet<string> | undefined): Verdict {
    return this.settle(
      key,
      ({ mutation }) =>
        mutation.op !== 'upsert' && (mutation.op === 'insert') === !!held?.has(rowKey(mutation)),
    )
  }

  private settle(key: PartitionKey, taken: (entry: Unconfirmed) => boolean | undefined): Verdict {
    const verdict: Verdict = { taken: [], open: [] }
    const undecided = (this.waiting.get(key) ?? []).filter((entry) => {
      const answer = taken(entry)
      if (answer !== undefined) verdict[answer ? 'taken' : 'open'].push(entry.mutation)
      return answer === undefined
    })
    this.waiting.set(key, undecided)
    return verdict
  }
}

/** Whether the server's row carries the change: that it is there, its clock, or every value that still counts. */
function shows({ deleted, row }: PullChange, { mutation, later }: Unconfirmed): boolean {
  // FR-24.3: a delete of a row still referred to retires it.
  if (mutation.op === 'delete') return deleted || row?.['retired_at'] != null
  if (deleted || !row) return false
  // Its id was made for it, so nothing else can have created the row.
  if (mutation.op === 'insert') return true
  if (row['updated_hlc'] === mutation.hlc) return true
  return Object.entries(mutation.fields ?? {}).every(
    ([field, value]) =>
      later.some((m) => m.fields && field in m.fields) || plain(row[field]) === plain(value),
  )
}

/** SQLite has no boolean, and a missing value is null. */
function plain(value: unknown): unknown {
  return typeof value === 'boolean' ? Number(value) : (value ?? null)
}
