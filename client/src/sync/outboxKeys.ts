/** The outbox's own keys: one per partition, and one per row within it. */
import type { Mutation, PullChange } from '@/api/types'
import type { PartitionKey } from '@/sync/outboxStore'
import type { PartitionRef, PartitionType } from '@/sync/partition'

/** The partition key prefix a trip's queue carries in storage. */
const TRIP_PREFIX = 'trip:'
/** The partition key the master feed's queue carries in storage. */
export const MASTER_KEY = 'master'

export function partitionKey(type: PartitionType, id: string | null): PartitionKey {
  return type === 'master' ? MASTER_KEY : `${TRIP_PREFIX}${id}`
}

/** partitionRef is `partitionKey` read backwards, for the boot replay. */
export function partitionRef(key: PartitionKey): PartitionRef {
  return key === MASTER_KEY
    ? { type: 'master', id: null }
    : { type: 'trip', id: key.slice(TRIP_PREFIX.length) }
}

/** A row's identity within its partition, as the held set keeps it. */
export function rowKey(change: Pick<PullChange, 'table' | 'id'>): string {
  return `${change.table}/${change.id}`
}

/** A change's identity: the row and the clock stay when a resend takes a new mutation id. */
export function changeKey({ table, id, hlc }: Mutation): string {
  return `${table}:${id}:${hlc}`
}

/** rowKey read backwards; a table name never contains the slash. */
export function splitRowKey(key: string): [string, string] {
  const slash = key.indexOf('/')
  return [key.slice(0, slash), key.slice(slash + 1)]
}
