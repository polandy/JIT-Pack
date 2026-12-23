<script setup lang="ts">
/** The trip's views under the page's name, each a labelled tile in two rows (FR-21.21, ADR-111). */
import { IonIcon, useIonRouter } from '@ionic/vue'
import { computed, inject } from 'vue'
import { useRouter } from 'vue-router'
import { t } from '@/i18n'
import { cancelPendingChange, pendingRoute } from '@/router/outletRest'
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
}>()

const router = useRouter()
const ionRouter = useIonRouter()
// FR-30.3: the composition root provides the counts, so the frame imports no module.
const counts = inject(TRIP_VIEW_COUNTS, {})

const tripStore = useTripStore()

const views = computed(() =>
  tripViewPills(props.current, absentViews(tripStore.getTrip(props.tripId))).map((id) =>
    tripViewEntry(id, props.tripId, counts),
  ),
)

const columns = computed(() => tripViewColumns(views.value.length))

/** The packing list is the others' parent (ADR-011), so reaching it is a return, not a push (ADR-046). */
function go(view: TripViewEntry) {
  if (view.id === props.current) {
    // The view in sight, tapped while another is on its way: stay.
    if (pendingRoute()) void cancelPendingChange(router)
    return
  }
  if (view.id === 'packing') ionRouter.navigate(view.path, 'back', 'replace')
  else router.push(view.path)
}
</script>

<template>
  <nav
    class="trip-views"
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
      @click="go(view)"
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
