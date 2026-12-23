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

const { presentToast, resend, discard, deps } = vi.hoisted(() => ({
  presentToast: vi.fn(),
  resend: vi.fn(),
  discard: vi.fn(),
  deps: { confirmDiscard: undefined as undefined | (() => Promise<boolean>) },
}))
vi.mock('@/composables/shared/toast', async (original) => ({ ...(await original()), presentToast }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/composables/useUnsentChanges', () => ({
  useUnsentChanges: (given: { confirmDiscard: () => Promise<boolean> }) => ({
    ...((deps.confirmDiscard = given.confirmDiscard), {}),
    discard,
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

describe('SyncDetailPanel, discard (G-2)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    presentToast.mockReset()
    discard.mockReset()
  })

  it('passes a discard to the list', () => {
    sheet().vm.$emit('discardUnsent', 'k2')

    expect(discard).toHaveBeenCalledExactlyOnceWith('k2')
  })

  /** The toast as far as the panel uses it: its dismissal, ended by the case. */
  async function toastEndedBy(role: string | undefined) {
    presentToast.mockImplementation(
      (_options, beforePresent: (toast: { onDidDismiss(): Promise<unknown> }) => void) => {
        beforePresent({ onDidDismiss: () => Promise.resolve({ role }) })
        return Promise.resolve()
      },
    )
    sheet()
    return deps.confirmDiscard!()
  }

  it('goes on with a discard once the toast ran out', async () => {
    await expect(toastEndedBy('timeout')).resolves.toBe(true)

    expect(presentToast.mock.calls[0]![0]).toMatchObject({
      message: 'Change discarded',
      duration: 6000,
      buttons: [{ text: 'Undo', role: 'undo' }],
      htmlAttributes: { 'data-testid': 'unsent-discard-toast' },
      cssClass: 'pack-toast',
    })
  })

  it('dismisses the standing toast before the next one, carrying its discard out', async () => {
    const shown: string[] = []
    presentToast.mockImplementation(
      (_options, beforePresent: (toast: { onDidDismiss(): Promise<unknown> }) => void) => {
        const n = shown.filter((e) => e.startsWith('present')).length + 1
        let dismissed: (detail: { role?: string }) => void = () => {}
        beforePresent({ onDidDismiss: () => new Promise((resolve) => (dismissed = resolve)) })
        shown.push(`present ${n}`)
        return Promise.resolve({
          dismiss: () => {
            shown.push(`dismiss ${n}`)
            dismissed({})
            return Promise.resolve(true)
          },
        })
      },
    )
    sheet()

    const first = deps.confirmDiscard!()
    void deps.confirmDiscard!()

    await expect(first).resolves.toBe(true)
    await flushPromises()
    expect(shown).toEqual(['present 1', 'dismiss 1', 'present 2'])
  })

  it('takes a discard back on undo', async () => {
    await expect(toastEndedBy('undo')).resolves.toBe(false)
  })
})
