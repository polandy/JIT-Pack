<script setup lang="ts">
/**
 * *Fällig* — what is overdue, due today or in the next two days, read above
 * a list's sections (M25's FR-7.14 block, M6's FR-30.11 block; one component
 * for both). Headed like those sections (D5) and marked in the overdue ink:
 * it is the one place on the screen that asks to be read first, so its card
 * is tinted and edged in that ink too. Not a drop
 * target — what makes a line pressing is its day, not where it was put.
 */
import ListSection from '@/components/global/ListSection.vue'

defineProps<{ title: string; count: number; testid: string }>()
</script>

<template>
  <ListSection class="due-block" :title="title" :count="String(count)" :testid="testid">
    <slot />
  </ListSection>
</template>

<style scoped>
.due-block :deep(.head-name) {
  color: var(--ct-ember);
}

.due-block :deep(.jp-card) {
  border-color: color-mix(in srgb, var(--ct-ember) 40%, var(--jp-surface-border));
  background: var(--jp-surface-due);
}

/* Ember on an ember tint over the tinted card falls under 4.5:1; here the pill
   stands on the card plane inside an ember ring. */
.due-block :deep(.due-badge[data-due='overdue']) {
  outline: 1px solid color-mix(in srgb, var(--ct-ember) 45%, transparent);
  outline-offset: -1px;
  background: var(--jp-surface-card);
}
</style>
