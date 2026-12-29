<script setup lang="ts">
/**
 * M14 — Post-Trip Review Assistant (FR-9.2, group-aware per FR-27.11).
 *
 * A list, not a card stack: the harvest of a trip is a handful of
 * one-line judgements, and a stack shows one at a time while hiding how
 * much is left — the same dishonesty FR-25.11a forbids on the packing
 * list. Every row names its target *group* in a picker that offers
 * groups only, applied and skipped rows stay in place, marked, and a
 * footer counts what was written.
 *
 * Apply writes straight to the target group as an ordinary master
 * mutation — groups are shared instance-wide (FR-1.6 MVP), so there is
 * no fork step. Proposals are recomputed from current state, so the
 * assistant is naturally resumable — an applied row simply stops
 * appearing on the next visit.
 */
import { IonPage, IonContent, IonButton, IonIcon, IonSelect, IonSelectOption } from '@ionic/vue'
import { checkmarkCircleOutline, chevronForwardOutline } from 'ionicons/icons'
import { computed, onMounted, ref, watchEffect } from 'vue'

import { t } from '@/i18n'
import { presentToast } from '@/composables/shared/toast'
import { reviewEmptyText } from '@/lib/reviewEmptyText'
import { PATH } from '@/router/paths'
import { TRIP_STATUS_ARCHIVED } from '@/types/domain'
import {
  buildReviewProposals,
  dismissalKey,
  fewerQuantities,
  retargetGroups,
  REVIEW_EMPTY_NO_GROUP,
  reviewEmptyReason,
  type ReviewProposal,
  type ReviewProposalKind,
} from '@/domain/review'
import { tripsReachedBy } from '@/domain/templates'
import { commentsOnRows, type TripComments } from '@/domain/itemHistory'
import GroupPeekSheet from '@/components/templates/GroupPeekSheet.vue'
import FactChip from '@/components/global/FactChip.vue'
import SheetModal from '@/components/global/SheetModal.vue'
import { dismissProposal, isDismissed } from '@/local/reviewDismissals'
import { useMasterStore } from '@/stores/masterStore'
import { useTripStore } from '@/stores/tripStore'
import { useTripScreen } from '@/composables/shared/useTripScreen'
import { useTripIdentity } from '@/composables/shared/useTripIdentity'
import { setHeaderTitle } from '@/composables/shared/useHeaderTitle'
import { useOrchestrator } from '@/composables/shared/useOrchestrator'
import SectionHead from '@/components/global/SectionHead.vue'
import EmptyState from '@/components/global/EmptyState.vue'

const props = defineProps<{ tripId: string }>()

const tripStore = useTripStore()

/** FR-27.12: which target group the peek sheet is showing, if any. */
const peekTemplateId = ref<string | null>(null)

const master = useMasterStore()

/** The target's name, for the peek trigger's label (FR-27.12). */
function groupName(templateId: string): string {
  return master.getTemplate(templateId)?.name ?? ''
}
const orchestrator = useOrchestrator()

const { trip, loaded: rowsLoaded } = useTripScreen(props.tripId, orchestrator)
// FR-9.6's m14-reason names who wrote a row's comment — the FR-27.9 rule
// (named on a server, omitted where there is nobody to name).
const { nameOf, load: loadIdentity } = useTripIdentity(props.tripId, orchestrator.identity)
onMounted(() => {
  void loadIdentity()
})

/** This trip's rows and comments, shaped for `commentsOnRows` (FR-9.6). */
const tripComments = computed<TripComments>(() => ({
  tripId: props.tripId,
  tripName: trip.value?.name ?? '',
  items: tripStore.getItems(props.tripId),
  comments: tripStore.getComments(props.tripId),
}))

/**
 * Flag occurrences across the archived trips of the series synced to
 * this device (same honesty caveat as M12), including this trip.
 */
function historyCount(itemName: string, flag: 'unused' | 'missing'): number {
  const seriesId = trip.value?.series_id
  if (!seriesId) return 1
  const name = itemName.toLowerCase()
  const hits = tripStore.tripList.filter(
    (other) =>
      other.id !== props.tripId &&
      other.series_id === seriesId &&
      other.status === TRIP_STATUS_ARCHIVED &&
      tripStore
        .getItems(other.id)
        .some(
          (i) =>
            i.name.toLowerCase() === name && (flag === 'unused' ? i.flag_unused : i.flag_missing),
        ),
  ).length
  return 1 + hits
}

/**
 * One rendered row. Decided rows are kept verbatim rather than being
 * recomputed away (FR-27.11: applied and skipped stay visible, marked),
 * so the pass can be reviewed before leaving.
 */
interface Row {
  p: ReviewProposal
  /** The picker's current target — starts on the FR-27.11 default. */
  target: string
  state: 'applied' | 'skipped' | null
}

/** Row identity across recomputes — the flag, not the (movable) target. */
const rowKey = (p: ReviewProposal) => `${p.kind}:${p.itemRef}`

const rows = ref<Row[]>([])
/** "Never ask again" removals this session, so a recompute cannot revive
 * a row whose dismissal was stored under a retargeted pair. */
const removed = ref<Set<string>>(new Set())
/** Bumped after "Never ask again" so proposals recompute. */
const dismissedVersion = ref(0)

watchEffect(() => {
  void dismissedVersion.value
  const live = buildReviewProposals({
    items: tripStore.getItems(props.tripId),
    templates: master.templateList,
    templateItems: (id) => master.getTemplateItems(id),
    masterItems: master.itemList,
    generated: tripStore.getGeneratedPositions(props.tripId),
    isDismissed,
    flaggedTripCount: historyCount,
  })
  const liveKeys = new Set(live.map(rowKey))
  // Decided rows stay in place; an undecided row whose proposal vanished
  // (applied on another device, flag cleared) leaves with it.
  const kept = rows.value.filter((r) => r.state !== null || liveKeys.has(rowKey(r.p)))
  const known = new Set(kept.map((r) => rowKey(r.p)))
  rows.value = [
    ...kept,
    ...live
      .filter((p) => !known.has(rowKey(p)) && !removed.value.has(rowKey(p)))
      .map((p) => ({ p, target: p.groupId, state: null })),
  ]
})

/**
 * FR-9.4: *Offen* holds only what is open. A handled row stays visible —
 * FR-27.11 is right that it must not vanish — but under the outcome
 * block, so a finished pass cannot read „Offen · 0" above two cards and
 * count one of them a second time below.
 */
const openRows = computed(() => rows.value.filter((r) => r.state === null))
const handledRows = computed(() => rows.value.filter((r) => r.state !== null))
const appliedCount = computed(() => rows.value.filter((r) => r.state === 'applied').length)

/** G-7: without the rows and the groups an empty list says nothing yet. */
const known = computed(() => rowsLoaded.value && orchestrator.masterDataLoaded())

/** Why nothing is open, where no pass was made either (FR-9.2). */
const emptyReason = computed(() =>
  reviewEmptyReason(tripStore.getItems(props.tripId), master.templateList),
)

function whyText(p: ReviewProposal): string {
  if (p.kind === 'unused') return t('review.whyUnused', { n: p.flagCount })
  if (p.kind === 'fewer') {
    const rows = tripStore.getItems(props.tripId).filter((i) => p.rowIds.includes(i.id))
    const needed = rows.reduce((sum, i) => sum + (i.needed_quantity ?? 0), 0)
    const packed = rows.reduce((sum, i) => sum + i.packed_count, 0)
    return t('review.whyFewer', { n: needed, m: packed })
  }
  return t('review.whyMissing', { n: p.flagCount })
}

/** The chip text for all three kinds (FR-9.1's two, FR-9.6's `fewer`). */
function kindLabel(kind: ReviewProposalKind): string {
  if (kind === 'unused') return t('review.kindUnused')
  if (kind === 'fewer') return t('review.kindFewer')
  return t('review.kindMissing')
}

/**
 * `fewer` only: what the row's *selected* group's line would become —
 * read live off `row.target`, same as `blastText`, so a retarget shows the
 * group it is about to write to, not the one the proposal started from.
 */
function fewerChange(row: Row): { group: string; from: number; to: number } | null {
  if (row.p.kind !== 'fewer') return null
  const q = fewerQuantities(row.p, row.target, (id) => master.getTemplateItems(id))
  if (!q) return null
  const group = master.templateList.find((g) => g.id === row.target)?.name ?? row.p.groupName
  return { group, from: q.fromQuantity, to: q.toQuantity }
}

/** `fewer` only: the rows' own reasons (FR-7.1 comments), newest first. */
function reasons(row: Row) {
  return commentsOnRows(new Set(row.p.rowIds), tripComments.value)
}

/** FR-27.11: the picker offers groups only; unused rows can move only
 * between groups that actually carry the item. */
function pickerGroups(row: Row) {
  return retargetGroups(row.p, master.activeTemplateList, (id) => master.getTemplateItems(id))
}

/** FR-27.4 blast radius of the row's *selected* group, live. */
function blastText(row: Row): string | null {
  const reached = tripsReachedBy(
    row.target,
    {
      trips: tripStore.tripList,
      items: tripStore.tripList.flatMap((other) => tripStore.getItems(other.id)),
      includes: master.includeList,
    },
    orchestrator.today(),
  )
  if (reached.length === 0) return null
  const group = master.templateList.find((g) => g.id === row.target)
  return t('review.blast', { n: reached.length, group: group?.name ?? '' })
}

async function toast(message: string) {
  await presentToast({ message })
}

function apply(row: Row) {
  orchestrator.postTrip.applyReviewProposal(row.p, row.target)
  row.state = 'applied'
  const group = master.templateList.find((g) => g.id === row.target)?.name ?? ''
  void toast(
    row.p.kind === 'unused'
      ? t('review.snackUnused', { item: row.p.itemName, group })
      : row.p.kind === 'fewer'
        ? t('review.snackFewer', { item: row.p.itemName, group })
        : t('review.snackMissing', { item: row.p.itemName, group }),
  )
}

function skip(row: Row) {
  row.state = 'skipped'
}

function neverAskAgain(row: Row) {
  dismissProposal(dismissalKey(row.p.itemRef, row.target))
  removed.value = new Set([...removed.value, rowKey(row.p)])
  rows.value = rows.value.filter((r) => r !== row)
  dismissedVersion.value++
  void toast(t('review.snackNever'))
}

// ADR-050: the frame renders this page head, above the outlet.
setHeaderTitle(
  () => t('review.title'),
  () => trip.value?.name,
)
</script>

<template>
  <IonPage>
    <IonContent class="ion-padding">
      <p class="intro">{{ t('review.intro') }}</p>

      <SectionHead
        :title="t('review.open')"
        :count="openRows.length"
        data-testid="m14-open-count"
      />

      <template v-if="openRows.length > 0">
        <article
          v-for="row in openRows"
          :key="rowKey(row.p)"
          class="jp-card row"
          data-testid="m14-open-row"
        >
          <div class="head">
            <!-- Caution, not error, for both kinds: the item was forgotten
                 or added off-list, nothing is broken (G-11). -->
            <FactChip class="chip-compact" :tone="row.p.kind" bordered>
              {{ kindLabel(row.p.kind) }}
            </FactChip>
            <div class="grow">
              <div class="name">{{ row.p.itemName }}</div>
              <div class="why">{{ whyText(row.p) }}</div>
              <p v-if="fewerChange(row)" class="fewer-change" data-testid="m14-fewer-change">
                {{
                  t('review.fewerChange', {
                    group: fewerChange(row)!.group,
                    from: fewerChange(row)!.from,
                    to: fewerChange(row)!.to,
                  })
                }}
              </p>
              <ul v-if="reasons(row).length > 0" class="reasons">
                <li
                  v-for="c in reasons(row)"
                  :key="c.commentId"
                  class="reason"
                  data-testid="m14-reason"
                >
                  {{ [`„${c.body}“`, nameOf(c.authorId)].filter(Boolean).join(' — ') }}
                </li>
              </ul>
            </div>
          </div>

          <label class="target">
            <span>{{
              row.p.kind === 'missing' ? t('review.targetTo') : t('review.targetFrom')
            }}</span>
            <IonSelect v-model="row.target" interface="popover" data-testid="m14-target">
              <IonSelectOption v-for="g in pickerGroups(row)" :key="g.id" :value="g.id">
                {{ g.name }}
              </IonSelectOption>
            </IonSelect>
            <!-- FR-27.12: what is already in the group I am about to write to?
                 No summary line here — the row carries the blast radius and the
                 proposal itself, and a fourth line would bury both. -->
            <button
              v-if="row.target"
              class="peek"
              :aria-label="t('templates.peekOpen', { name: groupName(row.target) })"
              :data-testid="`m14-peek-${row.p.itemName}`"
              @click="peekTemplateId = row.target"
            >
              <IonIcon :icon="chevronForwardOutline" />
            </button>
          </label>

          <p v-if="blastText(row)" class="blast" data-testid="m14-blast">{{ blastText(row) }}</p>

          <div class="actions">
            <IonButton size="small" data-testid="m14-apply" @click="apply(row)">
              {{ t('review.apply') }}
            </IonButton>
            <IonButton size="small" fill="outline" data-testid="m14-skip" @click="skip(row)">
              {{ t('review.skip') }}
            </IonButton>
            <!-- FR-9.4: worded, in FR-27.15's grammar. This is the one
                 action on the screen that is permanent and device-local,
                 and an aria-label is no label at all on a phone. -->
            <IonButton
              size="small"
              fill="clear"
              color="medium"
              class="never"
              data-testid="m14-never"
              @click="neverAskAgain(row)"
            >
              {{ t('review.never') }}
            </IonButton>
          </div>
        </article>
      </template>

      <EmptyState
        v-else-if="!known && handledRows.length === 0"
        :title="t('review.listUnknown')"
        testid="m14-loading"
      />

      <div v-else class="done-note" data-testid="m14-empty">
        <IonIcon :icon="checkmarkCircleOutline" class="done-icon" />
        <!-- The pass must not claim the wrong fact: proposals all handled
             (FR-9.4), or none at all, and then why (FR-9.2). -->
        <p>{{ handledRows.length > 0 ? t('review.done') : reviewEmptyText(emptyReason) }}</p>
        <template v-if="handledRows.length === 0 && emptyReason === REVIEW_EMPTY_NO_GROUP">
          <p>{{ t('review.inventoryHint') }}</p>
          <IonButton
            size="small"
            fill="outline"
            :router-link="PATH.items"
            data-testid="m14-open-inventory"
          >
            {{ t('review.openInventory') }}
          </IonButton>
        </template>
      </div>

      <template v-if="handledRows.length > 0">
        <SectionHead
          :title="t('review.handledHead')"
          :count="handledRows.length"
          data-testid="m14-handled-count"
        />
        <!-- A record of the pass, not a second workspace: the decision is
             made, so the row keeps its name, its target and its outcome and
             drops the controls that made it (FR-27.11 — visible, marked). -->
        <div
          v-for="row in handledRows"
          :key="rowKey(row.p)"
          class="jp-card handled"
          data-testid="m14-handled-row"
        >
          <FactChip class="chip-compact" :tone="row.p.kind" bordered>
            {{ kindLabel(row.p.kind) }}
          </FactChip>
          <span class="grow">
            <span class="name">{{ row.p.itemName }}</span>
            <span class="why">{{ groupName(row.target) }}</span>
          </span>
          <FactChip
            class="chip-compact"
            :tone="row.state === 'applied' ? 'applied' : null"
            :bordered="row.state === 'applied'"
            data-testid="m14-state"
          >
            {{ row.state === 'applied' ? t('review.stateApplied') : t('review.stateSkipped') }}
          </FactChip>
        </div>
        <p v-if="appliedCount > 0" class="jp-card summary" data-testid="m14-summary">
          {{ t('review.appliedSummary', { n: appliedCount }) }}
        </p>
      </template>
      <!-- FR-27.12: look into the group before writing a proposal into it -->
      <SheetModal :is-open="peekTemplateId !== null" @dismiss="peekTemplateId = null">
        <GroupPeekSheet
          v-if="peekTemplateId"
          :template-id="peekTemplateId"
          @close="peekTemplateId = null"
        />
      </SheetModal>
    </IonContent>
  </IonPage>
</template>

<style scoped>
.peek {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border: none;
  border-radius: 50%;
  background: none;
  color: var(--ct-overlay0);
  font-size: var(--jp-icon-sm);
  cursor: pointer;
}

.intro {
  margin: 4px 2px 14px;
  font-size: var(--jp-text-sm);
  color: var(--ct-subtext0);
}

.row {
  padding: 12px 14px;
  margin-bottom: 10px;
}

.head {
  display: flex;
  align-items: center;
  gap: 10px;
}

.grow {
  flex: 1;
  min-width: 0;
}

.name {
  font-size: var(--jp-text-md);
  font-weight: var(--jp-weight-semibold);
  color: var(--ct-text);
}

.why {
  font-size: var(--jp-text-sm);
  color: var(--ct-subtext0);
}

.fewer-change {
  margin: 4px 0 0;
  font-size: var(--jp-text-xs);
  color: var(--ct-subtext0);
}

.reasons {
  margin: 4px 0 0;
  padding: 0;
  list-style: none;
}

.reason {
  font-size: var(--jp-text-xs);
  color: var(--ct-subtext0);
}

/* This list is denser than FactChip.vue's default (a detail sheet's glance row);
   layout stays with the caller, same as RemoveButton's .rm-gap. */
.chip-compact {
  flex-shrink: 0;
  padding: 3px 9px;
}

.target {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  font-size: var(--jp-text-sm);
  color: var(--ct-subtext0);
}

.target > span {
  white-space: nowrap;
}

.target ion-select {
  min-height: 0;
  --padding-top: 2px;
  --padding-bottom: 2px;
}

.blast {
  margin: 6px 0 0;
  font-size: var(--jp-text-xs);
  color: var(--ct-subtext0);
}

.actions {
  display: flex;
  gap: 8px;
  margin-top: 10px;
}

.actions ion-button:first-child {
  flex: 1;
}

.actions ion-button:nth-child(2) {
  flex: 1;
}

.done-note {
  text-align: center;
  margin-top: 32px;
  color: var(--ct-subtext0);
}

.done-icon {
  font-size: var(--jp-icon-xl);
  color: var(--jp-done);
}

.handled {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  margin-bottom: 8px;
  opacity: 0.75;
}

.handled .grow {
  display: flex;
  flex-direction: column;
}

.summary {
  padding: 10px 14px;
  font-size: var(--jp-text-sm);
  color: var(--ct-subtext0);
}
</style>
