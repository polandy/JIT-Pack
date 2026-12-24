/**
 * "Never ask again" store for M14 review proposals, scoped to the
 * item–template pair (UI-Spec M14 decision).
 *
 * Deliberately device-local (localStorage): there is no synced table
 * for review preferences, and a dismissal is a UI muting, not domain
 * data — worst case another device asks once more.
 */

import { ref } from 'vue'

const STORAGE_KEY = 'jitpack_review_dismissed'

/** localStorage is not reactive: M4's closing card stays mounted under M14. */
const writes = ref(0)

function load(): Set<string> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return new Set(raw ? (JSON.parse(raw) as string[]) : [])
  } catch {
    return new Set()
  }
}

export function isDismissed(key: string): boolean {
  void writes.value
  return load().has(key)
}

export function dismissProposal(key: string): void {
  const dismissed = load()
  dismissed.add(key)
  localStorage.setItem(STORAGE_KEY, JSON.stringify([...dismissed]))
  writes.value++
}
