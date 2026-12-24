<script setup lang="ts">
/**
 * One phase of M25 (FR-7.7): its head, its tag groups (FR-7.8) and **one**
 * *erledigt* fold at its end (FR-7.14) — a fold under every tag group would
 * put a *1 erledigt* between two headings, where it reads as a heading of its
 * own.
 *
 * A component because the page draws a phase in two places: in reading
 * order, and — for *before*, once the packing is finished — inside the fold
 * at the end of the screen (FR-7.14's history, which comes after the trip's
 * live work rather than above it).
 *
 * The acts are reported, never written: the page owns the snackbar and the
 * drag.
 */
import { IonList } from '@ionic/vue'
import { computed } from 'vue'

import ListGroup from '@/components/global/ListGroup.vue'
import ListSection from '@/components/global/ListSection.vue'
import TripTaskList from '@/views/trips/tasks/TripTaskList.vue'
import type { RowSelection } from '@/composables/shared/useRowSelection'
import type { PhaseShelf } from '@/domain/taskBoard'
import { TASK_ORIGIN_PREP, type TaskGroup, type TripTask } from '@/domain/tripTasks'
import { t } from '@/i18n'
import { TASK_PHASE_BEFORE, type TaskPhase } from '@/types/domain'

const props = withDefaults(
  defineProps<{
    tripId: string
    phase: TaskPhase
    /** The phase's tasks as the board split them (`taskBoard`). */
    shelf: PhaseShelf
    /** Its open tasks under their headings (`taskGroups`). */
    groups: readonly TaskGroup[]
    /** The key a drop on `group` carries — the page reads it back. */
    dropKey: (group: TaskGroup) => string
    /** FR-7.12: a closed phase — no drop, no grip, no tick, no seat. */
    readonly?: boolean
    /**
     * The head is the page's, where the phase is drawn inside its folded
     * line at the screen's end (`RestLine`) — whose words already count the
     * finished tasks, so they are shown without a second fold.
     */
    headless?: boolean
    testid?: string
    assignable?: boolean
    nameOf?: (userId: string | null) => string | null
    lift?: (ev: PointerEvent, task: TripTask, row: HTMLElement) => void
    selection?: RowSelection
    today: string
    /** A task's tag name, for the fold's rows (they stand outside their group). */
    tagOf?: (task: TripTask) => string | null
  }>(),
  {
    readonly: false,
    headless: false,
    testid: undefined,
    assignable: false,
    nameOf: undefined,
    lift: undefined,
    selection: undefined,
    tagOf: undefined,
  },
)

const emit = defineEmits<{
  toggle: [task: TripTask]
  assign: [task: TripTask]
  open: [task: TripTask]
}>()

/**
 * What the head counts: what stands under it. A task in the *Fällig* block
 * is read up there, and a head that counted it too would disagree with the
 * list it heads.
 */
const count = computed(() => {
  const open = props.shelf.open.length
  return open > 0 ? t('tripTasks.open', { n: open }) : null
})

/** A group's heading: its tag's name, or what the untagged group is called. */
function groupName(group: TaskGroup): string {
  if (group.tag) return group.tag.name
  return t(group.origin === TASK_ORIGIN_PREP ? 'tasks.fromPacking' : 'tasks.noTag')
}
</script>

<template>
  <ListSection
    :title="t(phase === TASK_PHASE_BEFORE ? 'tasks.before' : 'tasks.during')"
    :count="count"
    :headless="headless"
    grouped
    :testid="testid ?? (phase === TASK_PHASE_BEFORE ? 'm25-before' : 'm25-during')"
  >
    <IonList v-if="groups.length > 0" class="list-groups">
      <ListGroup
        v-for="group in groups"
        :key="group.key"
        card
        :title="groupName(group)"
        :drop-target="dropKey(group)"
        :drop-label="
          headless
            ? groupName(group)
            : `${t(phase === TASK_PHASE_BEFORE ? 'tasks.before' : 'tasks.during')} · ${groupName(group)}`
        "
        :droppable="!readonly"
        :data-testid="`m25-group-${group.key}`"
      >
        <TripTaskList
          :trip-id="tripId"
          :tasks="group.tasks"
          :assignable="assignable"
          :name-of="nameOf"
          :lift="readonly ? undefined : lift"
          :selection="readonly ? undefined : selection"
          :readonly="readonly"
          :today="today"
          variant="list"
          @toggle="emit('toggle', $event)"
          @assign="emit('assign', $event)"
          @open="emit('open', $event)"
        />
      </ListGroup>
    </IonList>
    <!-- FR-7.14: one fold per phase, at its end. -->
    <TripTaskList
      v-if="shelf.resolved.length > 0"
      :trip-id="tripId"
      :tasks="shelf.resolved"
      :name-of="nameOf"
      :readonly="readonly"
      :tag-of="tagOf"
      :unfolded="headless"
      variant="list"
      data-testid="m25-done"
      @toggle="emit('toggle', $event)"
      @open="emit('open', $event)"
    />
  </ListSection>
</template>
