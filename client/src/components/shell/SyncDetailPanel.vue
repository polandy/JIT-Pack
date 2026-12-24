<script setup lang="ts">
/**
 * G-2 / FR-19.6 — the sync detail in its sheet, with the facts it shows and
 * the acts it offers. The indicator opens it on every screen, through
 * `open()`.
 */
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'

import SheetModal from '@/components/global/SheetModal.vue'
import SyncDetailSheet from './SyncDetailSheet.vue'
import { ERROR_TOAST_DURATION_MS } from '@/composables/globalErrors'
import { presentToast } from '@/composables/shared/toast'
import { useDeviceBackup } from '@/composables/useDeviceBackup'
import type { useSyncOrchestrator } from '@/composables/useSyncOrchestrator'
import { sendableInBulk, useUnsentChanges } from '@/composables/useUnsentChanges'
import { t } from '@/i18n'
import { lastExportAt } from '@/local/exportReminder'
import { readStorageStatus, type StorageStatus } from '@/local/storageStatus'
import { onlineRows } from '@/lib/onlineRows'
import { capabilitiesOf, type ClientMode } from '@/mode'
import { applyUpdate, swUpdateApplying, swUpdateReady } from '@/pwa/register'
import { PATH, tripOpenPath, tripSubPath } from '@/router/paths'
import { useIdentityStore } from '@/stores/identityStore'
import { useTripStore } from '@/stores/tripStore'

/** How long a discard can be taken back. */
const DISCARD_UNDO_MS = 6000

const props = defineProps<{
  orchestrator: ReturnType<typeof useSyncOrchestrator>
  mode: ClientMode
  /** The open trip, or null. */
  tripId: string | null
  clock: () => number
}>()

const router = useRouter()
const identity = useIdentityStore()
const tripStore = useTripStore()
const { syncStatus } = props.orchestrator

/**
 * FR-4.9: who else is packing. `null` where the session has no accounts to
 * name — Local Mode, and Single-User Mode, whose one implicit user has nobody
 * to share a trip with (G-8).
 */
const online = computed(() =>
  capabilitiesOf(props.mode).presence && identity.myUserId !== null
    ? onlineRows(props.orchestrator.presence.getRoster(), identity.directory, tripStore.getTrip)
    : null,
)

const isOpen = ref(false)
const unsent = useUnsentChanges({
  outbox: props.orchestrator.outbox ?? null,
  syncStatus,
  now: props.clock,
  drainMaster: props.orchestrator.drainMaster,
  drainTrip: props.orchestrator.drainTrip,
  confirmDiscard,
})
const storage = ref<StorageStatus | null>(null)
const lastExport = ref<number | null>(null)
const detailNow = ref(0)

async function open() {
  // Read the facts when the sheet opens, not on a timer: they change rarely
  // and a stale storage figure is worse than a fresh one nobody looked at.
  detailNow.value = props.clock()
  // The names in the roster come from the directory; a device that has not
  // opened a screen needing it yet has none.
  if (capabilitiesOf(props.mode).profile) void identity.load(props.orchestrator.identity)
  lastExport.value = lastExportAt()
  // The storage figures before the sheet opens, not after: an auto-height sheet
  // is measured once at presentation, so a section that arrived a tick later
  // would grow past the box Ionic had sized and end up under the tab bar.
  storage.value = capabilitiesOf(props.mode).deviceBackup ? await readStorageStatus() : null
  void unsent.refresh() // not awaited: the sheet opens whatever the storage does
  isOpen.value = true
}

defineExpose({ open })

/** The sheet's last toast: there is at most one, so none lies over a standing Undo. */
let standingToast: Promise<HTMLIonToastElement | null> = Promise.resolve(null)

function showToast(...[options, beforePresent]: Parameters<typeof presentToast>): Promise<unknown> {
  const shown = standingToast.then(async (standing) => {
    // Dismissing an Undo toast carries its discard out: the button can no longer be reached.
    await standing?.dismiss()
    return presentToast(options, beforePresent)
  })
  standingToast = shown.catch(() => null)
  return shown
}

/** The undo is the toast's button, and its own dismissal is the only clock. */
function confirmDiscard(): Promise<boolean> {
  return new Promise((resolve, reject) => {
    showToast(
      {
        message: t('sync.detail.unsent.discarded'),
        duration: DISCARD_UNDO_MS,
        buttons: [{ text: t('sync.detail.unsent.undo'), role: 'undo' }],
        htmlAttributes: { 'data-testid': 'unsent-discard-toast' },
        cssClass: 'pack-toast',
      },
      (toast) => void toast.onDidDismiss().then(({ role }) => resolve(role !== 'undo')),
    ).catch(reject)
  })
}

async function resend(key: string) {
  const entry = unsent.entries.value.find((candidate) => candidate.key === key)
  let sent: number
  try {
    ;({ sent } = await unsent.resend([key]))
  } catch {
    if (entry) {
      const message = t('sync.detail.unsent.resendFailed', { subject: entry.subject })
      void showToast({ message, duration: ERROR_TOAST_DURATION_MS })
    }
    return
  }
  // The refusal's time is judged against the sheet's own clock.
  detailNow.value = props.clock()
  if (entry && sent === 1) {
    void showToast({ message: t('sync.detail.unsent.sent', { subject: entry.subject }) })
  }
}

async function resendAll() {
  const keys = unsent.entries.value.filter(sendableInBulk).map((entry) => entry.key)
  let result: { sent: number; left: number }
  try {
    result = await unsent.resend(keys)
  } catch {
    const message = t('sync.detail.unsent.resendAllFailed')
    void showToast({ message, duration: ERROR_TOAST_DURATION_MS })
    return
  }
  detailNow.value = props.clock()
  // Changes that only wait in the queue are neither: they count as pending.
  if (result.sent + result.left > 0) {
    void showToast({ message: t('sync.detail.unsent.sentAll', { ...result }) })
  }
}

async function copyAll() {
  const { ok, count } = await unsent.copyAll()
  void showToast(
    ok
      ? { message: t('sync.detail.unsent.copied', { n: count }) }
      : { message: t('sync.detail.unsent.copyFailed'), duration: ERROR_TOAST_DURATION_MS },
  )
}

function leaveFor(path: string) {
  isOpen.value = false
  router.push(path)
}

function openConflicts() {
  isOpen.value = false
  if (props.tripId) router.push(tripSubPath(props.tripId, 'conflicts'))
}

const { hasBackupContent, saveBackup: writeDeviceBackup, saveFullCopy } = useDeviceBackup()

/** FR-19.6's one-tap backup from the G-2 sheet; the file is the composable's. */
async function saveBackup() {
  const now = await writeDeviceBackup(props.clock())
  lastExport.value = now
  // The sheet's clock advances with the write it is describing.
  detailNow.value = now
}

/** A4's full copy from the G-2 sheet; only Local Mode renders the button. */
async function saveDeviceCopy() {
  const { local, now } = props.orchestrator
  if (local) await saveFullCopy(local, now())
}
</script>

<template>
  <SheetModal :is-open="isOpen" @dismiss="isOpen = false">
    <SyncDetailSheet
      :state="syncStatus.state.value"
      :pending-count="syncStatus.pendingCount.value"
      :queue-durable="syncStatus.queueDurable.value"
      :storage-durable="syncStatus.storageDurable.value"
      :parked-count="syncStatus.parkedCount.value"
      :unsent="unsent.entries.value"
      :unsent-reading="unsent.reading.value"
      :conflict-count="syncStatus.conflictCount.value"
      :live="syncStatus.live.value"
      :last-failure="syncStatus.lastFailure.value"
      :last-synced-at="syncStatus.lastSyncedAt.value"
      :online="online"
      :mode="mode"
      :can-open-conflicts="capabilitiesOf(mode).conflictInbox && tripId !== null"
      :storage="storage"
      :last-export-at="lastExport"
      :has-backup-content="hasBackupContent"
      :update-ready="swUpdateReady"
      :update-applying="swUpdateApplying"
      :now="detailNow"
      @close="isOpen = false"
      @conflicts="openConflicts"
      @master-conflicts="leaveFor(PATH.masterConflicts)"
      @backup="saveBackup"
      @full-copy="saveDeviceCopy"
      @apply-update="applyUpdate()"
      @open-trip="(id: string) => leaveFor(tripOpenPath(id))"
      @resend-unsent="resend"
      @discard-unsent="(key: string) => unsent.discard(key)"
      @resend-all-unsent="resendAll"
      @copy-unsent="copyAll"
    />
  </SheetModal>
</template>
