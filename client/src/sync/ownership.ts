import type { OutboxOwner } from '@/sync/outboxStore'

/** Whose a queued mutation is (C2); unknown while nobody is logged in, so the login boot parks nothing. */
export function ownership(
  stamp: OutboxOwner,
  current: OutboxOwner,
): 'mine' | 'foreign' | 'unknown' {
  if (stamp.origin !== current.origin) return 'foreign'
  if (stamp.subject === current.subject) return 'mine'
  if (current.subject === null) return 'unknown'
  return 'foreign'
}
