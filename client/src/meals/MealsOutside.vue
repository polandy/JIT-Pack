<script setup lang="ts">
/**
 * M31's meals on a day the trip no longer has, as M29 lists what lies outside
 * the trip: each with its day, a tap opening its sheet, where another day
 * brings it back.
 */
import { computed } from 'vue'

import { t } from '@/i18n'
import { shortDueDay } from '@/lib/taskDueText'
import { mealsOutsideTrip } from './domain/mealPlan'
import { useMealSheet } from './sheet'
import { MEAL_KIND_OUT, type Meal } from './types'

const props = defineProps<{ tripId: string; meals: readonly Meal[]; days: readonly string[] }>()

const sheet = useMealSheet()
const outside = computed(() => mealsOutsideTrip(props.meals, props.days))
</script>

<template>
  <section v-if="outside.length > 0" data-testid="m31-outside">
    <h2 class="group">
      <span>{{ t('meals.outside') }}</span>
      <span class="jp-num">{{ outside.length }}</span>
    </h2>
    <div class="rows jp-card">
      <button
        v-for="meal in outside"
        :key="meal.id"
        type="button"
        class="outside-row"
        :data-testid="`m31-outside-${meal.id}`"
        @click="sheet.openMeal(tripId, meal.id)"
      >
        <span class="day jp-num">{{ shortDueDay(meal.on_date) }}</span>
        <span class="name"
          ><template v-if="meal.kind === MEAL_KIND_OUT">🍴 </template>{{ meal.title }}</span
        >
      </button>
    </div>
  </section>
</template>

<style scoped>
.group {
  display: flex;
  justify-content: space-between;
  margin: 14px 18px 6px;
  color: var(--ct-subtext0);
  font-size: var(--jp-text-xs);
  font-weight: var(--jp-weight-semibold);
}

.rows {
  margin: 0 12px 12px;
  padding: 4px 0;
}

.outside-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: var(--jp-hit);
  width: calc(100% - 16px);
  margin: 6px 8px;
  padding: 9px 10px;
  border: 0;
  border-radius: var(--jp-r-sm);
  background: var(--jp-surface-sunken);
  color: var(--ct-text);
  font: inherit;
  text-align: start;
  cursor: pointer;
}

.outside-row .day {
  flex: none;
  color: var(--ct-subtext1);
  font-size: var(--jp-text-sm);
}

.outside-row .name {
  min-width: 0;
  font-weight: var(--jp-weight-semibold);
  overflow-wrap: anywhere;
}

.outside-row:focus-visible {
  outline: 2px solid var(--jp-action);
  outline-offset: -2px;
}
</style>
