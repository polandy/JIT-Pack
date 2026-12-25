<script setup lang="ts">
/**
 * A trip view's scrolling content (ADR-116): an `IonContent` that takes the
 * page's head in below the wide frame, so the head scrolls away with the list.
 * The head itself stays the frame's one `PageHead`; `App.vue` teleports it
 * into the place kept here. `yielded` is M4's header line giving way in the
 * wide frame, where the head stands outside the page (FR-21.17).
 */
import { IonContent } from '@ionic/vue'
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'

import { useWideLayout } from '@/composables/shared/useDesktopLayout'
import { useTripFrameScroll, type TripFrame } from '@/composables/shared/useTripFrame'

const props = defineProps<{ frame: TripFrame }>()
defineSlots<{ default(props: { yielded: boolean }): unknown }>()

const wide = useWideLayout()
const content = ref<{ $el: HTMLIonContentElement } | null>(null)
const host = ref<HTMLElement | null>(null)
const { headState, tail, collapsed, onScroll, onScrollEnd } = useTripFrameScroll(
  content,
  host,
  props.frame,
  wide,
)

/** A page left behind keeps the head's room, so nothing in it jumps as the head moves on. */
const route = useRoute()
const path = route.path
const kept = computed(() =>
  route.path === path ? undefined : { minHeight: `${props.frame.headHeight}px` },
)
</script>

<template>
  <!-- `data-head` is read by nothing in the app: it is the state a case waits for. -->
  <IonContent
    ref="content"
    :data-head="wide ? undefined : headState"
    :scroll-events="true"
    @ion-scroll="onScroll"
    @ion-scroll-end="onScrollEnd"
  >
    <div v-show="!wide" ref="host" class="trip-head-host" :style="kept" />
    <div v-show="!wide" class="trip-head-gap" />
    <slot :yielded="wide && collapsed" />
    <div v-if="tail > 0 && !wide" aria-hidden="true" :style="{ height: `${tail}px` }" />
  </IonContent>
</template>

<style scoped>
/* Out of the page's own padding and back in under it, so the head stands where the frame's band had it. */
.trip-head-host {
  margin: calc(-1 * var(--padding-top, 0px)) calc(-1 * var(--padding-end, 0px)) 0
    calc(-1 * var(--padding-start, 0px));
  /* The page paints its own plane over the frame's wash, which the head stands on: the same
     gradient again, laid where the window's is, so it runs on under the bar without an edge. */
  --head-x: max(0px, (100vw - var(--jp-measure)) / 2);
  background: var(--jp-wash) calc(-1 * var(--head-x)) calc(-1 * var(--jp-app-bar-h)) / 100vw 100vh
    no-repeat;
}

/* G-9's rail takes its width off the column's left. */
@media (min-width: 900px) {
  .trip-head-host {
    --head-x: calc(
      var(--jp-nav-rail-w) +
        max(0px, (100vw - var(--jp-nav-rail-w) - var(--jp-frame-pane-w) - var(--jp-measure)) / 2)
    );
  }
}

/* A box and not the host's margin, which the first section's own would collapse into. */
.trip-head-gap {
  height: var(--padding-top, 0px);
}

/* Ionic takes a page's pointer events for its transition; the view tiles answer through one (E2E-G9-25). */
.trip-head-host:not(:empty) {
  pointer-events: auto;
}
</style>
