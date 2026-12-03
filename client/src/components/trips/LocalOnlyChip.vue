<script setup lang="ts">
/** Local Mode's plain state, said once on the trip list rather than as a glyph in every bar (G-2, ADR-111). */
import { IonIcon } from '@ionic/vue'
import { phonePortraitOutline } from 'ionicons/icons'
import { inject } from 'vue'
import { t } from '@/i18n'
import { isLocalMode } from '@/mode'
import { OPEN_SYNC_DETAIL } from '@/composables/syncDetail'

const local = isLocalMode()
const openDetail = inject(OPEN_SYNC_DETAIL, undefined)
</script>

<template>
  <button
    v-if="local"
    type="button"
    class="local-only"
    data-testid="m2-local-only"
    @click="openDetail?.()"
  >
    <IonIcon :icon="phonePortraitOutline" aria-hidden="true" />
    {{ t('trips.localOnly') }}
  </button>
</template>

<style scoped>
.local-only {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0 0 10px;
  padding: 4px 10px;
  border: 0;
  border-radius: var(--jp-r-pill);
  background: var(--ct-surface0);
  color: var(--ct-subtext1);
  font-size: var(--jp-text-xs);
  cursor: pointer;
}

.local-only ion-icon {
  font-size: var(--jp-icon-xs);
}
</style>
