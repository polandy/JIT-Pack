<script setup lang="ts">
/** M5's pack controls: a labelled switch for one of a thing (D10c), the stepper for more, and the state pill. */
import { IonToggle } from '@ionic/vue'
import { computed } from 'vue'

import QuantityStepper from '@/components/global/QuantityStepper.vue'
import { useOrchestrator } from '@/composables/shared/useOrchestrator'
import { t } from '@/i18n'
import { stateLabel as stateLabelFor } from '@/lib/stateLabels'
import { STATE_OPEN, STATE_PACKED, type TripItem } from '@/types/domain'

const props = defineProps<{
  item: TripItem
  /** Held by somebody else (G-3): shown, not operable. */
  locked: boolean
  /** Packed with its preparation still open (FR-7.3): the pill turns amber. */
  prepOpen: boolean
}>()

const orchestrator = useOrchestrator()

function act(write: (row: TripItem) => void) {
  if (!props.locked) write(props.item)
}

const stateLabel = computed(() => stateLabelFor(props.item.state, { prepOpen: props.prepOpen }))

/** The state pill, unless the toggle already says it: a single item, plainly open or packed (D10c). */
const pillSays = computed(() => {
  if (props.item.quantity !== 1 || props.prepOpen) return true
  return props.item.state !== STATE_OPEN && props.item.state !== STATE_PACKED
})
</script>

<template>
  <div class="pack" data-testid="m5-pack">
    <IonToggle
      v-if="item.quantity === 1"
      class="pack-toggle"
      data-testid="m5-pack-toggle"
      justify="space-between"
      :checked="item.packed_count >= 1"
      :disabled="locked"
      @ion-change="act(orchestrator.packing.packToggle)"
      >{{ t('packing.packedToggle') }}</IonToggle
    >
    <QuantityStepper
      v-else
      :quantity="item.quantity"
      :packed="item.packed_count"
      :disabled="locked"
      :large="true"
      @increment="act(orchestrator.packing.packIncrement)"
      @decrement="act(orchestrator.packing.packDecrement)"
      @complete="act(orchestrator.packing.packComplete)"
      @zero="act(orchestrator.packing.packZero)"
      @toggle="act(orchestrator.packing.packToggle)"
    />
    <span
      v-if="pillSays"
      class="state"
      :class="[item.state, { amber: prepOpen }]"
      data-testid="m5-pack-state"
    >
      {{ stateLabel }}
    </span>
  </div>
</template>

<style scoped>
.pack {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 12px;
  border-radius: var(--jp-r);
  background: var(--ct-surface0);
}

.pack-toggle {
  flex: 1;
  min-width: 0;
}

.state {
  margin-left: auto;
  padding: 5px 10px;
  border-radius: var(--jp-r-pill);
  font-size: var(--jp-text-2xs);
  font-weight: var(--jp-weight-bold);
  background: color-mix(in srgb, var(--ct-pine) 16%, transparent);
  color: var(--ct-pine);
}

.state.open,
.state.partial {
  background: color-mix(in srgb, var(--ct-straw) 16%, transparent);
  color: var(--ct-straw);
}

.state.amber {
  background: color-mix(in srgb, var(--ct-larch) 18%, transparent);
  color: var(--ct-larch);
}
</style>
