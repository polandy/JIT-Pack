<script setup lang="ts">
/** What stands in G-25's sheet and pane: the versions, and the way out. */
import { computed, useTemplateRef } from 'vue'

import SectionHead from '@/components/global/SectionHead.vue'
import SheetHead from '@/components/global/SheetHead.vue'
import { headingOf, pointsOf, shortVersion } from '@/composables/whatsNew'
import type { WhatsNewSection } from '@/domain/whatsNew'
import { t } from '@/i18n'

const props = defineProps<{
  /** Newest first. */
  sections: WhatsNewSection[]
  /** The version last seen, where several were skipped; null heads the list with its newest version. */
  since: string | null
  /** The whole list, every version in full; otherwise the versions below the newest leave out the place. */
  full: boolean
  /** Whether there is more than this to show. */
  more: boolean
}>()

const emit = defineEmits<{ close: []; all: [] }>()

const title = useTemplateRef('title')
defineExpose({ focus: () => title.value?.focus() })

const versionLine = (version: string) => t('whatsNew.version', { version: shortVersion(version) })
const eyebrow = computed(() => {
  if (props.full) return null
  if (props.since) return t('whatsNew.since', { version: shortVersion(props.since) })
  return props.sections[0] ? versionLine(props.sections[0].version) : null
})
</script>

<template>
  <div class="whats-new-sheet">
    <SheetHead :title="t('whatsNew.title')" close-testid="whats-new-close" @close="emit('close')">
      <template #title>
        <p v-if="eyebrow" class="jp-eyebrow eyebrow">{{ eyebrow }}</p>
        <h1 ref="title" class="jp-sheet-title" tabindex="-1" data-testid="whats-new-title">
          {{ t('whatsNew.title') }}
        </h1>
      </template>
    </SheetHead>

    <section
      v-for="(section, index) in sections"
      :key="section.version"
      class="release"
      data-testid="whats-new-version"
    >
      <SectionHead class="version" :title="versionLine(section.version)" />
      <ul>
        <li v-for="point in pointsOf(section)" :key="point.title" data-testid="whats-new-point">
          <h3>{{ headingOf(point) }}</h3>
          <p>{{ point.body }}</p>
          <p v-if="full || index === 0" class="place">{{ point.place }}</p>
        </li>
      </ul>
    </section>

    <button v-if="more" type="button" class="all" data-testid="whats-new-all" @click="emit('all')">
      {{ t('whatsNew.all') }}
    </button>

    <footer class="foot">
      <p v-if="!full">{{ t('whatsNew.again') }}</p>
      <button type="button" class="done" data-testid="whats-new-done" @click="emit('close')">
        {{ t('common.done') }}
      </button>
    </footer>
  </div>
</template>

<style scoped>
.whats-new-sheet {
  display: flex;
  min-height: 100%;
  flex-direction: column;
}

.eyebrow {
  margin: 0 0 4px;
  color: var(--jp-brand);
}

h1 {
  margin: 0;
}

h1:focus {
  outline: none;
}

.release + .release {
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px solid var(--jp-surface-border);
}

.release .version {
  margin-top: 0;
}

ul {
  display: grid;
  gap: 16px;
  margin: 0;
  padding: 0;
  list-style: none;
}

li {
  overflow-wrap: anywhere;
}

li h3 {
  margin: 0;
  font-size: var(--jp-text-md);
  font-weight: var(--jp-weight-semibold);
}

li p {
  margin: 3px 0 0;
  color: var(--ct-subtext0);
  font-size: var(--jp-text-base);
}

li .place {
  color: var(--ct-text);
  font-size: var(--jp-text-sm);
}

.all {
  align-self: flex-start;
  min-height: 44px;
  margin-top: 12px;
  padding: 0;
  border: none;
  background: none;
  color: var(--jp-action);
  font: inherit;
  font-size: var(--jp-text-base);
  font-weight: var(--jp-weight-semibold);
  text-align: start;
  cursor: pointer;
}

/* The way out stays in reach however long the list is. */
.foot {
  position: sticky;
  bottom: 0;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  margin-top: auto;
  padding: 12px 0;
  border-top: 1px solid var(--jp-surface-border);
  background: var(--ct-mantle);
}

.foot p {
  flex: 1;
  min-width: 0;
  margin: 0;
  color: var(--ct-subtext0);
  font-size: var(--jp-text-sm);
}

.done {
  flex: none;
  min-height: 44px;
  padding: 10px 22px;
  border: none;
  border-radius: var(--jp-r-pill);
  background: var(--jp-action);
  color: var(--ct-base);
  font: inherit;
  font-size: var(--jp-text-md);
  font-weight: var(--jp-weight-semibold);
  cursor: pointer;
}
</style>
