/**
 * G-2 — what the app bar's indicator is told, bound once for both places the frame draws the bar.
 */
import { computed, type Ref } from 'vue'

import type { SyncStatus } from '@/composables/useSyncStatus'
import { capabilitiesOf, type ClientMode } from '@/mode'
import { swUpdateReady } from '@/pwa/register'

export function useHeaderSync(status: SyncStatus | null, mode: Readonly<Ref<ClientMode | null>>) {
  return computed(
    () =>
      status &&
      mode.value && {
        syncState: status.state.value,
        syncPendingCount: status.pendingCount.value,
        syncParkedCount: status.parkedCount.value,
        syncLabel: status.label.value,
        syncUpdateReady: swUpdateReady.value,
        syncLocal: !capabilitiesOf(mode.value).serverConnection,
      },
  )
}
