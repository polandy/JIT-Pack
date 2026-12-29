// @vitest-environment jsdom
/** G-25 — where the notice stands, what answers it, and where the focus goes. */
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'

import { createWhatsNew } from '@/composables/whatsNew'
import { PANEL_HOST_ID } from '@/lib/frameSlots'
import { loadSeenVersion, storeSeenVersion } from '@/local/whatsNewSeen'
import { PATH, tripPath } from '@/router/paths'
import WhatsNewNotice from '../WhatsNewNotice.vue'

const desktop = ref(true)
vi.mock('@/composables/shared/useDesktopLayout', () => ({ useDesktopLayout: () => desktop }))

const section = (version: string, titles: string[]) => {
  const points = titles.map((title) => `- **${title}.** A sentence. \`Trips\``).join('\n')
  return `## ${version}\n### de\n${points}\n### en\n${points}\n`
}
const text = [
  "# What's new",
  'languages: de, en',
  'since: 0.1.0',
  section('0.6.0', ['Six', 'Six b', 'Six c', 'Six d']),
  section('0.5.0', ['Five']),
].join('\n')

const blank = { template: '<div />' }

async function mountAt(
  path: string,
  props: { quiet?: boolean; covered?: boolean } = {},
  file = text,
) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:any(.*)*', component: blank }],
  })
  await router.push(path)
  const whatsNew = createWhatsNew({ version: 'v0.6.0', whatsNew: file }, () => null)
  const wrapper = mount(WhatsNewNotice, {
    props: { whatsNew, quiet: true, covered: false, ...props },
    global: { plugins: [router] },
    attachTo: document.body,
  })
  await flushPromises()
  const notice = () => wrapper.find('[data-testid="whats-new-notice"]')
  return {
    wrapper,
    router,
    notice,
    /** On screen, not only holding its slot. */
    stands: () => notice().exists() && notice().classes('shown'),
    spoken: () => wrapper.find('[data-testid="whats-new-spoken"]').text(),
    press: async (id: string) => {
      document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!.click()
      await flushPromises()
    },
    escape: async (target: EventTarget = document.body) => {
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      await flushPromises()
    },
  }
}

const panel = () => document.querySelector<HTMLElement>('[data-testid="whats-new-panel"]')

describe('WhatsNewNotice (G-25)', () => {
  let mounted: Awaited<ReturnType<typeof mountAt>> | null = null
  const at = async (...args: Parameters<typeof mountAt>) => (mounted = await mountAt(...args))

  beforeEach(() => {
    localStorage.clear()
    desktop.value = true
    document.body.innerHTML = `<div id="${PANEL_HOST_ID}"></div>`
    storeSeenVersion(null, '0.5.0')
  })
  afterEach(() => {
    mounted?.wrapper.unmount()
    mounted = null
    vi.useRealTimers()
  })

  it.each([PATH.dashboard, PATH.trips, PATH.templates, PATH.items])(
    'stands on the tab root %s, naming the version and its first point',
    async (path) => {
      const { stands, notice } = await at(path)
      expect(stands()).toBe(true)
      expect(notice().text()).toContain('New in version 0.6')
      expect(notice().text()).toContain('Six')
    },
  )

  it.each([tripPath('t1'), PATH.newTrip, PATH.settings, PATH.login])(
    'does not stand on %s, and waits for a tab root unanswered',
    async (path) => {
      const { notice, stands, router } = await at(path)
      expect(notice().exists()).toBe(false)
      expect(loadSeenVersion(null)).toBe('0.5.0')
      await router.push(PATH.dashboard)
      await flushPromises()
      expect(stands()).toBe(true)
    },
  )

  it('takes no slot while a banner of the frame speaks, until the next screen', async () => {
    const { wrapper, notice, stands, router } = await at(PATH.dashboard, { quiet: false })
    expect(notice().exists()).toBe(false)
    await wrapper.setProps({ quiet: true })
    expect(notice().exists()).toBe(false)
    await router.push(PATH.trips)
    await flushPromises()
    expect(stands()).toBe(true)
  })

  it('makes way for a banner that arrives, keeping its slot and staying unanswered', async () => {
    const { wrapper, notice, stands } = await at(PATH.dashboard)
    await wrapper.setProps({ quiet: false })
    expect(notice().exists()).toBe(true)
    expect(stands()).toBe(false)
    expect(notice().attributes('inert')).toBeDefined()
    await wrapper.setProps({ quiet: true })
    expect(stands()).toBe(true)
    expect(loadSeenVersion(null)).toBe('0.5.0')
  })

  it('is closed by one press, holds its slot until the screen is left, and does not come back', async () => {
    const { wrapper, press, notice, stands, router } = await at(PATH.dashboard)
    await press('whats-new-dismiss')
    expect(stands()).toBe(false)
    expect(notice().exists()).toBe(true)
    expect(loadSeenVersion(null)).toBe('0.6.0')
    expect(wrapper.emitted('focusHead')).toHaveLength(1)
    await router.push(PATH.trips)
    await flushPromises()
    expect(notice().exists()).toBe(false)
  })

  it('is closed by Escape, but not by one that belongs to a field', async () => {
    const { escape, stands } = await at(PATH.dashboard)
    const field = document.body.appendChild(document.createElement('input'))
    await escape(field)
    expect(stands()).toBe(true)
    await escape()
    expect(stands()).toBe(false)
    expect(loadSeenVersion(null)).toBe('0.6.0')
  })

  it('is announced once: after the start animation, and not again where it stands again', async () => {
    vi.useFakeTimers()
    const { wrapper, spoken } = await at(PATH.dashboard, { covered: true })
    const live = () => wrapper.find('[data-testid="whats-new-spoken"]').attributes('aria-live')
    await vi.runAllTimersAsync()
    expect(spoken()).toBe('')

    await wrapper.setProps({ covered: false })
    // The region is there, empty and live, before it is filled.
    expect([spoken(), live()]).toEqual(['', 'polite'])
    await vi.runAllTimersAsync()
    expect(spoken()).toBe('New in version 0.6. Six')

    await wrapper.setProps({ quiet: false })
    await wrapper.setProps({ quiet: true })
    expect([spoken(), live()]).toEqual(['New in version 0.6. Six', 'off'])
  })

  it('leaves an Escape under the start animation to the animation', async () => {
    const { escape, stands } = await at(PATH.dashboard, { covered: true })
    await escape()
    expect(stands()).toBe(true)
    expect(loadSeenVersion(null)).toBe('0.5.0')
  })

  it('opens its list in the pane, answered by the opening, with the focus in and back', async () => {
    const { wrapper, press, escape } = await at(PATH.dashboard)
    await press('whats-new-open')
    expect(loadSeenVersion(null)).toBe('0.6.0')
    expect(document.activeElement?.textContent?.trim()).toBe('What’s new')
    expect(panel()!.querySelectorAll('[data-testid="whats-new-point"]')).toHaveLength(3)
    expect(panel()!.textContent).toContain('Version 0.6')

    await press('whats-new-all')
    expect(panel()!.querySelectorAll('[data-testid="whats-new-point"]')).toHaveLength(5)
    expect(document.activeElement?.textContent?.trim()).toBe('What’s new')

    await escape()
    expect(panel()).toBeNull()
    expect(wrapper.emitted('focusHead')).toHaveLength(1)
  })

  it('opens the whole list from elsewhere and gives the focus back to what opened it', async () => {
    const { wrapper, press } = await at(PATH.settings)
    const row = document.body.appendChild(document.createElement('button'))
    ;(wrapper.vm as unknown as { openAll: (from: HTMLElement) => void }).openAll(row)
    await flushPromises()
    expect(panel()!.querySelectorAll('[data-testid="whats-new-point"]')).toHaveLength(5)
    expect(loadSeenVersion(null)).toBe('0.6.0')
    await press('whats-new-done')
    expect(panel()).toBeNull()
    expect(document.activeElement).toBe(row)
  })

  it('offers nothing further where the notice’s list is already the whole file', async () => {
    const short = [
      "# What's new",
      'languages: de, en',
      'since: 0.1.0',
      section('0.6.0', ['Six']),
    ].join('\n')
    const { press } = await at(PATH.dashboard, {}, short)
    await press('whats-new-open')
    expect(panel()!.querySelectorAll('[data-testid="whats-new-point"]')).toHaveLength(1)
    expect(panel()!.querySelector('[data-testid="whats-new-all"]')).toBeNull()
  })

  it('closes the list with the screen it was opened on', async () => {
    const { wrapper, press, router } = await at(PATH.dashboard)
    await press('whats-new-open')
    expect(panel()).not.toBeNull()
    await router.push(PATH.trips)
    await flushPromises()
    expect(panel()).toBeNull()
    expect(wrapper.emitted('focusHead')).toBeUndefined()
  })
})
