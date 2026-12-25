<script setup lang="ts" generic="Key extends string">
/**
 * FR-25.11a: an active filter is never invisible — every value is a removable
 * chip. With none set the row states the grouping instead, the other thing
 * arranging the list. M4's row, and an excursion's list alike (FR-31.6).
 */
import { t } from '@/i18n'
import type { GroupBy } from '@/types/domain'

defineProps<{
  /** The screen's test-id prefix; spelled out where a chip's id has no other fixed part (`testid-gate`). */
  screen: 'm4' | 'm27'
  chips: readonly { key: Key; value: string; facetLabel: string; label: string }[]
  groupBy: GroupBy
  /** The list's own name before the grouping, where the page holds more than the list. */
  head?: string
}>()
defineEmits<{ toggle: [key: Key, value: string]; reset: [] }>()
</script>

<template>
  <div class="filter-bar" :data-testid="`${screen}-filter-bar`">
    <template v-if="chips.length > 0">
      <button
        v-for="chip in chips"
        :key="`${chip.key}:${chip.value}`"
        class="chip"
        :data-testid="`${screen === 'm4' ? 'm4' : 'm27'}-chip-${chip.key}-${chip.value}`"
        @click="$emit('toggle', chip.key, chip.value)"
      >
        <b>{{ chip.facetLabel }}</b> {{ chip.label }} <span class="x">×</span>
      </button>
      <button class="chip-reset" :data-testid="`${screen}-chip-reset`" @click="$emit('reset')">
        {{ t('filter.reset') }}
      </button>
    </template>
    <template v-else>
      <span v-if="head" class="list-head jp-eyebrow">{{ head }}</span>
      <span class="grouped-by">
        {{ t('filter.groupedBy', { axis: t(`group.${groupBy}` as const) }) }}
      </span>
    </template>
  </div>
</template>

<style scoped>
.filter-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  padding: 6px 12px;
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px;
  border: 1px solid var(--ct-glacier);
  border-radius: var(--jp-r-pill);
  background: none;
  color: var(--ct-text);
  font-size: var(--jp-text-xs);
  cursor: pointer;
}

.chip b {
  color: var(--ct-subtext0);
  font-weight: var(--jp-weight-semibold);
}

.chip .x {
  color: var(--ct-subtext0);
}

.chip-reset {
  background: none;
  border: none;
  color: var(--ct-glacier);
  font-size: var(--jp-text-xs);
  cursor: pointer;
}

.grouped-by {
  color: var(--ct-subtext0);
  font-size: var(--jp-text-xs);
}

/* The list's own head, in the eyebrow every other block on the page wears. */
.list-head {
  padding-inline-start: 4px;
}

.list-head + .grouped-by {
  margin-inline-start: auto;
}
</style>
