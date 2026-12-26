/**
 * What a form's user changed since it opened (NFR-4.2a): a form compares its
 * drafts with the values it was opened with, never with the live row, so a
 * field or person another device changed meanwhile is not taken for an edit
 * and written back.
 */

/** The fields of `now` that differ from `opened`: only those are the user's edit. */
export function editedFields<T extends object>(opened: T, now: T): Partial<T> {
  const edited: Partial<T> = {}
  for (const key of Object.keys(now) as (keyof T)[]) {
    if (now[key] !== opened[key]) edited[key] = now[key]
  }
  return edited
}

/** The people a choice gained and lost since it opened; null (everybody) names nobody. */
export interface MemberEdits {
  added: string[]
  removed: string[]
  /** Whether the choice differs at all — everybody and a named set differ even with nobody named. */
  changed: boolean
}

/** Who was added and who removed between the choice at opening and the one now. */
export function memberEdits(
  opened: readonly string[] | null,
  now: readonly string[] | null,
): MemberEdits {
  const before = new Set(opened ?? [])
  const after = new Set(now ?? [])
  const added = [...after].filter((id) => !before.has(id))
  const removed = [...before].filter((id) => !after.has(id))
  return {
    added,
    removed,
    changed: added.length > 0 || removed.length > 0 || (opened === null) !== (now === null),
  }
}

/**
 * Who goes after a save (null is everybody): the live people with only whom the
 * user added or removed since opening. A choice opened on everybody is written
 * as named; a merge naming the whole roster is everybody; one leaving nobody
 * keeps the user's own choice.
 */
export function applyMemberEdits(
  roster: readonly string[],
  live: readonly string[] | null,
  opened: readonly string[] | null,
  now: readonly string[] | null,
): string[] | null {
  if (now === null) return null
  let merged: string[]
  if (opened === null) merged = [...now]
  else {
    const current = live ?? roster
    const { added, removed } = memberEdits(opened, now)
    merged = [
      ...current.filter((id) => !removed.includes(id)),
      ...added.filter((id) => !current.includes(id)),
    ]
    if (merged.length === 0) merged = [...now]
  }
  const named = new Set(merged)
  if (named.size === 0 || roster.every((id) => named.has(id))) return null
  return merged
}
