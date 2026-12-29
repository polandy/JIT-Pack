<script setup lang="ts">
/**
 * The page's own name, in the page (G-9): a display-face `h1` in the
 * content, rather than an `ion-title` in the app bar at the size an
 * `ion-title` allows, beside as many glyphs as the screen registered.
 *
 * The frame renders it, once, for every screen that registers a title
 * (`App.vue`, from `useHeaderTitle`), on a trip view below the wide frame
 * into the page's own scroll (ADR-116) — which is what spares twenty
 * drill-downs a decision each, and what keeps exactly one element in the
 * document carrying the page's name. The tab roots register a title like
 * everything else; a control beside a screen's name is a bar action, which
 * is where a screen-level action lives.
 */
import { computed, useTemplateRef } from 'vue'

import type { HeadMeta } from '@/composables/shared/useHeaderTitle'

const props = defineProps<{
  title: string
  /** The line under the name — the trip a sub-screen belongs to, a step, what is due. */
  meta?: HeadMeta | null
}>()

const name = useTemplateRef('name')
/** Takes the focus where what held it is gone and the screen itself is the place to go on from. */
defineExpose({ focus: () => name.value?.focus() })

/** The meta's runs when it is more than a sentence; null for a plain one. */
const runs = computed(() => (typeof props.meta === 'string' ? null : (props.meta ?? null)))
</script>

<template>
  <div class="page-head" data-testid="page-head">
    <div class="head-body">
      <h1 ref="name" class="head-title jp-page-title" tabindex="-1" data-testid="header-title">
        {{ title }}
      </h1>
      <p v-if="meta" class="head-meta jp-meta" data-testid="header-meta">
        <template v-if="runs === null">{{ meta }}</template>
        <template v-for="(run, i) in runs ?? []" :key="i">
          <button
            v-if="run.act"
            type="button"
            class="meta-act"
            :class="{ late: run.late }"
            :data-testid="run.testid"
            @click="run.act()"
          >
            {{ run.text }}
          </button>
          <span v-else :class="{ late: run.late }">{{ run.text }}</span>
        </template>
      </p>
      <!-- What else this page's subject has (FR-21.21). -->
      <slot />
    </div>
  </div>
</template>

<style scoped>
.page-head {
  padding: 6px 16px 12px;
}

.head-body {
  overflow: hidden;
}

/* A long trip name wraps rather than widening the column it sits in. */
.head-title {
  margin: 0;
  overflow-wrap: anywhere;
}

/* A place to go on from, not a control. */
.head-title:focus {
  outline: none;
}

.head-meta {
  margin: 4px 0 0;
}

/* A count that leads to its block (FR-7.11): a link in the line, not a control beside it. */
.meta-act {
  display: inline;
  padding: 0;
  border: 0;
  background: none;
  color: var(--jp-action);
  font: inherit;
  font-weight: var(--jp-weight-semibold);
  cursor: pointer;
}

.late {
  color: var(--ct-ember);
}
</style>
