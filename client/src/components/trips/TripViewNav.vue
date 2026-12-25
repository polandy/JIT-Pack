<script setup lang="ts">
/** The trip's views under the page's name, each a labelled tile in two rows (FR-21.21, ADR-111). */
import { IonIcon } from '@ionic/vue'
import { computed, inject } from 'vue'
import { useTripViewSwitch } from '@/composables/shared/useTripViewSwitch'
import { t } from '@/i18n'
import { useTripStore } from '@/stores/tripStore'
import {
  absentViews,
  tripViewColumns,
  tripViewEntry,
  tripViewPills,
  type TripViewEntry,
  type TripViewId,
} from '@/lib/tripViews'
import { TRIP_VIEW_COUNTS } from '@/kernel/tripViewCounts'

const props = defineProps<{
  tripId: string
  /** Which view this screen is; its tile renders as the current one. */
  current: TripViewId
  /** In the compact row's sheet (ADR-116): taller tiles, and the choice is the sheet's to carry out. */
  sheet?: boolean
}>()
const emit = defineEmits<{ choose: [view: TripViewEntry] }>()

// FR-30.3: the composition root provides the counts, so the frame imports no module.
const counts = inject(TRIP_VIEW_COUNTS, {})

const tripStore = useTripStore()

const views = computed(() =>
  tripViewPills(props.current, absentViews(tripStore.getTrip(props.tripId))).map((id) =>
    tripViewEntry(id, props.tripId, counts),
  ),
)

const columns = computed(() => tripViewColumns(views.value.length))

const switchTo = useTripViewSwitch(() => props.current)

function choose(view: TripViewEntry) {
  if (props.sheet) emit('choose', view)
  else switchTo(view)
}
</script>

<template>
  <nav
    class="trip-views"
    :class="{ sheet }"
    :aria-label="t('packing.tripViews')"
    data-testid="trip-views"
    :style="{ '--trip-view-columns': columns, '--trip-view-count': views.length }"
  >
    <button
      v-for="view in views"
      :key="view.id"
      class="view"
      :class="{ current: view.id === props.current }"
      :data-testid="view.testid"
      :aria-current="view.id === props.current ? 'page' : undefined"
      :aria-label="view.label"
      @click="choose(view)"
    >
      <IonIcon :icon="view.icon" aria-hidden="true" />
      <span class="name" aria-hidden="true">{{ view.name }}</span>
      <span
        v-if="view.count > 0 && view.id !== props.current"
        class="count jp-num"
        :class="{ 'count-new': view.countIsNew }"
        aria-hidden="true"
        :data-testid="`${view.testid}-count`"
        >{{ view.count }}</span
      >
    </button>
  </nav>
</template>

<style scoped>
/* Two rows of equal columns: every view in sight, its word under its glyph (ADR-111). */
.trip-views {
  display: grid;
  grid-template-columns: repeat(var(--trip-view-columns), minmax(0, 1fr));
  gap: 6px;
  margin-top: 10px;
}

.view {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  min-width: 0;
  min-height: 48px;
  padding: 5px 2px;
  border: 1px solid var(--ct-surface1);
  border-radius: var(--jp-r-sm);
  background: var(--ct-surface0);
  color: var(--ct-subtext0);
  cursor: pointer;
}

.view ion-icon {
  font-size: var(--jp-icon-sm);
}

.name {
  max-width: 100%;
  font-size: var(--jp-text-2xs);
  font-weight: var(--jp-weight-semibold);
  line-height: 1.15;
  text-align: center;
  overflow-wrap: anywhere;
}

.trip-views.sheet {
  gap: 10px 8px;
  margin-top: 14px;
}

.sheet .view {
  gap: 5px;
  min-height: 68px;
}

.sheet .view ion-icon {
  font-size: var(--jp-icon-md);
}

.sheet .name {
  font-size: var(--jp-text-sm);
}

/* Where you are, in the action role a chosen thing wears everywhere (G-11). */
.view.current {
  border-color: var(--jp-action);
  background: color-mix(in srgb, var(--jp-action) 12%, transparent);
  color: var(--jp-action);
  cursor: default;
}

.count {
  position: absolute;
  top: -6px;
  right: -5px;
  min-width: 17px;
  height: 17px;
  padding: 0 4px;
  border-radius: var(--jp-r-pill);
  background: var(--ct-surface2);
  color: var(--ct-text);
  font-size: var(--jp-text-3xs);
  font-weight: var(--jp-weight-bold);
  line-height: 17px;
  text-align: center;
}

/* FR-7.13: something new waits there, in the colour the notes' own *neu* marker wears. */
.count.count-new {
  background: var(--jp-action);
  color: var(--ct-base);
}
</style>
