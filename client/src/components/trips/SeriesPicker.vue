<script lang="ts">
/** The select's value for "a new series, named inline" (FR-13.1); '' is none. */
export const NEW_SERIES = 'new'
</script>

<script setup lang="ts">
/**
 * A trip's series, picked or named (FR-13.1): none, one of the instance's
 * series, or a new one typed inline.
 *
 * M3 sets it at creation and M22 afterwards (FR-2.7); two copies would be two
 * readings of what "new" means. The component owns no draft: when a choice or
 * a name takes effect — on the wizard's last step, at once on M22 — stays with
 * the caller, which is why every act is an event.
 */
import { IonInput, IonItem, IonList, IonNote, IonSelect, IonSelectOption } from '@ionic/vue'
import { computed, shallowRef, watch } from 'vue'

import { t } from '@/i18n'
import { useMasterStore } from '@/stores/masterStore'

const props = defineProps<{
  /** A series id, '' for none, or {@link NEW_SERIES}. */
  choice: string
  newName: string
  /** The series the typed name already belongs to — names are unique instance-wide. */
  taken: { name: string } | null
  /** The select's test id; the name field and its note append `-name` and `-name-taken`. */
  testid: string
  /** The list's separator style, so the picker can sit flush under a card (M22). */
  lines?: 'full' | 'inset' | 'none'
}>()

const emit = defineEmits<{
  pick: [choice: string]
  name: [value: string]
  enter: []
  blur: []
}>()

const masterStore = useMasterStore()

type Series = (typeof masterStore.seriesList)[number]

/**
 * The rows of the open list: `placed` stood there when it was opened,
 * `arrived` came since; null while it is closed.
 *
 * Ionic mirrors the options into the open popover by position: one that comes
 * or goes above another gives the row under the finger a different value. A
 * pull can land at any time, so no row leaves its place until the list closes.
 */
const openRows = shallowRef<{ placed: Series[]; arrived: Series[] } | null>(null)

function onOpen(): void {
  openRows.value ??= { placed: masterStore.seriesList, arrived: [] }
}

watch(
  () => masterStore.seriesList,
  (list) => {
    if (!openRows.value) return
    const { placed, arrived } = openRows.value
    const shown = new Set([...placed, ...arrived].map((s) => s.id))
    openRows.value = { placed, arrived: [...arrived, ...list.filter((s) => !shown.has(s.id))] }
  },
)

/**
 * A row as it is offered. A series can go while its row stands — the server
 * refused it, say — and a trip must not be filed under one that is gone.
 *
 * Ionic hears of options being added or removed, not of one that changes, so
 * the key carries what the row shows and a change replaces the element.
 */
function rowOf(series: Series) {
  const live = masterStore.getSeries(series.id)
  const name = live?.name ?? series.name
  return { id: series.id, name, gone: !live, key: JSON.stringify([series.id, name, !live]) }
}

const placed = computed(() => (openRows.value?.placed ?? masterStore.seriesList).map(rowOf))
const arrived = computed(() => (openRows.value?.arrived ?? []).map(rowOf))

/**
 * A tap can land before the popover has drawn the row as disabled, so the pick
 * is checked too, and the select goes back to the choice that still holds.
 */
function onPick(event: CustomEvent): void {
  const choice: string = event.detail.value
  if (choice && choice !== NEW_SERIES && !masterStore.getSeries(choice)) {
    ;(event.target as HTMLIonSelectElement).value = props.choice
    return
  }
  emit('pick', choice)
}
</script>

<template>
  <IonList :lines="props.lines">
    <IonItem>
      <IonSelect
        :label="t('wizard.series')"
        interface="popover"
        :value="props.choice"
        :data-testid="props.testid"
        @click="onOpen"
        @ionDismiss="openRows = null"
        @ionChange="onPick"
      >
        <IonSelectOption value="">{{ t('wizard.seriesNone') }}</IonSelectOption>
        <IonSelectOption v-for="s in placed" :key="s.key" :value="s.id" :disabled="s.gone">
          {{ s.name }}
        </IonSelectOption>
        <IonSelectOption :value="NEW_SERIES">{{ t('wizard.seriesNew') }}</IonSelectOption>
        <IonSelectOption v-for="s in arrived" :key="s.key" :value="s.id" :disabled="s.gone">
          {{ s.name }}
        </IonSelectOption>
      </IonSelect>
    </IonItem>
    <IonItem v-if="props.choice === NEW_SERIES">
      <IonInput
        :label="t('wizard.seriesName')"
        label-placement="stacked"
        :placeholder="t('wizard.seriesNamePlaceholder')"
        :value="props.newName"
        :data-testid="`${props.testid}-name`"
        @keydown.enter="emit('enter')"
        @ionBlur="emit('blur')"
        @ionInput="(e: CustomEvent) => emit('name', e.detail.value ?? '')"
      />
    </IonItem>
    <IonItem v-if="props.taken" lines="none">
      <IonNote class="name-taken" :data-testid="`${props.testid}-name-taken`">
        {{ t('wizard.seriesNameTaken', { name: props.taken.name }) }}
      </IonNote>
    </IonItem>
  </IonList>
</template>

<style scoped>
/* A note about something that exists, not an error state (G-14). */
.name-taken {
  color: var(--ct-straw);
}
</style>
