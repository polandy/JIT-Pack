<script setup lang="ts">
// U5: the errors this device caught, one press from a bug report; nothing is sent anywhere.
import { IonButton, IonItem, IonLabel } from '@ionic/vue'
import { ref } from 'vue'

import { presentToast } from '@/composables/shared/toast'
import { t } from '@/i18n'
import { copyText } from '@/lib/clipboard'
import { formatDiagnostics, readDiagnostics } from '@/lib/diagnostics'

const props = defineProps<{
  /** The mode the report names — the page already knows it. */
  mode: string
}>()

const count = ref(readDiagnostics(localStorage).length)

async function copyDiagnostics() {
  const entries = readDiagnostics(localStorage)
  count.value = entries.length
  const report = formatDiagnostics(entries, {
    version: __APP_VERSION__,
    commit: __APP_COMMIT__,
    mode: props.mode,
    userAgent: navigator.userAgent,
  })
  const copied = await copyText(report)
  await presentToast({
    message: copied ? t('settings.diagnosticsCopied') : t('settings.diagnosticsCopyFailed'),
    htmlAttributes: { 'data-testid': 'settings-diagnostics-toast' },
  })
}
</script>

<template>
  <IonItem lines="none">
    <IonLabel>
      <h3>{{ t('settings.diagnosticsTitle') }}</h3>
      <p data-testid="settings-diagnostics-count">
        {{ count ? t('settings.diagnosticsHint', { n: count }) : t('settings.diagnosticsNone') }}
      </p>
    </IonLabel>
    <IonButton
      slot="end"
      size="small"
      data-testid="settings-diagnostics-copy"
      @click="copyDiagnostics"
    >
      {{ t('settings.diagnostics') }}
    </IonButton>
  </IonItem>
</template>
