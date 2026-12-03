<script setup lang="ts">
// U7: Local Mode is open in another tab; this one waits for that tab's lock instead of overwriting its rows.
import { browsersOutline } from 'ionicons/icons'

import EmptyState from '@/components/global/EmptyState.vue'
import { t } from '@/i18n'
</script>

<template>
  <div class="other-tab">
    <EmptyState
      :icon="browsersOutline"
      :title="t('sync.otherTab.title')"
      :hint="t('sync.otherTab.body')"
      testid="other-tab-notice"
    />
  </div>
</template>

<style scoped>
.other-tab {
  display: grid;
  place-items: center;
  min-height: 100%;
  background: var(--jp-surface-page);
}
</style>
