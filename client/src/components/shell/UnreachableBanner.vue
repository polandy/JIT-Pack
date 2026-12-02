<script setup lang="ts">
// U1: the server did not answer and nothing has arrived yet; App.vue owns when it shows and what the presses do.
import { IonIcon } from '@ionic/vue'
import { cloudOfflineOutline } from 'ionicons/icons'

import { t } from '@/i18n'

withDefaults(
  defineProps<{
    /** True while a retry is under way — no second press. */
    retrying?: boolean
  }>(),
  { retrying: false },
)

const emit = defineEmits<{
  /** Ask the server again. */
  retry: []
  /** Forget this connection and choose again. */
  change: []
}>()
</script>

<template>
  <div class="unreachable-banner" role="alert" data-testid="unreachable-banner">
    <div class="head">
      <IonIcon class="glyph" :icon="cloudOfflineOutline" />
      <span class="text">
        <strong>{{ t('unreachable.title') }}</strong>
        <span class="note">{{ t('unreachable.note') }}</span>
      </span>
    </div>
    <div class="actions">
      <button
        class="change"
        data-testid="unreachable-change"
        :disabled="retrying"
        @click="emit('change')"
      >
        {{ t('unreachable.change') }}
      </button>
      <button
        class="retry"
        data-testid="unreachable-retry"
        :disabled="retrying"
        @click="emit('retry')"
      >
        {{ retrying ? t('unreachable.retrying') : t('unreachable.retry') }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.unreachable-banner {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 8px 12px 0;
  padding: 10px 12px;
  border: 1px solid color-mix(in srgb, var(--ct-straw) 45%, transparent);
  border-radius: var(--jp-r-md);
  background: color-mix(in srgb, var(--ct-straw) 16%, var(--jp-surface-page));
}

.head {
  display: flex;
  align-items: center;
  gap: 10px;
}

.glyph {
  flex: none;
  color: var(--ct-straw);
  font-size: var(--jp-icon-sm);
}

.text {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
}

.text strong {
  font-size: var(--jp-text-sm);
  font-weight: var(--jp-weight-semibold);
}

.note {
  color: var(--ct-subtext0);
  font-size: var(--jp-text-2xs);
}

.actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.actions button {
  min-height: 36px;
  padding: 7px 14px;
  border-radius: var(--jp-r-pill);
  font: inherit;
  font-size: var(--jp-text-sm);
  font-weight: var(--jp-weight-semibold);
  cursor: pointer;
}

.actions button:disabled {
  cursor: default;
  opacity: 0.6;
}

.retry {
  border: none;
  background: var(--jp-action);
  color: var(--ct-base);
}

.change {
  border: 1px solid var(--jp-surface-border);
  background: none;
  color: var(--ct-text);
}
</style>
