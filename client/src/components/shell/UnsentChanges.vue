<script setup lang="ts">
/**
 * G-2 — one card per change that was not sent: what, where, when and why.
 * The day is judged against the injected `now`, never the clock.
 */
import { intlLocale, t } from '@/i18n'
import type { UnsentEntry } from '@/composables/useUnsentChanges'

const props = defineProps<{ entries: UnsentEntry[]; now: number }>()
const emit = defineEmits<{
  /** Send this change again. */
  resend: [key: string]
}>()

/** Why "send again" cannot work, or null where it can. */
function blocked({ outlook }: UnsentEntry): string | null {
  switch (outlook.kind) {
    case 'ok':
      return null
    case 'notBefore':
      return t('sync.detail.unsent.blocked.notBefore', {
        when: new Date(outlook.at).toLocaleString(intlLocale(), {
          dateStyle: 'medium',
          timeStyle: 'short',
        }),
      })
    case 'never':
      return t('sync.detail.unsent.blocked.never')
    case 'otherAccount':
      return t('sync.detail.unsent.blocked.otherAccount')
  }
}

function clock(at: number): string {
  return new Date(at).toLocaleTimeString(intlLocale(), { timeStyle: 'short' })
}

function when(at: number): string {
  const date = new Date(at)
  const time = clock(at)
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
    <li
      v-for="entry in entries"
      :key="entry.key"
      class="card"
      :class="{ failed: entry.refusedAgainAt !== null }"
      data-testid="unsent-entry"
    >
      <strong data-testid="unsent-what">{{ entry.what }}</strong>
      <span class="meta">
        <span data-testid="unsent-where">{{ entry.where }}</span> ·
        <span class="jp-num" data-testid="unsent-when">{{ when(entry.madeAt) }}</span>
      </span>
      <span class="reason" data-testid="unsent-reason">{{ entry.reason }}</span>
      <span v-if="blocked(entry)" class="blocked" data-testid="unsent-blocked">{{
        blocked(entry)
      }}</span>
      <span
        v-if="entry.refusedAgainAt !== null"
        class="refused"
        role="alert"
        data-testid="unsent-refused-again"
        >{{ t('sync.detail.unsent.refusedAgain', { when: clock(entry.refusedAgainAt) }) }}</span
      >
      <span class="acts">
        <button
          type="button"
          class="act"
          data-testid="unsent-resend"
          :disabled="entry.sending || entry.outlook.kind !== 'ok'"
          :aria-busy="entry.sending"
          @click="emit('resend', entry.key)"
        >
          <!-- Always in the box, so busy and idle are one size. -->
          <span class="dots" :class="{ on: entry.sending }" aria-hidden="true">•••</span>
          {{ t('sync.detail.unsent.resend') }}
        </button>
      </span>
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

.card.failed {
  box-shadow: 0 0 0 1px var(--ion-color-danger);
}

.blocked {
  color: var(--ct-subtext0);
  font-size: var(--jp-text-sm);
}

.refused {
  color: var(--ion-color-danger);
  font-size: var(--jp-text-sm);
}

.acts {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 6px;
}

.act {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  padding: 6px 12px;
  border: 1px solid var(--jp-action);
  border-radius: var(--jp-r-md);
  background: transparent;
  color: var(--jp-action);
  font-size: var(--jp-text-sm);
  cursor: pointer;
}

.act:disabled {
  cursor: default;
  opacity: 0.6;
}

.dots {
  visibility: hidden;
}

.dots.on {
  visibility: visible;
}
</style>
