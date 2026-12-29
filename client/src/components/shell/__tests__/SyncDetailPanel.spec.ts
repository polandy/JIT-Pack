// @vitest-environment jsdom
/**
 * G-2 — what the sync sheet says after "send again".
 *
 * `presentToast` is recorded and then run for real, against a stand-in
 * `toastController`: the one-bottom-toast rule lives in the helper now, so
 * the cases that pin it (a standing Undo dismissed before the next toast,
 * carrying its discard out) go through the real chain rather than a copy
 * of it in the mock.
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

const { presentToast, resend, discard, copyAll, deps, ionic } = vi.hoisted(() => ({
  presentToast: vi.fn(),
  copyAll: vi.fn(),
  resend: vi.fn(),
  discard: vi.fn(),
  deps: {
    confirmDiscard: undefined as undefined | (() => Promise<boolean>),
    realPresentToast: undefined as
      undefined | typeof import('@/composables/shared/toast').presentToast,
  },
  ionic: {
    toasts: [] as Array<{
      options: Record<string, unknown>
      present: ReturnType<typeof vi.fn>
      dismiss: ReturnType<typeof vi.fn>
    }>,
  },
}))
vi.mock('@/composables/shared/toast', async (original) => {
  const mod = await original<typeof import('@/composables/shared/toast')>()
  deps.realPresentToast = mod.presentToast
  return { ...mod, presentToast }
})
vi.mock('@ionic/vue', async (original) => ({
  ...(await original<typeof import('@ionic/vue')>()),
  toastController: {
    create: async (options: Record<string, unknown>) => {
      const el = document.createElement('ion-toast')
      let fireDismiss: (detail: { role?: string }) => void = () => {}
      const dismissed = new Promise<{ role?: string }>((resolve) => (fireDismiss = resolve))
      const toast = {
        options,
        present: vi.fn(async () => {}),
        dismiss: vi.fn(async () => {
          fireDismiss({})
          return true
        }),
      }
      Object.assign(el, {
        present: toast.present,
        dismiss: toast.dismiss,
        onDidDismiss: () => dismissed,
      })
      ionic.toasts.push(toast)
      return el
    },
  },
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/composables/useUnsentChanges', async (original) => ({
  ...(await original()),
  useUnsentChanges: (given: { confirmDiscard: () => Promise<boolean> }) => ({
    ...((deps.confirmDiscard = given.confirmDiscard), {}),
    discard,
    entries: ref([
      { key: 'k1', subject: '“Tent”', rawReason: 'x', outlook: { kind: 'ok' } },
      { key: 'k2', subject: '“Map”', rawReason: 'x', outlook: { kind: 'ok' } },
      { key: 'k3', subject: '“Cup”', rawReason: 'x', outlook: { kind: 'never' } },
    ]),
    copyAll,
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

/** Forgets the calls, then records and runs the real helper again. */
function resetPresentToast(): void {
  presentToast.mockReset()
  presentToast.mockImplementation((options, beforePresent) =>
    deps.realPresentToast!(options, beforePresent),
  )
}

/** Where in the run a spy first fired — the one-toast rule is an order, not a count. */
function callOrder(fn: unknown): number {
  return (fn as ReturnType<typeof vi.fn>).mock.invocationCallOrder[0]!
}

beforeEach(() => {
  ionic.toasts.length = 0
})

describe('SyncDetailPanel, send again (G-2)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    resetPresentToast()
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
    resetPresentToast()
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
    sheet()

    const first = deps.confirmDiscard!()
    void deps.confirmDiscard!()

    await expect(first).resolves.toBe(true)
    await flushPromises()

    const [one, two] = ionic.toasts
    expect(ionic.toasts).toHaveLength(2)
    expect(two!.dismiss).not.toHaveBeenCalled()
    expect(one!.dismiss).toHaveBeenCalledOnce()
    expect(two!.present).toHaveBeenCalledOnce()
    expect(callOrder(one!.present)).toBeLessThan(callOrder(one!.dismiss))
    expect(callOrder(one!.dismiss)).toBeLessThan(callOrder(two!.present))
  })

  it('takes a discard back on undo', async () => {
    await expect(toastEndedBy('undo')).resolves.toBe(false)
  })
})

describe('SyncDetailPanel, all at once (G-2)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    resetPresentToast()
    resend.mockReset()
    copyAll.mockReset()
  })

  const messages = () => presentToast.mock.calls.map(([toast]) => toast.message)

  async function after(event: 'copyUnsent' | 'resendAllUnsent') {
    sheet().vm.$emit(event)
    await flushPromises()
  }

  it.each([
    [{ ok: true, count: 1 }, '1 entry copied'],
    [{ ok: true, count: 2 }, '2 entries copied'],
    [
      { ok: false, count: 2 },
      'Could not copy — the list shows everything but the server’s own words',
    ],
  ])('says what became of the copy %o', async (result, message) => {
    copyAll.mockResolvedValue(result)

    await after('copyUnsent')

    expect(messages()).toEqual([message])
  })

  it('sends every sendable change at once and says how many went', async () => {
    resend.mockResolvedValue({ sent: 1, left: 1 })

    await after('resendAllUnsent')

    expect(resend).toHaveBeenCalledExactlyOnceWith(['k1', 'k2'])
    expect(messages()).toEqual(['1 sent, 1 not sent'])
  })

  it('says nothing where the changes only wait in the queue', async () => {
    resend.mockResolvedValue({ sent: 0, left: 0 })

    await after('resendAllUnsent')

    expect(resend).toHaveBeenCalledOnce()
    expect(presentToast).not.toHaveBeenCalled()
  })

  it('says so when the device cannot read the changes it should send', async () => {
    resend.mockRejectedValue(new Error('unreadable'))

    await after('resendAllUnsent')

    expect(messages()).toEqual([
      'Nothing was sent: this device could not read the changes. Try again.',
    ])
  })

  // A toast over a standing Undo would hide the button while its time runs.
  it('dismisses a standing Undo toast, carrying its discard out, before the next toast', async () => {
    resend.mockResolvedValue({ sent: 1, left: 0 })
    const panel = sheet()
    const discarded = deps.confirmDiscard!()

    panel.vm.$emit('resendUnsent', 'k1')

    await expect(discarded).resolves.toBe(true)
    await flushPromises()

    const [undoToast, sentToast] = ionic.toasts
    expect(ionic.toasts).toHaveLength(2)
    expect(sentToast!.dismiss).not.toHaveBeenCalled()
    expect(undoToast!.options.message).toBe('Change discarded')
    expect(sentToast!.options.message).toBe('“Tent” sent')
    expect(undoToast!.dismiss).toHaveBeenCalledOnce()
    expect(callOrder(undoToast!.present)).toBeLessThan(callOrder(undoToast!.dismiss))
    expect(callOrder(undoToast!.dismiss)).toBeLessThan(callOrder(sentToast!.present))
  })
})
