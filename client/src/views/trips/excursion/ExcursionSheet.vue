<script setup lang="ts">
/**
 * M27's sheet for one excursion (FR-31.1–31.3): its name, its optional days,
 * who goes — and, when it is new, the Gruppe it starts from.
 *
 * The group choice is FR-27.13's search (by the group's name and by the things
 * inside it), and the sheet says before the tap what the tap will do to the
 * packing list: while the suitcase is open, what is not in it is added; once
 * the packing is closed, it is only marked (FR-31.7).
 */
import { IonButton, IonInput } from '@ionic/vue'
import { computed, ref, watch } from 'vue'

import DateRangeField from '@/components/global/DateRangeField.vue'
import SheetHead from '@/components/global/SheetHead.vue'
import SheetModal from '@/components/global/SheetModal.vue'
import WhoChips from '@/components/global/WhoChips.vue'
import { spanOf } from '@/domain/excursionSchedule'
import { applyMemberEdits, editedFields, memberEdits } from '@/domain/shared/openedEdits'
import { resolveTemplate, searchGroups, type GroupSearchCandidate } from '@/domain/templates'
import { t } from '@/i18n'
import { useMasterStore } from '@/stores/masterStore'
import { TEMPLATE_KIND_GROUP } from '@/types/domain'
import type { Excursion, Traveler } from '@/types/domain'

/** What the sheet hands back: the fields, and for a new one its start. */
export interface ExcursionSheetResult {
  name: string
  startsOn: string | null
  endsOn: string | null
  /** Null: everybody (FR-31.3). */
  travelerIds: string[] | null
  templateId: string | null
}

/** What an edit hands back: only the fields its user changed since the sheet opened (NFR-4.2a). */
export type ExcursionSheetEdit = Partial<
  Pick<ExcursionSheetResult, 'name' | 'startsOn' | 'endsOn' | 'travelerIds'>
>

/** How many groups the picker lists before a search narrows them. */
const GROUP_LIST_LIMIT = 8

const props = withDefaults(
  defineProps<{
    isOpen: boolean
    travelers: Traveler[]
    /** Absent: a new excursion. Present: its fields, to edit. */
    excursion?: Excursion | null
    /** Who goes today, for an edit; null for everybody. */
    travelerIds?: string[] | null
    /** Whether the suitcase still takes things (FR-31.7). */
    suitcaseOpen: boolean
    /** The trip's days, which bound the excursion's (FR-31.1); null is unbounded. */
    tripStart?: string | null
    tripEnd?: string | null
    /** FR-29.13: for a new one made from an idea — its name and day, to start from. */
    seed?: { name: string; day: string | null } | null
  }>(),
  { excursion: null, travelerIds: null, tripStart: null, tripEnd: null, seed: null },
)

const emit = defineEmits<{
  dismiss: []
  save: [result: ExcursionSheetResult]
  edit: [changes: ExcursionSheetEdit]
}>()

const masterStore = useMasterStore()

const name = ref('')
const startsOn = ref('')
const endsOn = ref('')
/** Null is everybody; a set is the named people. */
const who = ref<string[] | null>(null)
const templateId = ref<string | null>(null)
const query = ref('')
/** An edit's fields as the sheet opened with them — what its save compares with. */
let opened: { name: string; startsOn: string | null; endsOn: string | null } | null = null
let openedWho: string[] | null = null
/** Whether two devices had left the days reversed (FR-31.1) when the sheet opened; it shows them in order. */
let openedReversed = false

watch(
  () => props.isOpen,
  (open) => {
    if (!open) return
    name.value = props.excursion?.name ?? props.seed?.name ?? ''
    const span = props.excursion ? spanOf(props.excursion) : null
    startsOn.value = span?.from ?? props.seed?.day ?? ''
    endsOn.value = span?.to ?? props.seed?.day ?? ''
    openedReversed = isReversed(props.excursion)
    who.value = props.travelerIds === null ? null : [...props.travelerIds]
    opened = props.excursion
      ? {
          name: props.excursion.name,
          startsOn: startsOn.value || null,
          endsOn: endsOn.value || null,
        }
      : null
    openedWho = who.value === null ? null : [...who.value]
    templateId.value = null
    query.value = ''
  },
  { immediate: true },
)

function isReversed(ex: Excursion | null): boolean {
  return !!ex?.starts_on && !!ex.ends_on && ex.starts_on > ex.ends_on
}

/** A moved day goes to the column it is stored in: the other one while the pair is still the reversed one shown. */
function inColumns({ startsOn: first, endsOn: last, ...rest }: ExcursionSheetEdit) {
  const [start, end] = openedReversed && isReversed(props.excursion) ? [last, first] : [first, last]
  const edit: ExcursionSheetEdit = rest
  if (start !== undefined) edit.startsOn = start
  if (end !== undefined) edit.endsOn = end
  return edit
}

function onDates(start: string, end: string) {
  startsOn.value = start
  endsOn.value = end
}

const creating = computed(() => props.excursion === null)

/** The groups the picker offers, each with what it resolves to. */
const candidates = computed<GroupSearchCandidate[]>(() => {
  const input = {
    templates: masterStore.templateList,
    includes: masterStore.includeList,
    positions: masterStore.positionList,
  }
  return masterStore.activeTemplateList
    .filter((tpl) => tpl.kind === TEMPLATE_KIND_GROUP)
    .map((tpl) => ({
      id: tpl.id,
      name: tpl.name,
      itemNames: resolveTemplate(tpl.id, input)
        .positions.map((p) => masterStore.getItem(p.item_id)?.name)
        .filter((n): n is string => n !== undefined),
      included: false,
    }))
})

const shown = computed(() => {
  const byId = new Map(candidates.value.map((c) => [c.id, c]))
  if (query.value.trim() === '') {
    return [...candidates.value]
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, GROUP_LIST_LIMIT)
      .map((c) => ({ candidate: c, via: null as string | null }))
  }
  return searchGroups(query.value, candidates.value)
    .map((hit) => ({ candidate: byId.get(hit.id)!, via: hit.via }))
    .filter((e) => e.candidate !== undefined)
})

const canSave = computed(() => name.value.trim() !== '')

function save() {
  if (!canSave.value) return
  if (opened) {
    const changes = inColumns(
      editedFields(opened, {
        name: name.value.trim(),
        startsOn: startsOn.value || null,
        endsOn: endsOn.value || null,
      }),
    )
    if (memberEdits(openedWho, who.value).changed) {
      const roster = props.travelers.map((tr) => tr.id)
      changes.travelerIds = applyMemberEdits(roster, props.travelerIds, openedWho, who.value)
    }
    emit('edit', changes)
    return
  }
  emit('save', {
    name: name.value.trim(),
    startsOn: startsOn.value || null,
    endsOn: endsOn.value || null,
    travelerIds: who.value,
    templateId: templateId.value,
  })
}
</script>

<template>
  <SheetModal :is-open="isOpen" testid="m27-sheet" @dismiss="emit('dismiss')">
    <div class="sheet">
      <SheetHead
        :title="creating ? t('excursions.new') : t('excursions.edit')"
        title-testid="m27-sheet-title"
        close-testid="m27-sheet-close"
        @close="emit('dismiss')"
      />

      <IonInput
        v-model="name"
        class="field"
        :label="t('excursions.name')"
        label-placement="stacked"
        :placeholder="t('excursions.namePlaceholder')"
        data-testid="m27-name"
      />

      <div class="dates">
        <DateRangeField
          testid="m27-dates"
          :label="t('excursions.when')"
          :start-label="t('excursions.from')"
          :end-label="t('excursions.to')"
          :start="startsOn"
          :end="endsOn"
          :min="tripStart ?? ''"
          :max="tripEnd ?? ''"
          @update="onDates"
        />
      </div>

      <div v-if="travelers.length > 1" class="block">
        <p class="label">{{ t('excursions.who') }}</p>
        <WhoChips
          :travelers="travelers"
          :who="who"
          :all-label="t('excursions.everybody')"
          test-key="m27"
          @update="who = $event"
        />
      </div>

      <div v-if="creating" class="block">
        <p class="label">{{ t('excursions.startWith') }}</p>
        <IonInput
          v-model="query"
          class="field search"
          :placeholder="t('excursions.searchGroup')"
          :aria-label="t('excursions.searchGroup')"
          data-testid="m27-group-search"
        />
        <div class="groups">
          <button
            v-for="entry in shown"
            :key="entry.candidate.id"
            type="button"
            class="group"
            :class="{ on: templateId === entry.candidate.id }"
            :aria-pressed="templateId === entry.candidate.id"
            :data-testid="`m27-group-${entry.candidate.name}`"
            @click="templateId = templateId === entry.candidate.id ? null : entry.candidate.id"
          >
            <b>{{ entry.candidate.name }}</b>
            <span>
              {{ t('excursions.groupPositions', { n: entry.candidate.itemNames.length }) }}
              <template v-if="entry.via">
                · {{ t('excursions.via', { name: entry.via }) }}</template
              >
            </span>
          </button>
          <button
            type="button"
            class="group plain"
            :class="{ on: templateId === null }"
            :aria-pressed="templateId === null"
            data-testid="m27-group-none"
            @click="templateId = null"
          >
            {{ t('excursions.startEmpty') }}
          </button>
        </div>
        <p v-if="templateId" class="note" data-testid="m27-suitcase-note">
          {{ suitcaseOpen ? t('excursions.suitcaseNote') : t('excursions.closedNote') }}
        </p>
      </div>

      <div class="actions">
        <IonButton fill="clear" data-testid="m27-cancel" @click="emit('dismiss')">
          {{ t('common.cancel') }}
        </IonButton>
        <IonButton shape="round" :disabled="!canSave" data-testid="m27-save" @click="save">
          {{ creating ? t('excursions.create') : t('common.save') }}
        </IonButton>
      </div>
    </div>
  </SheetModal>
</template>

<style scoped>
.field {
  --background: var(--jp-surface-sunken);
  --padding-start: 12px;
  --padding-end: 12px;
  margin-top: 10px;
  border-radius: var(--jp-r-md);
}

.dates {
  margin-top: 10px;
}

.block {
  margin-top: 14px;
}

.label {
  margin: 0 2px 6px;
  color: var(--ct-subtext0);
  font-size: var(--jp-text-sm);
}

.groups {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 8px;
}

.group {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 12px;
  border: 1px solid var(--jp-surface-border);
  border-radius: var(--jp-r-md);
  background: none;
  color: var(--ct-text);
  text-align: start;
  font-size: var(--jp-text-sm);
  cursor: pointer;
}

.group span {
  color: var(--ct-subtext0);
  font-size: var(--jp-text-xs);
}

.group.on {
  border-color: var(--jp-action);
  background: color-mix(in srgb, var(--jp-action) 10%, transparent);
}

.group.plain {
  border-style: dashed;
  color: var(--ct-subtext1);
}

.note {
  margin: 8px 2px 0;
  color: var(--ct-subtext0);
  font-size: var(--jp-text-xs);
}

.actions {
  display: flex;
  justify-content: space-between;
  margin-top: 14px;
}
</style>
