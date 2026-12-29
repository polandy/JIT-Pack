// @vitest-environment jsdom
/**
 * M17's connection block (FR-19.9).
 *
 * A component test for the reason the API-token block beside it is one: what
 * matters most is which modes the block appears in, and Local Mode and
 * Single-User Mode are reachable in no Playwright project. The defect it
 * guards is the opposite of a broken button — a `clearTokens` called from no
 * view at all, which leaves a device with a token its instance no longer
 * accepts repairable only through the browser's website data.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { ref } from 'vue'
import { setActivePinia, createPinia } from 'pinia'

import SettingsPage from '../SettingsPage.vue'

import { identityStub } from '@/composables/shared/__tests__/identityStub'
import { ORCHESTRATOR } from '@/composables/shared/useOrchestrator'

vi.mock('@/composables/shared/useHeaderTitle', () => ({ setHeaderTitle: vi.fn() }))
vi.mock('@/composables/shared/useHeaderActions', () => ({ setHeaderActions: vi.fn() }))
vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {}, params: {} }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}))
/** What happened, in the order it happened: the server is told while there is still a token to tell it with. */
const order = vi.hoisted(() => [] as string[])
const releasePush = vi.hoisted(() => vi.fn())
vi.mock('@/notifications/push', () => ({
  releasePush,
  pushSupported: () => false,
  pushRegistered: () => Promise.resolve(false),
  registerPush: vi.fn(),
  unregisterPush: vi.fn(),
}))

/** Server Mode with and without an OIDC session is one mock away. */
const session = vi.hoisted(() => ({
  value: { access_token: 'a' } as { access_token: string } | null,
}))
vi.mock('@/auth/tokens', () => ({ loadTokens: () => session.value }))

/** The answer the confirmation gives, decided per case. */
const confirmed = vi.hoisted(() => ({ value: true }))
const confirmAction = vi.hoisted(() => vi.fn())
vi.mock('@/composables/shared/confirm', () => ({
  confirmAction: (options: unknown) => {
    confirmAction(options)
    return Promise.resolve(confirmed.value)
  },
  confirmDestructive: () => Promise.resolve(confirmed.value),
}))

const endSession = vi.hoisted(() => vi.fn())
vi.mock('@/auth/refresh', () => ({ endSession }))

const resetConnection = vi.hoisted(() => vi.fn())
vi.mock('@/mode', async (original) => ({
  ...(await original<typeof import('@/mode')>()),
  resetConnection,
}))

const orchestratorFake = {
  identity: {
    ...identityStub(),
    fetchMe: vi.fn(() => Promise.resolve({ user_id: 'u1', display_name: 'Andy' })),
    downloadExport: vi.fn(),
    createAPIToken: vi.fn(),
  },
  // The NFR-4.11 reminder reads this, never the real clock.
  now: () => new Date('2026-07-08T12:00:00').getTime(),
  notifications: {
    fetchNotificationPrefs: vi.fn(() =>
      Promise.resolve({ delegation: true, mention: true, task: false, lock_taken: true }),
    ),
    saveNotificationPrefs: vi.fn(),
    pushApi: { unregisterSubscription: vi.fn() },
  },
  drainAll: vi.fn(() => Promise.resolve()),
  today: () => '2026-12-24',
  syncStatus: { pendingCount: ref(0) },
}

function mountSettings() {
  return mount(SettingsPage, {
    global: {
      provide: { [ORCHESTRATOR]: orchestratorFake },
      stubs: { AvatarCropModal: true },
    },
  })
}

const SECTION = '[data-testid="settings-section-connection"]'
const LOGOUT = '[data-testid="settings-logout"]'
const RESET = '[data-testid="settings-reset-connection"]'

describe('M17 connection (FR-19.9)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    session.value = { access_token: 'a' }
    confirmed.value = true
    endSession.mockReset()
    resetConnection.mockReset()
    order.length = 0
    endSession.mockImplementation(() => order.push('session ended'))
    resetConnection.mockImplementation(() => order.push('connection reset'))
    releasePush.mockReset()
    releasePush.mockImplementation(async () => {
      await Promise.resolve()
      order.push('push released')
    })
    confirmAction.mockReset()
    orchestratorFake.syncStatus.pendingCount.value = 0
    localStorage.setItem('jitpack_mode', 'server')
    localStorage.setItem('jitpack_server_url', 'https://jitpack.example.com')
  })

  afterEach(() => {
    localStorage.clear()
  })

  it('names the instance this device is connected to', async () => {
    const w = mountSettings()
    await flushPromises()

    expect(w.get('[data-testid="settings-server-url"]').text()).toBe('https://jitpack.example.com')
  })

  it('offers both ways off the device with an OIDC session', async () => {
    const w = mountSettings()
    await flushPromises()

    expect(w.find(SECTION).exists()).toBe(true)
    expect(w.find(LOGOUT).exists()).toBe(true)
    expect(w.find(RESET).exists()).toBe(true)
  })

  it('offers no logout in Single-User Mode, where there is no session to end', async () => {
    session.value = null
    const w = mountSettings()
    await flushPromises()

    expect(w.find(LOGOUT).exists()).toBe(false)
    // The positive signal: the block itself is there, so the absence above is
    // the rule and not a section that failed to render.
    expect(w.find(RESET).exists()).toBe(true)
  })

  it('offers neither in Local Mode, which has no connection (G-8)', async () => {
    localStorage.setItem('jitpack_mode', 'local')
    const w = mountSettings()
    await flushPromises()

    expect(w.find(SECTION).exists()).toBe(false)
    // Positive signal: the Local Mode half of the screen did render.
    expect(w.find('[data-testid="settings-move-card"]').exists()).toBe(true)
  })

  it('ends the session once the logout is confirmed', async () => {
    const w = mountSettings()
    await flushPromises()

    await w.get(LOGOUT).trigger('click')
    await flushPromises()

    expect(endSession).toHaveBeenCalledOnce()
  })

  it("takes this device off the account's push before the session ends (NFR-4.6)", async () => {
    const w = mountSettings()
    await flushPromises()

    await w.get(LOGOUT).trigger('click')
    await flushPromises()

    expect(releasePush).toHaveBeenCalledExactlyOnceWith(orchestratorFake.notifications.pushApi)
    expect(order).toEqual(['push released', 'session ended'])
  })

  it("takes this device off the account's push before the connection is reset (NFR-4.6)", async () => {
    const w = mountSettings()
    await flushPromises()

    await w.get(RESET).trigger('click')
    await flushPromises()

    expect(releasePush).toHaveBeenCalledExactlyOnceWith(orchestratorFake.notifications.pushApi)
    expect(order).toEqual(['push released', 'connection reset'])
  })

  it.each([
    ['logout', LOGOUT],
    ['reset', RESET],
  ])(
    'takes no second tap while a confirmed %s waits for push to stop (NFR-4.6)',
    async (_, tapped) => {
      let released = () => {}
      releasePush.mockImplementation(() => new Promise<void>((resolve) => (released = resolve)))
      const wrapper = mountSettings()
      await flushPromises()
      const disabled = () =>
        [LOGOUT, RESET].map(
          (button) => (wrapper.find(button).element as HTMLIonButtonElement).disabled === true,
        )
      expect(disabled()).toEqual([false, false])

      await wrapper.find(tapped).trigger('click')
      await flushPromises()
      expect(disabled()).toEqual([true, true])

      released()
      await flushPromises()
      expect(disabled()).toEqual([false, false])
    },
  )

  it('ends nothing when the logout is declined', async () => {
    confirmed.value = false
    const w = mountSettings()
    await flushPromises()

    await w.get(LOGOUT).trigger('click')
    await flushPromises()

    expect(endSession).not.toHaveBeenCalled()
  })

  it('says how many changes are still waiting before logging out with them (C2)', async () => {
    orchestratorFake.syncStatus.pendingCount.value = 3
    const w = mountSettings()
    await flushPromises()

    await w.get(LOGOUT).trigger('click')
    await flushPromises()

    expect(confirmAction).toHaveBeenCalledWith(
      expect.objectContaining({
        message:
          '3 changes on this device have not been sent yet. They are sent when this account logs in again; another account logging in here sets them aside instead.',
      }),
    )
  })

  it('keeps the plain question when nothing is waiting', async () => {
    const w = mountSettings()
    await flushPromises()

    await w.get(LOGOUT).trigger('click')
    await flushPromises()

    expect(confirmAction).toHaveBeenCalledWith(
      expect.objectContaining({ testid: 'settings-logout-confirm' }),
    )
    expect(confirmAction.mock.calls[0]![0].message).toMatch(
      /^This device returns to the login screen/,
    )
  })

  it('forgets the connection once the reset is confirmed', async () => {
    const w = mountSettings()
    await flushPromises()

    await w.get(RESET).trigger('click')
    await flushPromises()

    expect(resetConnection).toHaveBeenCalledOnce()
  })

  it('forgets nothing when the reset is declined', async () => {
    confirmed.value = false
    const w = mountSettings()
    await flushPromises()

    await w.get(RESET).trigger('click')
    await flushPromises()

    expect(resetConnection).not.toHaveBeenCalled()
  })
})
