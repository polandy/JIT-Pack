/** Server mode's row cache (ADR-112): the pulled rows and each partition's cursor, kept for one owner. */

import type { PullChange } from '@/api/types'
import type { IndexedDBPersistence, MetaGuard } from '@/local/persistence'
import { tryTabLock, type TabLocks } from '@/local/tabLock'
import { newId } from '@/lib/ids'
import type { OutboxOwner } from '@/sync/outboxStore'
import type { PartitionState } from '@/sync/outboxOptions'
import { MASTER_PARTITION, tripPartition, type PartitionRef } from '@/sync/partition'

/** The cache's database, apart from Local Mode's `jitpack-local`. */
export const SERVER_CACHE_DB = 'jitpack-server-cache'

/** The Web Lock of the one tab that keeps what it pulls. */
const WRITER_LOCK = SERVER_CACHE_DB

const OWNER_KEY = 'owner'
const PARTITION_PREFIX = 'partition:'
const MASTER_SUFFIX = 'master'
const TRIP_SUFFIX = 'trip:'

/** A partition as a start finds it; `partial` where the cache holds only rows a second tab edited. */
export type CachedPartition = PartitionState & { partial?: true }

/** The same as it is stored; `reset` tells one reset to 0 from another of the same rows. */
type StoredState = CachedPartition & { reset?: string }

/** What a start finds in the cache. */
export interface CachedRows {
  changes: PullChange[]
  partitions: [PartitionRef, CachedPartition][]
}

/** The row cache as the server backend uses it. */
export interface RowCache {
  /** Claims the cache for `owner` and returns its rows, or `null` when it stays unused this session. */
  open(owner: OutboxOwner): Promise<CachedRows | null>
  /** Resolves once the rows are written or the write failed; it never rejects. */
  saveRows(changes: PullChange[]): Promise<void>
  /** Resolves true once the state is kept, false where it was not written; it never rejects. */
  savePartition(partition: PartitionRef, state: PartitionState): Promise<boolean>
  /**
   * Notes a change of this tab's own to `rows` (`table/id`). Where another tab keeps the pulled rows,
   * what the server made of the change may never reach the cache, so the next start reads the partition
   * again. It never rejects.
   */
  markEdited(partition: PartitionRef, rows: string[]): Promise<void>
  /** Resolves once every save issued so far has finished, failed ones included. */
  whenSaved(): Promise<void>
}

function partitionKey(partition: PartitionRef): string {
  return (
    PARTITION_PREFIX + (partition.type === 'master' ? MASTER_SUFFIX : TRIP_SUFFIX + partition.id)
  )
}

function partitionOf(key: string): PartitionRef {
  const rest = key.slice(PARTITION_PREFIX.length)
  return rest === MASTER_SUFFIX ? MASTER_PARTITION : tripPartition(rest.slice(TRIP_SUFFIX.length))
}

function sameOwner(a: OutboxOwner, b: OutboxOwner): boolean {
  return a.origin === b.origin && a.subject === b.subject
}

function union(a: string[], b: string[] = []): string[] {
  return [...new Set([...a, ...b])]
}

/**
 * A cache over `persistence`; every write is dropped until `open` claimed it. Of the tabs open at
 * once the first keeps what it pulls; another keeps only its own changes and the resets of its
 * discards. Without `locks` every tab writes, and only the cursors are compared.
 */
export function createRowCache(persistence: IndexedDBPersistence, locks?: TabLocks): RowCache {
  let active = false
  /** Gives the writer's part back; null while another tab has it. */
  let release: (() => void) | null = null
  /** Per partition key, the state this tab last read or wrote, as JSON: over any other one it writes no cursor. */
  const known = new Map<string, string>()
  // C2: another page may claim the cache for another account; a write lands only while the stamp is still this one.
  let claimed: MetaGuard | null = null
  // ADR-112 driver 4: a cursor waits for the rows before it, and none is kept once a row write failed.
  let rowsWritten: Promise<void> = Promise.resolve()
  let rowsLost = false
  let settled: Promise<void> = Promise.resolve()

  function track(write: Promise<void>): Promise<void> {
    settled = Promise.all([settled, write]).then(() => {})
    return write
  }

  function giveBack(): void {
    release?.()
    release = null
  }

  async function claim(owner: OutboxOwner): Promise<CachedRows | null> {
    known.clear()
    const stamp = (await persistence.getMeta(OWNER_KEY)) as OutboxOwner | undefined
    if (stamp && sameOwner(stamp, owner)) {
      const changes = await persistence.load()
      const partitions = await persistence.getMetaPrefixed(PARTITION_PREFIX)
      for (const [key, state] of partitions) known.set(key, JSON.stringify(state))
      return {
        changes,
        partitions: partitions.map(([key, state]) => {
          const { reset: _, ...found } = state as StoredState
          return [partitionOf(key), found]
        }),
      }
    }
    // Signed out: the cache stays the account's, unread and unwritten (C2).
    if (stamp && stamp.origin === owner.origin && owner.subject === null) return null
    if (stamp) await persistence.clear()
    await persistence.putMeta(OWNER_KEY, owner)
    return { changes: [], partitions: [] }
  }

  /** Stores what `next` makes of a partition's stored state; `mine` says this tab knows that one. */
  function replaceState(
    partition: PartitionRef,
    guard: MetaGuard,
    next: (stored: StoredState | undefined, mine: boolean) => StoredState | undefined,
  ): Promise<boolean> {
    const key = partitionKey(partition)
    let own: string | undefined
    const update = (stored: unknown) => {
      const mine = JSON.stringify(stored) === known.get(key)
      const written = next(stored as StoredState | undefined, mine)
      own = mine ? JSON.stringify(written) : undefined
      return written
    }
    return persistence.updateMeta(key, update, guard).then(
      () => {
        // Over another tab's state this one is no base for a cursor: the next start reads again.
        if (own) known.set(key, own)
        else known.delete(key)
        return true
      },
      () => false,
    )
  }

  /** A reset to 0, which has the partition read again; it keeps the held rows stored before it. */
  function resetOver(stored: StoredState | undefined, held: string[]): StoredState {
    const partial = stored ? stored.partial : !release
    return {
      cursor: 0,
      held: union(held, stored?.held),
      reset: newId(),
      ...(partial && { partial }),
    }
  }

  return {
    async open(owner) {
      // Before the read: what the tab before this one wrote last is then in it.
      release ??= locks ? await tryTabLock(WRITER_LOCK, locks) : () => {}
      try {
        const found = await claim(owner)
        active = found !== null
        if (!active) giveBack()
        claimed = {
          key: OWNER_KEY,
          holds: (stamp) => !!stamp && sameOwner(stamp as OutboxOwner, owner),
        }
        return found
      } catch {
        giveBack()
        return null
      }
    },
    async saveRows(changes) {
      if (!active || !claimed) return
      // A change not from the feed has no seq: this tab's own, which no other tab holds.
      const kept = release ? changes : changes.filter((c) => c.seq === 0)
      const write = persistence.save(kept, claimed).catch(() => {
        rowsLost = true
      })
      rowsWritten = Promise.all([rowsWritten, write]).then(() => {})
      await track(write)
    },
    async savePartition(partition, state) {
      // Cursor 0 is a discard's reset: it claims no rows, so it stands over every other.
      const reset = state.cursor === 0
      if (!active || !claimed || (!release && !reset)) return false
      const guard = claimed
      const kept = rowsWritten.then(async () => {
        if (rowsLost) return false
        let taken = true
        const written = await replaceState(partition, guard, (stored, mine) => {
          if (reset) return resetOver(stored, state.held)
          if (mine) return state
          taken = false
          // The rows are cached all the same, and the reread drops only what it knows was held (ADR-110).
          if (!stored) return undefined
          const { partial: _, ...base } = stored
          return { ...base, held: union(state.held, stored.held) }
        })
        return written && taken
      })
      await track(kept.then(() => {}))
      return kept
    },
    async markEdited(partition, rows) {
      if (!active || !claimed || release) return
      const marked = replaceState(partition, claimed, (stored) => resetOver(stored, rows))
      await track(marked.then(() => {}))
    },
    whenSaved: async () => {
      await settled
      await persistence.whenSettled()
    },
  }
}
