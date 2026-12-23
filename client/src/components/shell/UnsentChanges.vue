<script setup lang="ts">
/**
 * G-2 — one card per change that was not sent: what, where, when and why.
 * The day is judged against the injected `now`, never the clock.
 */
import { intlLocale } from '@/i18n'
import type { UnsentEntry } from '@/composables/useUnsentChanges'

const props = defineProps<{ entries: UnsentEntry[]; now: number }>()

function when(at: number): string {
  const date = new Date(at)
  const time = date.toLocaleTimeString(intlLocale(), { timeStyle: 'short' })
  const today = new Date(props.now)
  if (date.toDateString() === today.toDateString()) return time
  today.setDate(today.getDate() - 1)
  const day =
    date.toDateString() === today.toDateString()
      ? new Intl.RelativeTimeFormat(intlLocale(), { numeric: 'auto' }).format(-1, 'day')
      : date.toLocaleDateString(intlLocale(), {
          weekday: 'short',
          day: '2-digit',
          month: '2-digit',
        })
  return `${day}, ${time}`
}
</script>

<template>
  <ul class="unsent" data-testid="unsent-list">
    <li v-for="entry in entries" :key="entry.key" class="card" data-testid="unsent-entry">
      <strong data-testid="unsent-what">{{ entry.what }}</strong>
      <span class="meta">
        <span data-testid="unsent-where">{{ entry.where }}</span> ·
        <span class="jp-num" data-testid="unsent-when">{{ when(entry.madeAt) }}</span>
      </span>
      <span class="reason" data-testid="unsent-reason">{{ entry.reason }}</span>
    </li>
  </ul>
</template>

<style scoped>
.unsent {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.card {
  display: grid;
  gap: 2px;
  min-width: 0;
  padding: 10px 14px;
  border-radius: var(--jp-r-md);
  background: var(--jp-surface-sunken);
  overflow-wrap: anywhere;
}

.meta {
  color: var(--ct-subtext0);
  font-size: var(--jp-text-sm);
}

.reason {
  color: var(--ion-color-warning);
  font-size: var(--jp-text-sm);
}
</style>
