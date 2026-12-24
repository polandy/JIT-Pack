<script setup lang="ts">
import { IonIcon, IonBadge } from '@ionic/vue'
import { warningOutline } from 'ionicons/icons'
import { computed } from 'vue'

import { t } from '@/i18n'
import { SYNC_GLYPHS } from './syncGlyphs'
import type { SyncState } from '@/composables/useSyncStatus'

const props = withDefaults(
  defineProps<{
    state: SyncState
    pendingCount: number
    label: string
    /** NFR-4.13: a newer build waits for the next launch — a quiet dot, no urgency. */
    updateReady?: boolean
    /** G-2: changes that were not sent; above 0 the glyph warns with their number. */
    parkedCount?: number
  }>(),
  { updateReady: false, parkedCount: 0 },
)

const emit = defineEmits<{
  tap: []
}>()

const parked = computed(() => props.parkedCount > 0)
const icon = computed(() => (parked.value ? warningOutline : SYNC_GLYPHS[props.state]))
const name = computed(() =>
  parked.value ? t('sync.unsentLabel', { n: props.parkedCount }) : props.label,
)
</script>

<template>
  <button
    class="sync-indicator"
    :class="[state, { parked }]"
    :title="name"
    :aria-label="name"
    data-testid="sync-indicator"
    :data-state="state"
    @click="emit('tap')"
  >
    <IonIcon :icon="icon" :class="{ spinning: state === 'syncing' && !parked }" />
    <span v-if="updateReady" class="update-dot" data-testid="sync-indicator-update" />
    <!--
      The queue, not the connection: the outbox is durable (B2), so a queue
      outlives the offline state that made it — a reload, or a trip
      partition still waiting for its trip to be opened. Gated on `offline`,
      this would claim everything was sent while it was not.
    -->
    <!-- One corner, one number: what was not sent outranks what still waits. -->
    <IonBadge v-if="parked" class="unsent-count" data-testid="sync-unsent-count">
      {{ parkedCount }}
    </IonBadge>
    <IonBadge v-else-if="pendingCount > 0" color="warning" data-testid="sync-queue-count">
      {{ pendingCount }}
    </IonBadge>
  </button>
</template>

<style scoped>
.sync-indicator {
  position: relative;
  display: inline-flex;
  align-items: center;
  background: none;
  border: none;
  cursor: pointer;
  padding: 4px 8px;
  color: var(--ion-color-medium);
}

/*
 * Without this the icon inherits the button's text size and renders at ~13 px
 * beside 25 px neighbours — at which point the Local Mode phone outline has no
 * discernible features left and reads as a missing-glyph box. The size comes
 * from the table invariant 9 points at.
 */
.sync-indicator ion-icon {
  font-size: var(--jp-icon-md);
}

.sync-indicator.synced {
  color: var(--ion-color-success);
}

.sync-indicator.syncing {
  color: var(--ion-color-primary);
}

.sync-indicator.offline,
.sync-indicator.unread {
  color: var(--ion-color-warning);
}

/* Over every state's colour but the refused write's, which follows. */
.sync-indicator.parked {
  color: var(--ion-color-warning);
}

.sync-indicator.local {
  color: var(--ion-color-medium);
}

.sync-indicator.unsaved {
  color: var(--ion-color-danger);
}

/* The waiting-update mark (NFR-4.13): anchored to the glyph's corner so it
   reads as an annotation of the status, not a fifth state. The lower corner,
   because the upper one is the queue count's. */
.update-dot {
  position: absolute;
  bottom: 4px;
  right: 4px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--jp-action);
}

.spinning {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

/* The count rides the glyph's corner rather than standing beside it: in the
   row it widened the button the moment a write was queued, and every glyph
   to its left jumped sideways on each load that flushed the queue (G-2). */
ion-badge {
  position: absolute;
  top: 0;
  right: 0;
  font-size: var(--jp-text-3xs);
  padding: 2px 4px;
}

ion-badge.unsent-count {
  --background: var(--ct-ember);
  --color: var(--ct-on-accent);
}
</style>
