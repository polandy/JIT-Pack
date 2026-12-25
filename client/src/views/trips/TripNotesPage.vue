<script setup lang="ts">
/**
 * M26 — a trip's notes (FR-7.13), the fourth view a trip is worked in.
 *
 * As a thread a note is a place people write in, which is the form ADR-111's
 * revisit trigger names, and a note *is not work*: so it has a view of its
 * own, a tile of the view bar (ADR-111).
 *
 * The list is the threads, the one with the latest activity first, each a
 * card that shows its words — the notes are looked things up in — and opens
 * its own thread view. Writing a new one is the FAB and a sheet, so it is
 * one tap away however long the list has grown.
 */
import { IonButton, IonInput, IonPage, IonTextarea } from '@ionic/vue'
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'

import CreateFab from '@/components/global/CreateFab.vue'
import InlineHint from '@/components/global/InlineHint.vue'
import SheetHead from '@/components/global/SheetHead.vue'
import SheetModal from '@/components/global/SheetModal.vue'
import TripContent from '@/components/global/TripContent.vue'
import NoteExcursionChips from '@/components/trips/NoteExcursionChips.vue'
import TripNoteCard from '@/components/trips/TripNoteCard.vue'
import { createAction } from '@/composables/shared/createAction'
import { setHeaderActions } from '@/composables/shared/useHeaderActions'
import { useOrchestrator } from '@/composables/shared/useOrchestrator'
import { useTripIdentity } from '@/composables/shared/useTripIdentity'
import { useTripFrame } from '@/composables/shared/useTripFrame'
import { useTripScreen } from '@/composables/shared/useTripScreen'
import { noteExcursion, noteThreads } from '@/domain/tripNotes'
import { t } from '@/i18n'
import { FAB_ANCHOR } from '@/lib/fabAnchors'
import { tripNotesPath } from '@/router/paths'
import { useTripStore } from '@/stores/tripStore'
import { CLIENT_ACTOR_PLACEHOLDER } from '@/sync/mutations'

const props = defineProps<{ tripId: string }>()

const orchestrator = useOrchestrator()
const tripStore = useTripStore()
const router = useRouter()

// ADR-033: notes travel the trip partition; „no notes" is only true of a
// partition that has arrived.
const { trip, loaded, ensure } = useTripScreen(props.tripId, orchestrator)
const {
  myUserId,
  nameOf,
  load: loadIdentity,
} = useTripIdentity(props.tripId, orchestrator.identity)

/**
 * Whether anybody else reads what is written here: an identity to tell
 * writers apart and another member of this trip. Not in Local Mode, not in
 * Single-User Mode, not on a trip nobody shares (G-8).
 */
const othersRead = computed(
  () => myUserId.value !== null && tripStore.getMembers(props.tripId).length > 1,
)

const threads = computed(() =>
  noteThreads(
    tripStore.getTripComments(props.tripId),
    tripStore.getNoteAcks(props.tripId),
    myUserId.value,
  ),
)

/** FR-7.15: what a thread may be about, and what each one is. */
const excursions = computed(() => tripStore.getExcursions(props.tripId))

function openThread(id: string) {
  void router.push(tripNotesPath(props.tripId, id))
}

// --- a new note ---

const composing = ref(false)
const draft = ref('')
const draftTitle = ref('')
const draftExcursion = ref<string | null>(null)

function closeComposer() {
  composing.value = false
  draft.value = ''
  draftTitle.value = ''
  draftExcursion.value = null
}

function add() {
  const body = draft.value.trim()
  if (!body) return
  const title = draftTitle.value.trim() || null
  orchestrator.comments.addComment(props.tripId, null, CLIENT_ACTOR_PLACEHOLDER, body, {
    title,
    excursionId: draftExcursion.value,
  })
  closeComposer()
}

onMounted(async () => {
  await ensure()
  await loadIdentity()
})

const frame = useTripFrame({
  title: () => t('notes.title'),
  meta: () => trip.value?.name,
  figure: (news) => (othersRead.value ? t('notes.newFigure', { n: news }) : null),
})

setHeaderActions(() => [
  createAction('m26-new', t('notes.newNote'), () => (composing.value = true)),
])
</script>

<template>
  <IonPage>
    <TripContent :frame="frame" class="notes-content" data-testid="m26-page">
      <template v-if="loaded">
        <InlineHint v-if="threads.length === 0" class="hint-wide" data-testid="m26-empty">
          {{ t('notes.empty') }}
        </InlineHint>

        <section class="threads" data-testid="m26-threads">
          <TripNoteCard
            :now="orchestrator.now()"
            v-for="thread in threads"
            :key="thread.root.id"
            :thread="thread"
            :excursion="noteExcursion(thread.root, excursions)"
            :name-of="nameOf"
            @open="openThread(thread.root.id)"
          />
        </section>
      </template>

      <CreateFab
        :anchor="FAB_ANCHOR.m26"
        testid="m26-fab"
        :label="t('notes.newNote')"
        @create="composing = true"
      />

      <SheetModal :is-open="composing" testid="m26-composer" @dismiss="closeComposer">
        <div class="sheet">
          <SheetHead
            :title="t('notes.newNote')"
            title-testid="m26-composer-title"
            close-testid="m26-composer-close"
            @close="closeComposer"
          />
          <IonInput
            v-model="draftTitle"
            class="title-field"
            :placeholder="t('notes.titlePlaceholder')"
            :aria-label="t('notes.titlePlaceholder')"
            data-testid="m26-title-input"
          />
          <IonTextarea
            v-model="draft"
            :placeholder="t('notes.addPlaceholder')"
            :aria-label="t('notes.addPlaceholder')"
            auto-grow
            :rows="3"
            data-testid="m26-input"
          />
          <NoteExcursionChips
            v-if="excursions.length > 0"
            v-model="draftExcursion"
            class="excursion-field"
            :excursions="excursions"
          />
          <!-- Who reads it, said before it is sent — and only where somebody
               else does. -->
          <p v-if="othersRead" class="share-hint">{{ t('notes.shareHint') }}</p>
          <div class="actions">
            <IonButton fill="clear" data-testid="m26-cancel" @click="closeComposer">
              {{ t('common.cancel') }}
            </IonButton>
            <IonButton shape="round" :disabled="!draft.trim()" data-testid="m26-add" @click="add">
              {{ t('notes.share') }}
            </IonButton>
          </div>
        </div>
      </SheetModal>
    </TripContent>
  </IonPage>
</template>

<style scoped>
.notes-content {
  --padding-top: 10px;
  /* Room for the FAB over the last card. */
  --padding-bottom: var(--jp-fab-clear);
}

.hint-wide {
  margin: 4px 18px 12px;
}

.sheet ion-input,
.sheet ion-textarea {
  --background: var(--jp-surface-sunken);
  --padding-start: 12px;
  --padding-end: 12px;
  margin-top: 10px;
  border-radius: var(--jp-r-md);
}

.excursion-field {
  margin-top: 10px;
}

.title-field {
  font-weight: var(--jp-weight-semibold);
}

.share-hint {
  margin: 8px 2px 0;
  color: var(--ct-subtext0);
  font-size: var(--jp-text-xs);
}

.actions {
  display: flex;
  justify-content: space-between;
  margin-top: 12px;
}
</style>
