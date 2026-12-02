import { PATH } from './paths'

/** The pattern no other route outranks: whatever address nothing else matched. */
export const UNKNOWN_ROUTE_PATH = '/:pathMatch(.*)*'

let pending = false

/** U4: lands on the overview and notes that the shell owes a word, as it may run before mount. */
export function unknownRouteRedirect(): string {
  pending = true
  return PATH.dashboard
}

/** True once per unknown address: the shell's cue to say where the person landed and why. */
export function takeUnknownRouteNotice(): boolean {
  const owed = pending
  pending = false
  return owed
}
