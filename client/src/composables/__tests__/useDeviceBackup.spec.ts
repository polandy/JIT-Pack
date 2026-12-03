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

const { useDeviceBackup } = await import('../useDeviceBackup')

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
