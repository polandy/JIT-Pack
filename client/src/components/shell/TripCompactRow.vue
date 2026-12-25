<script setup lang="ts">
/**
 * The compact row (ADR-116): what the app bar says once a trip view's head has
 * scrolled away — the view's name, its one figure, and on the packing list the
 * progress as a line on the bar's edge. The name opens the trip's view tiles
 * in a sheet; an open search field takes the name's place (G-12).
 *
 * The row holds its place whether it shows or not, and its texts are cut
 * rather than wrapped, so nothing it says moves the bar or the page.
 */
import { IonIcon } from '@ionic/vue'
import { chevronDownOutline } from 'ionicons/icons'
import { computed, ref } from 'vue'

import SearchRow from '@/components/global/SearchRow.vue'
import SheetHead from '@/components/global/SheetHead.vue'
import SheetModal from '@/components/global/SheetModal.vue'
import TripViewNav from '@/components/trips/TripViewNav.vue'
import type { TripFrame } from '@/composables/shared/useTripFrame'
import { useTripViewSwitch } from '@/composables/shared/useTripViewSwitch'
import { t } from '@/i18n'
import type { TripViewEntry, TripViewId } from '@/lib/tripViews'

const props = defineProps<{
  frame: TripFrame
  name: string
  tripId: string
  current: TripViewId
}>()

const label = computed(() =>
  [props.name, props.frame.figure, t('packing.switchView')].filter(Boolean).join(', '),
)

const open = ref(false)
const switchTo = useTripViewSwitch(() => props.current)

/** Carried out once the sheet is gone: Ionic hides the outlet from assistive technology while it stands. */
let chosen: TripViewEntry | null = null

function choose(view: TripViewEntry) {
  chosen = view
  open.value = false
}

function onDismiss() {
  open.value = false
  const view = chosen
  chosen = null
  if (view) switchTo(view)
}
</script>

<template>
  <div class="compact-row">
    <SearchRow
      v-if="frame.search"
      class="field"
      :model-value="frame.search.term"
      :testid="frame.search.testid"
      :placeholder="frame.search.placeholder"
      @update:model-value="frame.search.update"
      @close="frame.search.close"
    />
    <button
      v-else
      type="button"
      class="view-name"
      :class="{ shown: frame.compact }"
      aria-haspopup="dialog"
      :aria-label="label"
      data-testid="trip-compact-name"
      @click="open = true"
    >
      <span class="name jp-bar-title">
        <span class="cut">{{ name }}</span>
        <IonIcon :icon="chevronDownOutline" aria-hidden="true" />
      </span>
      <span
        v-if="frame.figure !== null"
        class="figure cut jp-num"
        data-testid="trip-compact-figure"
        >{{ frame.figure }}</span
      >
    </button>
    <span
      v-if="frame.progress !== null"
      class="progress"
      :class="{ shown: frame.compact }"
      :style="{ width: `${frame.progress}%` }"
      aria-hidden="true"
      data-testid="trip-compact-progress"
    />
    <SheetModal :is-open="open" testid="trip-views-sheet" @dismiss="onDismiss">
      <SheetHead
        :title="t('packing.switchView')"
        close-testid="trip-views-sheet-close"
        @close="open = false"
      />
      <TripViewNav sheet :trip-id="tripId" :current="current" @choose="choose" />
    </SheetModal>
  </div>
</template>

<style scoped>
.compact-row {
  display: flex;
  align-items: center;
  height: var(--jp-app-bar-h);
}

.view-name {
  flex: 1;
  min-width: 0;
  min-height: 48px;
  padding: 0 4px;
  border: 0;
  border-radius: var(--jp-r-sm);
  background: none;
  color: var(--ct-text);
  text-align: start;
  cursor: pointer;
  opacity: 0;
  visibility: hidden;
  transform: translateY(8px);
  transition:
    opacity 0.15s ease,
    transform 0.15s ease,
    visibility 0.15s;
}

.view-name.shown {
  opacity: 1;
  visibility: visible;
  transform: none;
}

.view-name:focus-visible {
  outline: 2px solid var(--jp-action);
  outline-offset: -2px;
}

.name {
  display: flex;
  align-items: center;
  gap: 4px;
}

.name ion-icon {
  flex: none;
  color: var(--jp-action);
  font-size: var(--jp-icon-xs);
}

.cut {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* The line stands also while its text is still on its way. */
.figure {
  display: block;
  min-height: 1.2em;
  color: var(--ct-subtext0);
  font-size: var(--jp-text-sm);
  line-height: 1.2;
}

/* The bar's lower edge is the toolbar's, whose container this is placed in. */
.progress {
  position: absolute;
  bottom: 0;
  left: 0;
  height: 3px;
  border-radius: 0 var(--jp-r-pill) var(--jp-r-pill) 0;
  background: var(--jp-done);
  opacity: 0;
  transition: opacity 0.15s ease;
}

.progress.shown {
  opacity: 1;
}

.field {
  flex: 1;
  min-width: 0;
  padding: 0 4px;
}

/* From the rail up the name stands over the content column, as the page's glyphs end with it (G-12). */
@media (min-width: 900px) {
  .view-name,
  .field {
    position: absolute;
    left: calc(
      var(--jp-nav-rail-w) + 12px +
        max(0px, (100% - var(--jp-nav-rail-w) - var(--jp-frame-pane-w) - var(--jp-measure)) / 2)
    );
    width: calc(
      min(100% - var(--jp-nav-rail-w) - var(--jp-frame-pane-w), var(--jp-measure)) - 176px
    );
  }

  /* The magnifier, which gives way to the field but not to the name, takes its room off it too. */
  .view-name {
    width: calc(
      min(100% - var(--jp-nav-rail-w) - var(--jp-frame-pane-w), var(--jp-measure)) - 208px
    );
  }
}

@media (prefers-reduced-motion: reduce) {
  .view-name,
  .progress {
    transition: none;
  }
}
</style>
