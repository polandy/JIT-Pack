/**
 * FR-19.6's one-tap backup: the whole device as one portable file.
 *
 * Lifted out of App.vue when M17 gained a second caller (FR-19.8's move):
 * one function behind both surfaces, because a second exporter is how the
 * server's copy drifted (ADR-025). Stamps the NFR-4.11 export time; the
 * caller decides what else to refresh with the timestamp it returns.
 */
import { toastController } from '@ionic/vue'
import { computed } from 'vue'

import { t } from '@/i18n'
import { saveText } from '@/lib/download'
import { backupFilename, buildBackup } from '@/local/backup'
import {
  DEVICE_COPY_MEDIA_TYPE,
  MAX_DEVICE_COPY_BYTES,
  decodeDeviceCopy,
  deviceCopyFilename,
  encodeDeviceCopy,
} from '@/local/deviceCopy'
import { markExported, markLocalWrite } from '@/local/exportReminder'
import type { DeviceContents, IndexedDBPersistence } from '@/local/persistence'
import { useMasterStore } from '@/stores/masterStore'
import { useTripStore } from '@/stores/tripStore'
import { useTripExport } from '@/composables/useTripExport'

/** How long the "saved as …" toast stays up. */
const BACKUP_TOAST_MS = 4000

/** The device backup: whether there is anything to write, and the write. */
export function useDeviceBackup() {
  const masterStore = useMasterStore()
  const tripStore = useTripStore()
  const { tripParts } = useTripExport()

  /** Whether a backup would contain anything (NFR-4.11). */
  const hasBackupContent = computed(
    () => masterStore.templateList.length > 0 || tripStore.tripList.length > 0,
  )

  /** Writes the file, stamps the export time and returns that time. */
  async function saveBackup(now: number): Promise<number> {
    const yaml = buildBackup({
      templates: masterStore.templateList.map((template) => ({
        template,
        items: masterStore.getTemplateItems(template.id),
      })),
      trips: tripStore.tripList.map((trip) => ({
        ...tripParts(trip),
        // FR-27.4: how the trip follows its groups travels with it, or a
        // restored device starts asking questions the user already answered.
        sources: tripStore.getTemplateSources(trip.id),
        generated: tripStore.getGeneratedPositions(trip.id),
        appliedChanges: tripStore.getAppliedChanges(trip.id),
      })),
      ...masterStore.portableResolvers(),
      template: (id) => masterStore.getTemplate(id),
      composition: masterStore.compositionSource(),
    })
    const filename = backupFilename(now)
    saveText(yaml, filename)
    markExported(now)
    await announce(t('sync.detail.backupSaved', { file: filename }))
    return now
  }

  /** A4: writes every stored row and file; no export stamp, since FR-19.8's move needs the YAML. */
  async function saveFullCopy(persistence: IndexedDBPersistence, now: number): Promise<void> {
    const filename = deviceCopyFilename(now)
    try {
      const contents = await persistence.dump()
      saveText(encodeDeviceCopy(contents, now), filename, DEVICE_COPY_MEDIA_TYPE)
    } catch (err) {
      console.warn('full copy not saved', err)
      await announce(t('sync.detail.fullCopyFailed'))
      return
    }
    await announce(t('sync.detail.backupSaved', { file: filename }))
  }

  return { hasBackupContent, saveBackup, saveFullCopy }
}

/** What a restore asks of the screen it runs on: a yes to replacing, a notice, the reload. */
export interface RestoreSteps {
  confirm(contents: DeviceContents): Promise<boolean>
  notice(message: string): Promise<void>
  reload(): void
}

/** A4: reads the chosen file as a full copy and, on a yes, replaces the device's contents and reloads. */
export async function restoreFullCopy(
  file: Blob,
  store: Pick<IndexedDBPersistence, 'replaceAll'>,
  steps: RestoreSteps,
  now: number,
): Promise<void> {
  if (file.size > MAX_DEVICE_COPY_BYTES) {
    await steps.notice(t('settings.restoreCopyRefused'))
    return
  }
  let contents: DeviceContents
  try {
    contents = decodeDeviceCopy(await file.text())
  } catch (err) {
    // An unreadable file is as unusable as a wrong one: either way nothing is replaced.
    console.warn('full copy refused', err)
    await steps.notice(t('settings.restoreCopyRefused'))
    return
  }
  if (!(await steps.confirm(contents))) return
  try {
    await store.replaceAll(contents)
  } catch (err) {
    console.warn('full copy not restored', err)
    await steps.notice(t('settings.restoreCopyFailed'))
    return
  }
  // FR-19.8: no YAML backup holds what was just restored.
  markLocalWrite(now)
  steps.reload()
}

async function announce(message: string): Promise<void> {
  const toast = await toastController.create({
    message,
    duration: BACKUP_TOAST_MS,
    position: 'top',
  })
  await toast.present()
}
