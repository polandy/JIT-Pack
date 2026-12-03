<script setup lang="ts">
/**
 * *Fällig* — what is overdue, due today or in the next two days, read above
 * a list's sections (M25's FR-7.14 block, M6's FR-30.11 block; one component
 * for both). Headed like those sections (D5) and marked in the overdue ink:
 * it is the one place on the screen that asks to be read first. Not a drop
 * target — what makes a line pressing is its day, not where it was put.
 */
import { IonList } from '@ionic/vue'

import ListSection from '@/components/global/ListSection.vue'

defineProps<{ title: string; count: number; testid: string }>()
</script>

<template>
  <ListSection class="due-block" :title="title" :count="String(count)" :testid="testid">
    <IonList class="due-rows">
      <slot />
    </IonList>
  </ListSection>
</template>

<style scoped>
.due-block :deep(.head-name) {
  color: var(--ct-ember);
}

.due-rows {
  padding: 0;
  background: transparent;
}

.due-block :deep(ion-item) {
  --background: color-mix(in srgb, var(--ct-ember) 6%, var(--jp-surface-card));
}
</style>
