// @vitest-environment jsdom
/** FR-19.10: saving the full copy names the file it wrote, and says so when the device's store cannot be read. */
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { installHarness } from '@/__tests__/harness'
import { t } from '@/i18n'
import type { DeviceContents, IndexedDBPersistence } from '@/local/persistence'

const toasts: string[] = []
const saved: string[] = []
let failSave = false

vi.mock('@ionic/vue', () => ({
  toastController: {
    create: async (o: { message: string }) => {
      toasts.push(o.message)
      return { present: async () => {} }
    },
  },
}))
vi.mock('@/lib/download', () => ({
  saveText: (_text: string, filename: string) => {
    if (failSave) throw new Error('out of memory')
    saved.push(filename)
  },
}))

const { restoreFullCopy, useDeviceBackup } = await import('../useDeviceBackup')
const { MAX_DEVICE_COPY_BYTES, encodeDeviceCopy } = await import('@/local/deviceCopy')
const { backupCoversDevice, lastExportAt, lastLocalWriteAt, markExported, markLocalWrite } =
  await import('@/local/exportReminder')

const NOW = Date.UTC(2026, 11, 3, 9)

function store(dump: () => Promise<DeviceContents>): IndexedDBPersistence {
  return { dump } as unknown as IndexedDBPersistence
}

beforeEach(() => {
  installHarness()
  toasts.length = 0
  saved.length = 0
  failSave = false
})

describe('saving the full copy (FR-19.10)', () => {
  it('writes the dated file and names it', async () => {
    await useDeviceBackup().saveFullCopy(
      store(async () => ({ rows: [], files: [] })),
      NOW,
    )

    expect(saved).toEqual(['jitpack-device-2026-12-03.json'])
    expect(toasts).toEqual([
      t('sync.detail.backupSaved', { file: 'jitpack-device-2026-12-03.json' }),
    ])
  })

  it('says the copy failed, and writes nothing, when the store cannot be read', async () => {
    await useDeviceBackup().saveFullCopy(
      store(() => Promise.reject(new Error('QuotaExceededError'))),
      NOW,
    )

    expect(saved).toEqual([])
    expect(toasts).toEqual([t('sync.detail.fullCopyFailed')])
  })

  it('says the copy failed when the file cannot be written', async () => {
    failSave = true

    await useDeviceBackup().saveFullCopy(
      store(async () => ({ rows: [], files: [] })),
      NOW,
    )

    expect(toasts).toEqual([t('sync.detail.fullCopyFailed')])
  })
})

describe('restoring a full copy (FR-19.10)', () => {
  const COPY: DeviceContents = {
    rows: [{ table: 'items', id: 'i1', row: { name: 'Helm' } }],
    files: [],
  }

  function steps(answer: boolean) {
    const said: string[] = []
    let reloaded = false
    return {
      said,
      reloaded: () => reloaded,
      steps: {
        confirm: async () => answer,
        notice: async (message: string) => void said.push(message),
        reload: () => (reloaded = true),
      },
    }
  }

  function file(text: string) {
    return new Blob([text])
  }

  it('refuses a file larger than any full copy without reading it', async () => {
    const replaceAll = vi.fn(async () => {})
    const text = vi.fn(async () => encodeDeviceCopy(COPY, NOW))
    const s = steps(true)

    await restoreFullCopy(
      { size: MAX_DEVICE_COPY_BYTES + 1, text } as unknown as Blob,
      { replaceAll },
      s.steps,
      NOW,
    )

    expect(text).not.toHaveBeenCalled()
    expect(replaceAll).not.toHaveBeenCalled()
    expect(s.said).toEqual([t('settings.restoreCopyRefused')])
  })

  it('replaces the device and reloads on a yes', async () => {
    const replaceAll = vi.fn(async () => {})
    const s = steps(true)

    await restoreFullCopy(file(encodeDeviceCopy(COPY, NOW)), { replaceAll }, s.steps, NOW)

    expect(replaceAll).toHaveBeenCalledWith(COPY)
    expect(s.reloaded()).toBe(true)
  })

  it('leaves the device without a covering backup, so the move to a server asks for one (FR-19.8)', async () => {
    markLocalWrite(NOW - 2)
    markExported(NOW - 1)

    await restoreFullCopy(
      file(encodeDeviceCopy(COPY, NOW)),
      { replaceAll: async () => {} },
      steps(true).steps,
      NOW,
    )

    expect(backupCoversDevice(lastExportAt(), lastLocalWriteAt())).toBe(false)
  })

  it('leaves the backup covering a device it did not replace', async () => {
    markLocalWrite(NOW - 2)
    markExported(NOW - 1)

    await restoreFullCopy(
      file(encodeDeviceCopy(COPY, NOW)),
      { replaceAll: () => Promise.reject(new Error('QuotaExceededError')) },
      steps(true).steps,
      NOW,
    )

    expect(backupCoversDevice(lastExportAt(), lastLocalWriteAt())).toBe(true)
  })

  it('changes nothing on a no', async () => {
    const replaceAll = vi.fn(async () => {})
    const s = steps(false)

    await restoreFullCopy(file(encodeDeviceCopy(COPY, NOW)), { replaceAll }, s.steps, NOW)

    expect(replaceAll).not.toHaveBeenCalled()
    expect(s.reloaded()).toBe(false)
  })

  it('says nothing was replaced, and does not reload, when the device refuses the copy', async () => {
    const s = steps(true)

    await restoreFullCopy(
      file(encodeDeviceCopy(COPY, NOW)),
      { replaceAll: () => Promise.reject(new Error('QuotaExceededError')) },
      s.steps,
      NOW,
    )

    expect(s.said).toEqual([t('settings.restoreCopyFailed')])
    expect(s.reloaded()).toBe(false)
  })

  it('refuses a file that is not a full copy, or cannot be read, before asking', async () => {
    const replaceAll = vi.fn(async () => {})
    const unreadable = { text: () => Promise.reject(new Error('NotReadableError')) } as Blob
    const s = steps(true)

    await restoreFullCopy(file('{}'), { replaceAll }, s.steps, NOW)
    await restoreFullCopy(unreadable, { replaceAll }, s.steps, NOW)

    expect(s.said).toEqual([t('settings.restoreCopyRefused'), t('settings.restoreCopyRefused')])
    expect(replaceAll).not.toHaveBeenCalled()
  })
})
