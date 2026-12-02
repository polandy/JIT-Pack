import { computed, ref, type ComputedRef, type Ref } from 'vue'

import { serverDidNotAnswer } from '@/sync/apiClient'

/** How long a boot request may stay unanswered before the server counts as unreachable (U1). */
export const BOOT_REQUEST_TIMEOUT_MS = 8_000

/** What the shell's reachability notice is built from. */
export interface ServerReachDeps {
  /** One boot request to the instance; rejects when nothing answered in time. */
  probe: (signal: AbortSignal) => Promise<void>
  /** The master partition's rows are on the device. */
  masterLoaded: () => boolean
  /** The last master pull failed and none has succeeded since. */
  masterPullFailed: () => boolean
  /** Pull the master partition again. */
  pullAgain: () => Promise<void>
  /** The signal a probe is aborted by; a seam so a spec need not wait out the real one. */
  timeoutSignal?: () => AbortSignal
}

/** The shell's answer to "is the server answering, before anything has arrived?". */
export interface ServerReach {
  /** Nothing has arrived and the server did not answer: the notice is due. */
  unreachable: ComputedRef<boolean>
  /** A retry is under way. */
  retrying: Ref<boolean>
  /** Asks once; called at boot. */
  probe: () => Promise<void>
  /** Asks again and pulls again. */
  retry: () => Promise<void>
}

/** U1: a boot-time server that does not answer gets a state, ending once master rows arrive (then G-2 speaks). */
export function useServerReach(deps: ServerReachDeps): ServerReach {
  const timeoutSignal = deps.timeoutSignal ?? (() => AbortSignal.timeout(BOOT_REQUEST_TIMEOUT_MS))
  const probeFailed = ref(false)
  const retrying = ref(false)

  const unreachable = computed(
    () => !deps.masterLoaded() && (probeFailed.value || deps.masterPullFailed()),
  )

  async function probe(): Promise<void> {
    try {
      await deps.probe(timeoutSignal())
      probeFailed.value = false
    } catch (err) {
      probeFailed.value = serverDidNotAnswer(err)
    }
  }

  async function retry(): Promise<void> {
    if (retrying.value) return
    retrying.value = true
    try {
      await Promise.all([probe(), deps.pullAgain()])
    } finally {
      retrying.value = false
    }
  }

  return { unreachable, retrying, probe, retry }
}
