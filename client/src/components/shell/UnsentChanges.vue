<script setup lang="ts">
/**
 * G-2 — one card per change that was not sent: what, where, when and why.
 * The day is judged against the injected `now`, never the clock.
 */
import { IonButton, IonIcon } from '@ionic/vue'
import { refreshOutline } from 'ionicons/icons'
import { computed } from 'vue'

import { intlLocale, t } from '@/i18n'
import { sendableInBulk, unsentWhen, type UnsentEntry } from '@/composables/useUnsentChanges'

const props = defineProps<{ entries: UnsentEntry[]; now: number }>()
const emit = defineEmits<{
  /** Send this change again. */
  resend: [key: string]
  /** Drop this change for good. */
  discard: [key: string]
  /** Send again every change that can be. */
  resendAll: []
}>()

const sendable = computed(() => props.entries.filter(sendableInBulk))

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
</script>

<template>
  <!-- With one sendable change it would only repeat that card's own button. -->
  <IonButton
    v-if="sendable.length >= 2"
    fill="outline"
    expand="block"
    class="resend-all"
    data-testid="unsent-resend-all"
    :disabled="sendable.every((entry) => entry.sending)"
    @click="emit('resendAll')"
  >
    <IonIcon slot="start" :icon="refreshOutline" />
    {{ t('sync.detail.unsent.resendAll') }}
  </IonButton>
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
        <span class="jp-num" data-testid="unsent-when">{{ unsentWhen(entry.madeAt, now) }}</span>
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
        >{{
          t('sync.detail.unsent.refusedAgain', { when: unsentWhen(entry.refusedAgainAt, now) })
        }}</span
      >
      <span class="acts">
        <!-- By text, not by id: the button inside the shadow root cannot refer out of it. -->
        <IonButton
          fill="outline"
          class="act"
          data-testid="unsent-resend"
          :disabled="entry.sending || entry.outlook.kind !== 'ok'"
          :aria-busy="entry.sending"
          :aria-description="blocked(entry) ?? ''"
          @click="emit('resend', entry.key)"
        >
          <!-- The dots stand in the padding, so busy and idle are one size. -->
          <span class="label">
            <span class="dots" :class="{ on: entry.sending }" aria-hidden="true">•••</span>
            {{ t('sync.detail.unsent.resend') }}
          </span>
        </IonButton>
        <IonButton
          fill="clear"
          class="discard"
          data-testid="unsent-discard"
          :disabled="entry.sending"
          @click="emit('discard', entry.key)"
        >
          {{ t('sync.detail.unsent.discard') }}
        </IonButton>
      </span>
    </li>
  </ul>
</template>

<style scoped>
.resend-all {
  min-height: var(--jp-hit);
  margin: 0 0 8px;
}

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
  min-height: var(--jp-hit);
  margin: 0;
  --padding-start: 32px;
  --padding-end: 32px;
}

.discard {
  min-height: var(--jp-hit);
  margin: 0;
}

.act.button-disabled,
.discard.button-disabled {
  opacity: 0.4;
}

.label {
  position: relative;
}

.dots {
  position: absolute;
  inset-inline-end: 100%;
  white-space: nowrap;
  margin-inline-end: 6px;
  visibility: hidden;
}

.dots.on {
  visibility: visible;
}
</style>
