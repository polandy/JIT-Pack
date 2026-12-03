<script setup lang="ts">
/**
 * M19 — First-Launch Mode Selection (Addendum 3.19, FR-19.1)
 *
 * One-time choice between Local Mode (everything on this device, no
 * server) and Server Mode (enter a server URL). The choice is
 * persisted and not silently switchable — leaving Local Mode later
 * goes through the explicit export/import migration path (FR-19.5).
 * Rendered by App.vue before the router, so nothing else exists yet.
 */
import { IonPage, IonContent, IonButton, IonIcon, IonNote } from '@ionic/vue'
import { phonePortraitOutline, serverOutline } from 'ionicons/icons'
import { computed, ref } from 'vue'
import BrandMark from '@/components/global/BrandMark.vue'
import ServerUrlField from '@/components/settings/ServerUrlField.vue'
import { defaultServerBaseUrl } from '@/config'
import { isValidServerUrl } from '@/mode'
import { t } from '@/i18n'

const emit = defineEmits<{
  select: [mode: 'local' | 'server', serverUrl: string | null]
}>()

// Pre-filled rather than merely placeheld — see defaultServerBaseUrl().
const serverUrl = ref(defaultServerBaseUrl())

const serverUrlValid = computed(() => isValidServerUrl(serverUrl.value))
</script>

<template>
  <IonPage>
    <IonContent class="ion-padding">
      <div class="mode-selection" data-testid="mode-selection">
        <BrandMark :size="56" class="welcome-mark" data-splash-target />
        <h1 class="jp-sheet-title">{{ t('firstRun.welcome') }}</h1>
        <p class="intro">{{ t('firstRun.intro') }}</p>

        <section class="mode-card jp-card">
          <h2 class="mode-title">
            <IonIcon :icon="phonePortraitOutline" aria-hidden="true" />
            {{ t('firstRun.localTitle') }}
          </h2>
          <div class="mode-body">
            <p>{{ t('firstRun.localBody') }}</p>
            <IonButton
              expand="block"
              data-testid="mode-local"
              @click="emit('select', 'local', null)"
            >
              {{ t('firstRun.localAction') }}
            </IonButton>
          </div>
        </section>

        <section class="mode-card jp-card">
          <h2 class="mode-title">
            <IonIcon :icon="serverOutline" aria-hidden="true" />
            {{ t('firstRun.serverTitle') }}
          </h2>
          <div class="mode-body">
            <p>{{ t('firstRun.serverBody') }}</p>
            <ServerUrlField
              v-model="serverUrl"
              :label="t('firstRun.serverUrl')"
              placeholder="https://jitpack.example.com"
              data-testid="mode-server-url"
            />
            <IonNote v-if="serverUrl && !serverUrlValid" color="danger">
              {{ t('firstRun.serverUrlInvalid') }}
            </IonNote>
            <IonButton
              expand="block"
              fill="outline"
              data-testid="mode-server-connect"
              :disabled="!serverUrlValid"
              @click="emit('select', 'server', serverUrl)"
            >
              {{ t('firstRun.serverAction') }}
            </IonButton>
          </div>
        </section>
      </div>
    </IonContent>
  </IonPage>
</template>

<style scoped>
.mode-selection {
  max-width: 480px;
  margin: 0 auto;
  padding-top: 32px;
}

.welcome-mark {
  margin-bottom: 12px;
}

.intro {
  color: var(--ion-color-medium);
  margin-bottom: 24px;
}

.mode-card {
  margin-bottom: 16px;
  padding: 18px 18px 16px;
}

.mode-title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 8px;
  font-size: var(--jp-text-lg);
}

.mode-body p {
  margin: 0 0 12px;
}
</style>
