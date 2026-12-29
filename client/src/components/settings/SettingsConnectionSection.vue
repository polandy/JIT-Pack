<script setup lang="ts">
/**
 * M17's Connection section (FR-19.9): the two ways off a device that cannot
 * talk to its instance — end the session, or forget the connection
 * altogether and be asked again. The page mounts it in Server Mode only
 * (G-8): Local Mode has no connection, and resetting the one thing M19
 * decided is not a Local Mode question.
 */
import { ref } from 'vue'
import { IonButton, IonList, IonItem, IonLabel } from '@ionic/vue'
import { endSession } from '@/auth/refresh'
import { loadTokens } from '@/auth/tokens'
import { serverBaseUrl } from '@/config'
import { releasePush } from '@/notifications/push'
import { confirmAction } from '@/composables/shared/confirm'
import { confirmForgetConnection } from '@/composables/forgetConnection'
import { useOrchestrator } from '@/composables/shared/useOrchestrator'
import { t } from '@/i18n'
import SectionHead from '@/components/global/SectionHead.vue'

/** Which instance this device is pointed at — the stored URL wins (`config.ts`). */
const serverUrl = serverBaseUrl()

/**
 * Only an OIDC session can be logged out of. Single-User Mode has no session
 * to end, so the action would be a button that does nothing (G-8).
 */
const canLogOut = !!loadTokens()

const { syncStatus, notifications } = useOrchestrator()

/** Stopping push may take seconds (NFR-4.6); neither way off is offered again meanwhile. */
const leaving = ref(false)

/** FR-19.9: end the session; the app shell takes the device back to M16. */
async function logOut() {
  const pending = syncStatus.pendingCount.value
  const ok = await confirmAction({
    header: t('settings.logoutConfirmTitle'),
    message:
      pending > 0
        ? t('settings.logoutConfirmPending', { n: pending })
        : t('settings.logoutConfirmBody'),
    confirmLabel: t('settings.logout'),
    testid: 'settings-logout-confirm',
  })
  if (!ok) return
  leaving.value = true
  await releasePush(notifications.pushApi)
  endSession()
  leaving.value = false
}

/** FR-19.9: forget the connection and be asked again (M19). */
async function forgetConnection() {
  leaving.value = true
  await confirmForgetConnection('settings-reset-connection-confirm', notifications.pushApi)
  leaving.value = false
}
</script>

<template>
  <SectionHead :title="t('settings.connection')" data-testid="settings-section-connection" />
  <IonList class="jp-form">
    <IonItem lines="none">
      <IonLabel>
        <h3>{{ t('settings.connectionServer') }}</h3>
        <p class="diagnostic" data-testid="settings-server-url">{{ serverUrl }}</p>
      </IonLabel>
    </IonItem>
    <IonItem v-if="canLogOut" lines="none">
      <IonLabel>
        <h3>{{ t('settings.logout') }}</h3>
        <p>{{ t('settings.logoutHint') }}</p>
      </IonLabel>
      <IonButton
        slot="end"
        size="small"
        :disabled="leaving"
        data-testid="settings-logout"
        @click="logOut"
      >
        {{ t('settings.logout') }}
      </IonButton>
    </IonItem>
    <IonItem lines="none">
      <IonLabel>
        <h3>{{ t('settings.resetConnection') }}</h3>
        <p>{{ t('settings.resetConnectionHint') }}</p>
      </IonLabel>
      <IonButton
        slot="end"
        size="small"
        color="warning"
        :disabled="leaving"
        data-testid="settings-reset-connection"
        @click="forgetConnection"
      >
        {{ t('settings.resetConnection') }}
      </IonButton>
    </IonItem>
  </IonList>
</template>

<style scoped>
.diagnostic {
  /* A URL is read out or copied from this line, never wrapped by hand. */
  overflow-wrap: anywhere;
}
</style>
