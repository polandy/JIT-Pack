<script setup lang="ts">
/**
 * M12 — Analytics (FR-8.1/8.2/10.4/14.3), built on the concept prototype
 * (dev-docs/UI_Concept_Prototype.html).
 *
 * Dimension switcher Person/Kategorie/Gepäck with a packed-in-planned bar
 * per dimension value; items without weight metadata stay out of the bars
 * and are counted honestly beside them. Tapping bars picks them — several
 * at once, like the facet sheet's chips (OR within a facet) — and one
 * button makes the picks the FR-25.11 facet and opens M4 grouped to match,
 * so the numbers picked are the list that appears. The pre-rebuild version
 * only set the grouping, and the tapped number was nowhere on screen. The trend section shows the
 * series' packed weight over the years and its most-flagged items, with
 * whatever history is synced.
 */
import { IonPage, IonSegment, IonSegmentButton, IonLabel, IonNote, IonButton } from '@ionic/vue'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

import {
  analyzeTrip,
  seriesTopFlagged,
  seriesWeightTrend,
  type AnalyticsDimension,
  type DimensionSlice,
} from '@/domain/analytics'
import { t } from '@/i18n'
import { formatValue, formatWeight } from '@/lib/format'
import { useMasterStore } from '@/stores/masterStore'
import { useTripStore } from '@/stores/tripStore'
import { useTripFrame } from '@/composables/shared/useTripFrame'
import { useTripScreen } from '@/composables/shared/useTripScreen'
import { setStoredFacet, setStoredGroupBy } from '@/composables/usePackingFilter'
import { tripPath } from '@/router/paths'
import { useOrchestrator } from '@/composables/shared/useOrchestrator'
import SectionHead from '@/components/global/SectionHead.vue'
import TripContent from '@/components/global/TripContent.vue'

const props = defineProps<{ tripId: string }>()

const router = useRouter()
const tripStore = useTripStore()
const masterStore = useMasterStore()
const orchestrator = useOrchestrator()

const { trip } = useTripScreen(props.tripId, orchestrator)

/**
 * FR-14.3: the trend runs across the trips of one series, so the heading
 * names the series. Not `trip.series_name`, a column no writer fills —
 * client or server — so reading it would always fall back to the trip's own
 * name. The series is in the master store; this resolves it, and falls back
 * only when the trip belongs to no series.
 */
const trendName = computed(
  () =>
    (trip.value?.series_id ? masterStore.getSeries(trip.value.series_id)?.name : null) ??
    trip.value?.name ??
    '',
)
const dimension = ref<AnalyticsDimension>('category')

const analysis = computed(() =>
  analyzeTrip(tripStore.getItems(props.tripId), dimension.value, {
    travelers: tripStore.getTravelers(props.tripId),
    containers: tripStore.getContainers(props.tripId),
  }),
)

const maxPlanned = computed(() => Math.max(1, ...analysis.value.slices.map((s) => s.plannedWeight)))

/** The absence bucket is UI copy, per facet convention (FR-25.11f/g). */
function sliceLabel(slice: DimensionSlice): string {
  if (slice.label !== null) return slice.label
  switch (dimension.value) {
    case 'person':
      return t('facet.shared')
    case 'category':
      return t('facet.noCategory')
    case 'container':
      return t('facet.noLuggage')
  }
}

/**
 * The bars picked so far, by slice key. A pick belongs to the dimension it
 * was made in — a person and a bag are two facets, AND'd in M4 — so
 * switching the dimension starts over rather than carrying keys that name
 * nothing here.
 */
const picked = ref<string[]>([])
watch(dimension, () => (picked.value = []))

function togglePick(slice: DimensionSlice) {
  picked.value = picked.value.includes(slice.key)
    ? picked.value.filter((key) => key !== slice.key)
    : [...picked.value, slice.key]
}

/**
 * The picked bars become the one facet in force and the grouping follows,
 * so the slices sit together on arrival (FR-25.11/25.18). Both writes land
 * before the navigation — M4 is still mounted behind this page (ADR-012).
 */
function openPicked() {
  setStoredFacet(props.tripId, dimension.value, picked.value)
  setStoredGroupBy(props.tripId, dimension.value)
  router.push(tripPath(props.tripId))
}

// --- Series trends (FR-14.3) ---

const trend = computed(() => {
  const seriesId = trip.value?.series_id
  if (!seriesId) return []
  return seriesWeightTrend(tripStore.tripList, (id) => tripStore.getItems(id), seriesId)
})

const maxTrend = computed(() => Math.max(1, ...trend.value.map((p) => p.packedWeight)))

const flagged = computed(() => {
  const seriesId = trip.value?.series_id
  if (!seriesId) return []
  return seriesTopFlagged(tripStore.tripList, (id) => tripStore.getItems(id), seriesId)
})

function kilos(grams: number): string {
  return (grams / 1000).toFixed(1)
}

function yearOf(date: string | null): string {
  return date ? date.slice(0, 4) : '—'
}

// ADR-050: the frame renders this page head, above the outlet.
const frame = useTripFrame({
  title: () => t('packing.analytics'),
  meta: () => trip.value?.name,
})
</script>

<template>
  <IonPage>
    <TripContent :frame="frame" class="ion-padding">
      <!-- ADR-011: a view switcher is page content, not header chrome. -->
      <IonSegment :value="dimension" @ionChange="(e: CustomEvent) => (dimension = e.detail.value)">
        <IonSegmentButton value="person" data-testid="analytics-dim-person"
          ><IonLabel>{{ t('facet.person') }}</IonLabel></IonSegmentButton
        >
        <IonSegmentButton value="category" data-testid="analytics-dim-category"
          ><IonLabel>{{ t('facet.category') }}</IonLabel></IonSegmentButton
        >
        <IonSegmentButton value="container" data-testid="analytics-dim-container"
          ><IonLabel>{{ t('facet.container') }}</IonLabel></IonSegmentButton
        >
      </IonSegment>

      <p class="hint">{{ t('analytics.hint') }}</p>

      <!-- Dimension slices (FR-8.2) -->
      <div class="jp-card slice-card">
        <template v-if="analysis.slices.length > 0">
          <button
            v-for="slice in analysis.slices"
            :key="slice.key"
            class="abar-row"
            :class="{ picked: picked.includes(slice.key) }"
            :aria-pressed="picked.includes(slice.key) ? 'true' : 'false'"
            :data-testid="`analytics-slice-${slice.key || 'none'}`"
            @click="togglePick(slice)"
          >
            <span class="lbl">{{ sliceLabel(slice) }}</span>
            <span class="abar-wrap">
              <span class="abar" :style="{ width: `${(slice.plannedWeight / maxPlanned) * 100}%` }">
                <i
                  :style="{
                    width:
                      slice.plannedWeight > 0
                        ? `${(slice.packedWeight / slice.plannedWeight) * 100}%`
                        : '0%',
                  }"
                />
              </span>
            </span>
            <span class="akg jp-num">
              {{ formatWeight(slice.packedWeight) }}
              <small>/ {{ formatWeight(slice.plannedWeight) }}</small>
            </span>
          </button>
        </template>
        <div v-else class="empty-hint" data-testid="analytics-empty">
          {{ t('analytics.empty') }}
        </div>
      </div>

      <IonButton
        v-if="picked.length > 0"
        expand="block"
        class="open-list"
        data-testid="analytics-open-list"
        @click="openPicked"
      >
        {{ t('analytics.openList', { n: picked.length }) }}
      </IonButton>

      <p v-if="analysis.unweightedCount > 0" class="unweighted" data-testid="analytics-unweighted">
        {{ t('analytics.unweighted', { n: analysis.unweightedCount }) }}
      </p>

      <!-- Trip totals (FR-8.1). A tile with nothing to total stays away
           (UX-11): zero tiles under the empty explainer restated the same
           absence as numbers, and "0.00" posed as an amount. -->
      <div v-if="analysis.slices.length > 0 || analysis.totalValue > 0" class="kpis">
        <div
          v-if="analysis.slices.length > 0"
          class="jp-card kpi"
          data-testid="analytics-kpi-weight"
        >
          <div class="jp-figure kpi-n">
            {{ formatWeight(analysis.packedWeight) }}
            <span class="kpi-of">/ {{ formatWeight(analysis.plannedWeight) }}</span>
          </div>
          <div class="kpi-l">{{ t('analytics.kpiWeight') }}</div>
        </div>
        <div v-if="analysis.totalValue > 0" class="jp-card kpi" data-testid="analytics-kpi-value">
          <div class="jp-figure kpi-n">{{ formatValue(analysis.totalValue) }}</div>
          <div class="kpi-l">{{ t('analytics.kpiValue') }}</div>
        </div>
      </div>

      <!-- Series trend (FR-14.3) -->
      <template v-if="trend.length > 0">
        <SectionHead
          :title="t('analytics.trendTitle', { name: trendName })"
          data-testid="analytics-trend-title"
        />
        <div class="jp-card trend-card" data-testid="analytics-trend">
          <div class="trend">
            <div v-for="point in trend" :key="point.tripId" class="col">
              <b class="jp-num">{{ kilos(point.packedWeight) }}</b>
              <span
                class="bar"
                :style="{ height: `${20 + (point.packedWeight / maxTrend) * 44}px` }"
              />
              <span class="year">{{ yearOf(point.startDate) }}</span>
            </div>
          </div>
          <div class="trend-caption">{{ t('analytics.trendCaption') }}</div>
        </div>
      </template>

      <template v-if="flagged.length > 0">
        <SectionHead :title="t('analytics.flaggedTitle')" />
        <div class="jp-card" data-testid="analytics-flagged">
          <div v-for="f in flagged" :key="`${f.flag}:${f.name}`" class="flagrow">
            <span class="dot" :class="f.flag" />
            <span class="name">{{ f.name }}</span>
            <span class="flag-chip jp-num" :class="f.flag">
              {{
                t(f.flag === 'unused' ? 'analytics.flagUnused' : 'analytics.flagMissing', {
                  n: f.count,
                })
              }}
            </span>
          </div>
        </div>
        <IonNote class="history-note">{{ t('analytics.historyNote') }}</IonNote>
      </template>
    </TripContent>
  </IonPage>
</template>

<style scoped>
.hint {
  margin: 12px 4px 8px;
  font-size: var(--jp-text-xs);
  color: var(--ct-subtext0);
}

.slice-card {
  padding: 6px 14px;
}

.abar-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 9px 0;
  background: none;
  border: none;
  cursor: pointer;
  color: inherit;
  text-align: left;
}

/* A pick is marked on the whole row, not only the label: the bar is what
   was tapped, and the row is what the button will turn into a filter. */
.abar-row.picked {
  margin: 0 -8px;
  padding: 9px 8px;
  width: calc(100% + 16px);
  border-radius: var(--jp-r-sm);
  background: color-mix(in srgb, var(--jp-action) 14%, transparent);
}

.abar-row.picked .lbl {
  color: var(--jp-action);
}

.open-list {
  margin-top: 12px;
}

.abar-row + .abar-row {
  border-top: 1px solid var(--jp-surface-border);
}

.abar-row .lbl {
  width: 88px;
  flex: none;
  font-size: var(--jp-text-sm);
  font-weight: var(--jp-weight-semibold);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.abar-wrap {
  flex: 1;
  min-width: 0;
}

.abar {
  display: block;
  height: 20px;
  border-radius: var(--jp-r-sm);
  background: var(--jp-surface-sunken);
  overflow: hidden;
  min-width: 6px;
}

.abar i {
  display: block;
  height: 100%;
  border-radius: var(--jp-r-sm);
  background: linear-gradient(90deg, var(--jp-done-far), var(--jp-done));
}

.abar-row .akg {
  width: 92px;
  flex: none;
  text-align: right;
  font-size: var(--jp-text-2xs);
  font-weight: var(--jp-weight-bold);
  color: var(--ct-subtext1);
}

.abar-row .akg small {
  font-size: var(--jp-text-2xs);
  font-weight: var(--jp-weight-semibold);
  color: var(--ct-overlay1);
}

.unweighted {
  margin: 8px 4px 0;
  font-size: var(--jp-text-xs);
  color: var(--ct-subtext0);
}

.kpis {
  display: flex;
  gap: 10px;
  margin-top: 12px;
}

.kpi {
  flex: 1;
  padding: 13px;
  text-align: center;
}

.kpi-of {
  font-size: var(--jp-text-xs);
}

.kpi-l {
  font-size: var(--jp-text-2xs);
  color: var(--ct-overlay1);
  margin-top: 3px;
}

.trend-card {
  padding: 8px 14px 14px;
}

.trend {
  display: flex;
  align-items: flex-end;
  gap: 14px;
  min-height: 80px;
  padding: 14px 6px 0;
}

.trend .col {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

.trend .col b {
  font-size: var(--jp-text-2xs);
  color: var(--ct-subtext1);
  font-weight: var(--jp-weight-bold);
}

.trend .bar {
  width: 100%;
  max-width: 40px;
  border-radius: var(--jp-r-sm) var(--jp-r-sm) 0 0;
  background: linear-gradient(var(--ct-heather), var(--ct-lupine));
}

.trend .col .year {
  font-size: var(--jp-text-3xs);
  color: var(--ct-overlay1);
}

.trend-caption {
  text-align: center;
  margin-top: 8px;
  font-size: var(--jp-text-xs);
  color: var(--ct-subtext0);
}

.flagrow {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 14px;
}

.flagrow + .flagrow {
  border-top: 1px solid var(--jp-surface-border);
}

.flagrow .dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  flex: none;
}

.flagrow .dot.unused,
.flag-chip.unused {
  color: var(--ct-larch);
}

.flagrow .dot.unused {
  background: var(--ct-larch);
}

.flagrow .dot.missing,
.flag-chip.missing {
  color: var(--ct-ember);
}

.flagrow .dot.missing {
  background: var(--ct-ember);
}

.flagrow .name {
  flex: 1;
  min-width: 0;
  font-size: var(--jp-text-base);
}

.flag-chip {
  font-size: var(--jp-text-xs);
  font-weight: var(--jp-weight-semibold);
}

.history-note {
  display: block;
  margin: 8px 4px 0;
}

.empty-hint {
  padding: 8px 0;
  color: var(--ct-overlay1);
}
</style>
