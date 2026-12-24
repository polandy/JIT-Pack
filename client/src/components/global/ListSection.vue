<script setup lang="ts">
/**
 * One section of a two-part list — M25's phase, M6's list (one component so
 * the two read alike). Its head names it and
 * counts what stands under it; the caller fills the groups and the fold.
 * Headless where the page draws it inside its `RestLine`.
 *
 * Its rows live in one `ListCard` under the head. A section of groups
 * (`grouped`) holds none itself: each `ListGroup` brings its own.
 */
import ListCard from '@/components/global/ListCard.vue'
import SectionHead from '@/components/global/SectionHead.vue'

withDefaults(
  defineProps<{
    title: string
    count?: string | null
    headless?: boolean
    /** The slot is `ListGroup`s and folds, which bring their own cards. */
    grouped?: boolean
    testid: string
  }>(),
  { count: null, headless: false, grouped: false },
)
</script>

<template>
  <section class="list-section" :data-testid="testid">
    <SectionHead v-if="!headless" :title="title" :count="count" />
    <slot v-if="grouped" />
    <ListCard v-else>
      <slot />
    </ListCard>
  </section>
</template>

<style scoped>
.list-section :deep(.section-head) {
  margin: 24px 16px 8px;
}

/* The groups sit in one list per section, each in its own card. */
.list-section :deep(.list-groups) {
  /* Ionic clips a list to its box, which would cut the last card's shadow. */
  contain: none;
  overflow: visible;
  padding: 0 0 8px;
  background: transparent;
}
</style>
