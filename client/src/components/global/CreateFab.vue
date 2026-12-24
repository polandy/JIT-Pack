<script setup lang="ts">
/**
 * A screen's ＋. From 1200 px the head carries the action (`createAction`,
 * ADR-114) and only the container stays, as the anchor of the screen's toasts.
 */
import { IonFab, IonFabButton, IonIcon } from '@ionic/vue'
import { addOutline } from 'ionicons/icons'

import { useWideLayout } from '@/composables/shared/useDesktopLayout'
import { t } from '@/i18n'

defineProps<{
  testid: string
  /** The accessible name; plain "Add" where the screen says no more. */
  label?: string
  anchor?: string
  /** Takes the button away while what it opens is open. */
  away?: boolean
}>()
const emit = defineEmits<{ create: [] }>()

const wide = useWideLayout()
</script>

<template>
  <IonFab :id="anchor" vertical="bottom" horizontal="end" slot="fixed">
    <!-- Keyed on the name: Ionic copies aria-label onto its inner button once, at load, so a button that
         outlives a change of name would go on saying the first one (FR-21.24). -->
    <IonFabButton
      v-if="!away && !wide"
      :key="label"
      :data-testid="testid"
      :aria-label="label ?? t('common.add')"
      @click="emit('create')"
    >
      <IonIcon :icon="addOutline" aria-hidden="true" />
    </IonFabButton>
  </IonFab>
</template>
