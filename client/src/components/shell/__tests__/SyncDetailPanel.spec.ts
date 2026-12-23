// @vitest-environment jsdom
/**
 * G-2 — what the sync sheet says after "send again".
 */
import { flushPromises, shallowMount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

import SyncDetailPanel from '../SyncDetailPanel.vue'
import SyncDetailSheet from '../SyncDetailSheet.vue'
import { fixedClock } from '@/__tests__/fixedClock'
import { ERROR_TOAST_DURATION_MS } from '@/composables/globalErrors'
import { useSyncStatus } from '@/composables/useSyncStatus'

const { presentToast, resend } = vi.hoisted(() => ({ presentToast: vi.fn(), resend: vi.fn() }))
vi.mock('@/composables/shared/toast', async (original) => ({ ...(await original()), presentToast }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/composables/useUnsentChanges', () => ({
  useUnsentChanges: () => ({
    entries: ref([
      { key: 'k1', subject: '“Tent”' },
      { key: 'k2', subject: '“Map”' },
    ]),
    reading: ref('complete'),
    refresh: vi.fn(),
    resend,
  }),
}))

function sheet() {
  const orchestrator = { syncStatus: useSyncStatus(fixedClock), outbox: null }
  return shallowMount(SyncDetailPanel, {
    props: { orchestrator: orchestrator as never, mode: 'local', tripId: null, clock: fixedClock },
    global: { stubs: { SheetModal: { template: '<div><slot /></div>' } } },
  }).getComponent(SyncDetailSheet)
}

describe('SyncDetailPanel, send again (G-2)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    presentToast.mockReset()
    resend.mockReset()
  })

  it('names each change that went, in the order of the answers', async () => {
    const answers = new Map<string, (result: { sent: number; left: number }) => void>()
    resend.mockImplementation(([key]: string[]) => new Promise((r) => answers.set(key!, r)))
    const panel = sheet()
    panel.vm.$emit('resendUnsent', 'k1')
    panel.vm.$emit('resendUnsent', 'k2')

    answers.get('k2')!({ sent: 1, left: 0 })
    await flushPromises()
    answers.get('k1')!({ sent: 1, left: 0 })
    await flushPromises()

    expect(presentToast.mock.calls.map(([toast]) => toast.message)).toEqual([
      '“Map” sent',
      '“Tent” sent',
    ])
  })

  it('says so when the device cannot read the change it should send', async () => {
    resend.mockRejectedValue(new Error('unreadable'))

    sheet().vm.$emit('resendUnsent', 'k1')
    await flushPromises()

    expect(presentToast).toHaveBeenCalledExactlyOnceWith({
      message: '“Tent” was not sent: this device could not read it. Try again.',
      duration: ERROR_TOAST_DURATION_MS,
    })
  })
})
