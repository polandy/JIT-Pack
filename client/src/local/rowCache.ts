/** Server mode's row cache (ADR-112): the pulled rows and each partition's cursor, kept for one owner. */

import type { PullChange } from '@/api/types'
import type { IndexedDBPersistence, MetaGuard } from '@/local/persistence'
import type { OutboxOwner } from '@/sync/outboxStore'
import type { PartitionState } from '@/sync/outboxOptions'
import { MASTER_PARTITION, tripPartition, type PartitionRef } from '@/sync/partition'

/** The cache's database, apart from Local Mode's `jitpack-local`. */
export const SERVER_CACHE_DB = 'jitpack-server-cache'

const OWNER_KEY = 'owner'
const PARTITION_PREFIX = 'partition:'
const MASTER_SUFFIX = 'master'
const TRIP_SUFFIX = 'trip:'

/** What a start finds in the cache. */
export interface CachedRows {
  changes: PullChange[]
  partitions: [PartitionRef, PartitionState][]
}

/** The row cache as the server backend uses it. */
export interface RowCache {
  /** Claims the cache for `owner` and returns its rows, or `null` when it stays unused this session. */
  open(owner: OutboxOwner): Promise<CachedRows | null>
  /** Resolves once the rows are written or the write failed; it never rejects. */
  saveRows(changes: PullChange[]): Promise<void>
  /** Resolves true once the state is kept, false where it was not written; it never rejects. */
  savePartition(partition: PartitionRef, state: PartitionState): Promise<boolean>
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

/** A cache over `persistence`; every write is dropped until `open` claimed it. */
export function createRowCache(persistence: IndexedDBPersistence): RowCache {
  let active = false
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

  async function claim(owner: OutboxOwner): Promise<CachedRows | null> {
    const stamp = (await persistence.getMeta(OWNER_KEY)) as OutboxOwner | undefined
    if (stamp && sameOwner(stamp, owner)) {
      const changes = await persistence.load()
      const partitions = await persistence.getMetaPrefixed(PARTITION_PREFIX)
      return {
        changes,
        partitions: partitions.map(([key, state]) => [partitionOf(key), state as PartitionState]),
      }
    }
    // Signed out: the cache stays the account's, unread and unwritten (C2).
    if (stamp && stamp.origin === owner.origin && owner.subject === null) return null
    if (stamp) await persistence.clear()
    await persistence.putMeta(OWNER_KEY, owner)
    return { changes: [], partitions: [] }
  }

  return {
    async open(owner) {
      try {
        const found = await claim(owner)
        active = found !== null
        claimed = {
          key: OWNER_KEY,
          holds: (stamp) => !!stamp && sameOwner(stamp as OutboxOwner, owner),
        }
        return found
      } catch {
        return null
      }
    },
    async saveRows(changes) {
      if (!active || !claimed) return
      const write = persistence.save(changes, claimed).catch(() => {
        rowsLost = true
      })
      rowsWritten = Promise.all([rowsWritten, write]).then(() => {})
      await track(write)
    },
    async savePartition(partition, state) {
      if (!active || !claimed) return false
      const guard = claimed
      const kept = rowsWritten.then(async () => {
        if (rowsLost) return false
        return persistence.putMeta(partitionKey(partition), state, guard).then(
          () => true,
          () => false,
        )
      })
      await track(kept.then(() => {}))
      return kept
    },
    whenSaved: async () => {
      await settled
      await persistence.whenSettled()
    },
  }
}
