<script setup lang="ts">
// U3: a trip the device does not have; laid over the outlet so no FAB or view bar acts on nothing.
import { IonButton } from '@ionic/vue'
import { compassOutline } from 'ionicons/icons'

import EmptyState from '@/components/global/EmptyState.vue'
import { t } from '@/i18n'
import { PATH } from '@/router/paths'
</script>

<template>
  <div class="trip-missing">
    <EmptyState
      :icon="compassOutline"
      :title="t('tripMissing.title')"
      :hint="t('tripMissing.body')"
      testid="trip-missing"
    >
      <IonButton
        :router-link="PATH.trips"
        router-direction="root"
        fill="outline"
        data-testid="trip-missing-to-list"
      >
        {{ t('tripMissing.toList') }}
      </IonButton>
    </EmptyState>
  </div>
</template>

<style scoped>
/* Over the outlet, opaque, so the FAB and the waiting screen under it are gone. */
.trip-missing {
  position: absolute;
  z-index: 25;
  inset: 0;
  background: var(--jp-surface-page);
}
</style>
