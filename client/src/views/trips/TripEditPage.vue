<script setup lang="ts">
/**
 * M22 — Trip properties (FR-2.7).
 *
 * A trip's name, dates and travellers were decided in M3 and frozen there.
 * This is where they stop being frozen. It is deliberately *not* the sharing
 * screen: roles and members are FR-4.5's roster and stay Server-Mode-only
 * (G-8), while travellers are trip records that exist in every mode (FR-19.3).
 *
 * A screen rather than a sheet: the roster is a list with
 * its own add and remove affordances, and the M5 grammar would nest a list
 * inside an overlay over a list.
 *
 * The consequences of a traveller change are FR-27.4's rule, applied
 * immediately by the orchestrator — this screen's job
 * is to *say* what happened, because a row that stays behind after its person
 * left is exactly the thing a user finds later and does not understand.
 */
import {
  IonPage,
  IonContent,
  IonButton,
  IonIcon,
  IonInput,
  IonItem,
  IonList,
  IonSelect,
  IonSelectOption,
  alertController,
} from '@ionic/vue'
import { addOutline, closeOutline } from 'ionicons/icons'
import { computed, onMounted, ref, watch } from 'vue'

import DateRangeField from '@/components/global/DateRangeField.vue'
import { editedFields } from '@/domain/shared/openedEdits'
import { tripYearChoices } from '@/domain/tripYears'
import type { DayRange } from '@/lib/dateRange'
import { t } from '@/i18n'
import { presentToast } from '@/composables/shared/toast'
import { useTripStore } from '@/stores/tripStore'
import { useTripScreen } from '@/composables/shared/useTripScreen'
import { useTripIdentity } from '@/composables/shared/useTripIdentity'
import { TRIP_STATUS_ARCHIVED, TRIP_STATUS_PLANNING } from '@/types/domain'
import type { TravelerChangeReport } from '@/types/domain'
import { useOrchestrator } from '@/composables/shared/useOrchestrator'
import SectionHead from '@/components/global/SectionHead.vue'
import SeriesPicker, { NEW_SERIES } from '@/components/trips/SeriesPicker.vue'
import SeriesTaskOfferSheet from '@/views/trips/SeriesTaskOfferSheet.vue'
import type { SeriesTaskDraft, SeriesTaskMaterialization } from '@/domain/shared/seriesTask'

const props = defineProps<{ tripId: string }>()

const tripStore = useTripStore()
const orchestrator = useOrchestrator()

const { trip } = useTripScreen(props.tripId, orchestrator)
const travelers = computed(() => tripStore.getTravelers(props.tripId))

const {
  memberProfiles,
  assignees,
  load: loadIdentity,
} = useTripIdentity(props.tripId, orchestrator.identity)
onMounted(loadIdentity)

/**
 * Who a traveller may be recorded as (FR-2.5, ADR-058): the trip's own
 * members, and nobody else. The server refuses a link outside `trip_members`
 * with `not_a_trip_member`, so a picker offering the directory would earn a
 * rejection toast for a name it had just shown as a choice.
 *
 * Myself is on the list, unlike M5's *Assigned to* — there the sole user is
 * already every row's packer, here the account being recorded is *most*
 * often my own, because the point of the link is that somebody else's
 * assignment reaches me.
 */
const linkable = computed(() => {
  const members = new Set(tripStore.getMembers(props.tripId).map((m) => m.user_id))
  return memberProfiles.value.filter((p) => members.has(p.user_id))
})

/**
 * G-8: the control is absent where it can mean nothing rather than present
 * and inert. Local Mode has no accounts at all, and a trip with one member —
 * every Single-User trip, and an unshared Server-Mode one — can only link a
 * traveller to the one person who would never be notified about their own
 * assignment (`planRosterAssignment` skips the actor).
 */
const canLink = computed(() => linkable.value.length > 1)

/**
 * An archived trip is read-only here for the same reason FR-27.4 never touches
 * a past trip: it is a record of what happened, not a plan any more.
 */
const readOnly = computed(() => trip.value?.status === TRIP_STATUS_ARCHIVED)
/** FR-2.7: removal is offered only before departure. */
const canRemove = computed(() => trip.value?.status === TRIP_STATUS_PLANNING)

const name = ref('')

/**
 * FR-2.7/FR-13.1: the series, editable here as well as on M16 — the trip's
 * own screen is where a user looks for it, and an earlier trip only reaches
 * FR-9.5's radar once it belongs to one. Even on an archived trip: a series
 * groups the record, it changes nothing in it.
 */
const seriesChoice = ref('')
const newSeriesName = ref('')
const seriesTaken = computed(() =>
  seriesChoice.value === NEW_SERIES
    ? (orchestrator.names.seriesNameCollision(newSeriesName.value) ?? null)
    : null,
)
// The select follows the stored series, except while a new one is being
// named: that draft is the user's until it is committed or abandoned.
watch(
  () => trip.value?.series_id,
  (id) => {
    if (seriesChoice.value !== NEW_SERIES) seriesChoice.value = id ?? ''
  },
  { immediate: true },
)
/**
 * FR-2.1b: the trip's year, editable here.
 *
 * M3's wizard and the clone form set it only at creation, so without this a
 * typo on the one temporal fact a trip is required to have would be
 * permanent — and it is the fact M2 sorts and groups by. The picker offers
 * the same years those two do, from the one rule they all read.
 */
const thisYear = new Date(orchestrator.now()).getFullYear()
const yearChoices = computed(() => {
  const current = trip.value?.year
  const offered = tripYearChoices(thisYear)
  // A trip already outside the window keeps its own year on the list, or the
  // picker would silently offer to move it. An imported 2014 trip is the
  // ordinary case here, not a curiosity.
  if (current == null || offered.includes(current)) return offered
  return [...offered, current].sort((a, b) => a - b)
})
const startDate = ref('')
const endDate = ref('')
const newTraveler = ref('')

/**
 * The select's value for *nobody*. Not `null`, which `IonSelect` reads as "no
 * value chosen" — it would then render its placeholder instead of the option
 * the user picked; the screen turns it back into the `null` the store means.
 */
const NO_ACCOUNT = ''

/** The account the person being typed into the add row is (FR-2.5). */
const newTravelerAccount = ref(NO_ACCOUNT)

/*
 * The form mirrors the trip until the user types. Watching the *loaded* trip
 * rather than initialising once matters in Local Mode: the page can render
 * before its partition has arrived, and a form seeded from `undefined` would
 * then save an empty name over a real one. A field still showing what it was
 * last seeded with or committed as is untouched and follows the trip, so a
 * sync is never taken for the user's edit (NFR-4.2a).
 */
const seeded = { name: '', startDate: '', endDate: '' }
watch(
  trip,
  (value) => {
    if (!value) return
    if (name.value === seeded.name) name.value = seeded.name = value.name
    if (startDate.value === seeded.startDate)
      startDate.value = seeded.startDate = value.start_date ?? ''
    if (endDate.value === seeded.endDate) endDate.value = seeded.endDate = value.end_date ?? ''
  },
  { immediate: true },
)

async function say(message: string): Promise<void> {
  await presentToast({ message })
}

/**
 * FR-13.4: picking a series on an already-dated trip can offer it tasks the
 * wizard never had the chance to materialise (ADR-106) — raised after the
 * write lands, never before, so a cancelled pick offers nothing.
 */
const seriesOffer = ref<SeriesTaskMaterialization | null>(null)
const seriesOfferOpen = ref(false)

function offerAfterSeriesPick(): void {
  seriesOffer.value = orchestrator.series.offerSeriesTasks(props.tripId)
  seriesOfferOpen.value = seriesOffer.value !== null
}

async function applySeriesOffer(drafts: SeriesTaskDraft[]): Promise<void> {
  seriesOfferOpen.value = false
  if (drafts.length === 0) return
  orchestrator.series.applySeriesTaskOffer(props.tripId, drafts)
  await say(t('tasks.offerAppliedToast', { n: drafts.length }))
}

/** Commits on blur/Enter, the M8 pattern — no save button to forget. */
/**
 * The year commits on change, like the dates: this screen has no save button
 * (the M8 pattern), and a select has no blur to commit on.
 */
function onYear(value: number): void {
  if (!Number.isFinite(value) || value === trip.value?.year) return
  orchestrator.tripLifecycle.updateTrip(props.tripId, { year: value })
}

function commitName(): void {
  const value = name.value.trim()
  if (!value || value === seeded.name) {
    name.value = seeded.name = trip.value?.name ?? seeded.name
    return
  }
  orchestrator.tripLifecycle.updateTrip(props.tripId, { name: value })
  name.value = seeded.name = value
}

/** A picked series (or none) commits at once; "new" waits for its name. */
function pickSeries(choice: string): void {
  seriesChoice.value = choice
  if (choice === NEW_SERIES) return
  newSeriesName.value = ''
  const id = choice || null
  if (id !== (trip.value?.series_id ?? null)) {
    orchestrator.series.setTripSeries(props.tripId, id)
    if (id) offerAfterSeriesPick()
  }
}

/** The typed name commits on blur/Enter, like the trip's own name. */
function commitNewSeries(): void {
  const value = newSeriesName.value.trim()
  if (!value || seriesTaken.value) return
  const id = orchestrator.series.createSeries(value)
  if (!id) return
  orchestrator.series.setTripSeries(props.tripId, id)
  seriesChoice.value = id
  newSeriesName.value = ''
  // A brand-new series carries no destination profile yet (FR-13.2) — never
  // anything to offer, so `offerAfterSeriesPick` would always be a no-op.
}

/** Writes the day the user moved since the picker opened, not one another device moved meanwhile. */
function onDates(first: string, last: string, opened: DayRange): void {
  const changed = editedFields(
    { start_date: opened.start || null, end_date: opened.end || null },
    { start_date: first || null, end_date: last || null },
  )
  if ('start_date' in changed) startDate.value = seeded.startDate = first
  if ('end_date' in changed) endDate.value = seeded.endDate = last
  if (Object.keys(changed).length === 0) return
  orchestrator.tripLifecycle.updateTrip(props.tripId, changed)
}

/**
 * reportTravelerChange turns the FR-27.4 outcome into one sentence. Three
 * numbers, and each is said only when it is not zero: a report that always
 * reads "0 added, 0 removed" trains the user to stop reading it.
 *
 * `kept` deliberately says only *that* rows stayed, not why. FR-27.4 protects
 * a row that was packed, skipped **or** hand-edited, and the confirmation the
 * user just answered already explains the packed case; naming one of the three
 * here would be wrong for the other two.
 */
async function reportTravelerChange(
  report: TravelerChangeReport | null,
  fallback: string,
): Promise<void> {
  if (!report) return
  const parts: string[] = []
  if (report.added > 0) parts.push(t('tripEdit.reportAdded', { n: report.added }))
  if (report.removed > 0) parts.push(t('tripEdit.reportRemoved', { n: report.removed }))
  if (report.kept > 0) parts.push(t('tripEdit.reportKept', { n: report.kept }))
  await say(parts.length > 0 ? parts.join(' · ') : fallback)
}

/**
 * Adding takes the account in the same gesture as the name: two steps would
 * make the common case — a person who is already on the trip being added as
 * a traveller — read as a control the user has to discover after the fact.
 * The picker resets with the field, because
 * the next person is a different one far more often than not.
 */
async function addTraveler(): Promise<void> {
  const value = newTraveler.value.trim()
  if (!value) return
  const account = newTravelerAccount.value
  newTraveler.value = ''
  newTravelerAccount.value = NO_ACCOUNT
  const report = orchestrator.tripLifecycle.addTravelerToTrip(
    props.tripId,
    value,
    account === NO_ACCOUNT ? null : account,
  )
  await reportTravelerChange(report, t('tripEdit.reportNothing'))
}

/**
 * The link commits on change, like the year: this screen has no save button
 * (the M8 pattern), and a select has no blur to commit on.
 */
function linkTraveler(travelerId: string, value: string): void {
  orchestrator.tripLifecycle.linkTraveler(
    props.tripId,
    travelerId,
    value === NO_ACCOUNT ? null : value,
  )
}

function renameTraveler(travelerId: string, value: string): void {
  const next = value.trim()
  const current = travelers.value.find((tr) => tr.id === travelerId)
  if (!next || !current || next === current.name) return
  orchestrator.tripLifecycle.renameTraveler(props.tripId, travelerId, next)
}

/**
 * Removal confirms first and names the person, because what it takes with
 * them is not visible from this screen — their untouched rows are on M4.
 */
async function removeTraveler(travelerId: string, travelerName: string): Promise<void> {
  const packed = orchestrator.tripLifecycle.packedRowsOf(props.tripId, travelerId)

  /*
   * The choice is offered only when there is something to choose about
   * (FR-2.7). With nothing packed the removal has one outcome, and a question
   * with one answer teaches the user to dismiss questions.
   */
  const buttons = packed
    ? [
        { text: t('common.cancel'), role: 'cancel' },
        { text: t('tripEdit.removeKeepPacked'), role: 'keep' },
        { text: t('tripEdit.removeAll'), role: 'destructive' },
      ]
    : [
        { text: t('common.cancel'), role: 'cancel' },
        { text: t('tripEdit.removeConfirm'), role: 'destructive' },
      ]

  const alert = await alertController.create({
    header: t('tripEdit.removeConfirmTitle', { name: travelerName }),
    message: packed
      ? t('tripEdit.removeConfirmPacked', { n: packed })
      : t('tripEdit.removeConfirmBody'),
    buttons,
  })
  await alert.present()
  const { role } = await alert.onDidDismiss()
  if (role !== 'destructive' && role !== 'keep') return

  const report = orchestrator.tripLifecycle.removeTraveler(props.tripId, travelerId, {
    includePacked: role === 'destructive' && packed > 0,
  })
  await reportTravelerChange(report, t('tripEdit.reportNothing'))
}
</script>

<template>
  <IonPage>
    <IonContent class="ion-padding">
      <!--
        Above both cards, because it is about the screen and not about one of
        them: an archived trip loses the ✕, the add row and the started-trip
        note together, so without this it answers no tap and says nothing —
        the shape ruled out for the started trip, reached here by a different
        route. Its own sentence, not that one's: the reason is that the trip
        is over, and borrowing the other wording would claim it has not left
        yet. Inside the travellers card it would read as a rule about people.
      -->
      <p v-if="readOnly" class="note page-note" data-testid="trip-edit-archived-note">
        {{ t('tripEdit.archivedNote') }}
      </p>

      <section class="jp-card block">
        <SectionHead :title="t('tripEdit.sectionTrip')" />
        <IonList lines="none">
          <IonItem>
            <IonInput
              :label="t('tripEdit.name')"
              label-placement="stacked"
              :value="name"
              :readonly="readOnly"
              data-testid="trip-edit-name"
              @ionInput="name = String($event.detail.value ?? '')"
              @ionBlur="commitName"
              @keyup.enter="commitName"
            />
          </IonItem>
          <IonItem>
            <IonSelect
              data-testid="trip-edit-year"
              :label="t('tripEdit.year')"
              label-placement="stacked"
              interface="popover"
              :disabled="readOnly"
              :value="trip?.year"
              @ionChange="(e: CustomEvent) => onYear(Number(e.detail.value))"
            >
              <IonSelectOption v-for="option in yearChoices" :key="option" :value="option">
                {{ option }}
              </IonSelectOption>
            </IonSelect>
          </IonItem>
          <IonItem>
            <DateRangeField
              testid="trip-edit-dates"
              :label="t('tripEdit.dates')"
              :start-label="t('tripEdit.startDate')"
              :end-label="t('tripEdit.endDate')"
              :start="startDate"
              :end="endDate"
              :readonly="readOnly"
              @update="onDates"
            />
          </IonItem>
        </IonList>
        <SeriesPicker
          testid="trip-edit-series"
          lines="none"
          :choice="seriesChoice"
          :new-name="newSeriesName"
          :taken="seriesTaken"
          @pick="pickSeries"
          @name="(value) => (newSeriesName = value)"
          @enter="commitNewSeries"
          @blur="commitNewSeries"
        />
      </section>

      <section class="jp-card block">
        <SectionHead :title="t('tripEdit.sectionTravelers')" />

        <IonList lines="none">
          <!--
            Keyed by name, like M4's per-person child rows: the id is a random
            uuid, so a test can only address a person by the one thing the user
            can see.
          -->
          <IonItem
            v-for="traveler in travelers"
            :key="traveler.id"
            :data-testid="`traveler-row-${traveler.name}`"
          >
            <IonInput
              :aria-label="t('tripEdit.travelerName')"
              :value="traveler.name"
              :readonly="readOnly"
              :data-testid="`traveler-name-${traveler.id}`"
              @ionBlur="renameTraveler(traveler.id, String($event.target.value ?? ''))"
            />
            <!--
              In the end slot beside the ✕ rather than under the name: the
              roster is read as a list of people, and a second line per row
              would push the fourth traveller off a phone screen for a fact
              that is empty on most rows. It states itself through its value
              — a name, or „no account" — so it needs no label of its own.
            -->
            <IonSelect
              v-if="canLink"
              slot="end"
              class="link"
              interface="popover"
              :disabled="readOnly"
              :aria-label="t('tripEdit.linkedAccountOf', { name: traveler.name })"
              :value="traveler.linked_user_id ?? NO_ACCOUNT"
              :data-testid="`traveler-link-${traveler.id}`"
              @ionChange="(e: CustomEvent) => linkTraveler(traveler.id, String(e.detail.value))"
            >
              <IonSelectOption :value="NO_ACCOUNT">{{
                t('tripEdit.linkedNobody')
              }}</IonSelectOption>
              <IonSelectOption
                v-for="person in linkable"
                :key="person.user_id"
                :value="person.user_id"
              >
                {{ person.display_name }}
              </IonSelectOption>
            </IonSelect>
            <!--
              Absent rather than disabled once the trip has started: a
              control refusing every tap reads as a broken app in the hand,
              and the note under the list already answers the question the ✕
              would have raised.
            -->
            <IonButton
              v-if="!readOnly && canRemove"
              slot="end"
              fill="clear"
              :aria-label="t('tripEdit.removeTraveler', { name: traveler.name })"
              :data-testid="`traveler-remove-${traveler.id}`"
              @click="removeTraveler(traveler.id, traveler.name)"
            >
              <IonIcon slot="icon-only" :icon="closeOutline" />
            </IonButton>
          </IonItem>
        </IonList>

        <!-- What the account column is for, said once under the list rather
             than per row: it is a rule about the trip's notifications, not a
             property of one person (FR-2.5, ADR-058). -->
        <p v-if="canLink" class="note" data-testid="traveler-link-note">
          {{ t('tripEdit.linkNote') }}
        </p>

        <!--
          The reason removal is gone is stated once, under the list: it is a
          fact about the trip, not about a person — and with the ✕ absent it is
          the only thing that answers "why can I not take her off".
        -->
        <p v-if="!canRemove && !readOnly" class="note" data-testid="traveler-remove-note">
          {{ t('tripEdit.removeAfterStart') }}
        </p>

        <!--
          The add field is an IonItem like the rows above it, not a bare input
          in a flex row: without an item's own surface it rendered as a label
          over nothing, with no visible box to type into. Found by rendering.
        -->
        <IonItem v-if="!readOnly" lines="none" class="add-row">
          <IonInput
            :aria-label="t('tripEdit.addTraveler')"
            fill="outline"
            :value="newTraveler"
            :placeholder="t('tripEdit.addTraveler')"
            data-testid="traveler-add-input"
            @ionInput="newTraveler = String($event.detail.value ?? '')"
            @keyup.enter="addTraveler"
          />
          <!--
            The same choice as the rows above, offered before the person
            exists: whoever is being added is usually one of the people the
            trip is already shared with, and making that a second act after
            the ＋ hid it behind a control nobody was looking for.
          -->
          <IonSelect
            v-if="canLink"
            slot="end"
            class="link"
            interface="popover"
            :aria-label="t('tripEdit.addTravelerAccount')"
            :value="newTravelerAccount"
            data-testid="traveler-add-link"
            @ionChange="newTravelerAccount = String($event.detail.value)"
          >
            <IonSelectOption :value="NO_ACCOUNT">{{ t('tripEdit.linkedNobody') }}</IonSelectOption>
            <IonSelectOption
              v-for="person in linkable"
              :key="person.user_id"
              :value="person.user_id"
            >
              {{ person.display_name }}
            </IonSelectOption>
          </IonSelect>
          <IonButton
            slot="end"
            :disabled="newTraveler.trim().length === 0"
            data-testid="traveler-add"
            @click="addTraveler"
          >
            <IonIcon slot="start" :icon="addOutline" />
            {{ t('tripEdit.add') }}
          </IonButton>
        </IonItem>

        <!-- What joining and leaving does — a rule that no longer applies once
             the trip is over, so it goes with the controls it explains. -->
        <p v-if="!readOnly" class="note">{{ t('tripEdit.travelerNote') }}</p>
      </section>
    </IonContent>

    <SeriesTaskOfferSheet
      :is-open="seriesOfferOpen"
      :offer="seriesOffer"
      :trip-start-date="trip?.start_date ?? null"
      :today="orchestrator.today()"
      :assignees="assignees"
      @dismiss="seriesOfferOpen = false"
      @apply="applySeriesOffer"
    />
  </IonPage>
</template>

<style scoped>
.page-note {
  margin-inline: 16px;
}

.block {
  margin-bottom: 12px;
  padding: 12px;
}

.add-row {
  --padding-start: 0;
  margin-top: 8px;
}

/* Bounded, so a long display name cannot squeeze the name field out of the
   row; the select ellipsises its own value. */
.link {
  max-width: 40%;
}

.note {
  color: var(--ct-subtext0);
  margin: 8px 0 0;
}
</style>
