// @vitest-environment jsdom
/**
 * M17's notification section follows the language choice (NFR-4.12).
 *
 * A component test rather than e2e, and the reason is the gating: the full
 * section exists only on a multi-user instance (`mode === 'server'` *and* an
 * OIDC session, FR-17.3/FR-19.3; Single-User shows only FR-7.11's row), and
 * neither Playwright project reaches that — `local` has no server and
 * `single` has no tokens. So the one section of the
 * screen that carried its labels in a **module-level constant**, the exact
 * shape that made the nav anchors unreachable by a language switch, is
 * covered here or nowhere.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { setActivePinia, createPinia } from 'pinia'

import { passedTo } from '@/__tests__/ionInput'
import { identityStub } from '@/composables/shared/__tests__/identityStub'
import SettingsPage from '../SettingsPage.vue'
import { LOCALE_STORAGE_KEY, setLocale } from '@/i18n'
import { ORCHESTRATOR } from '@/composables/shared/useOrchestrator'
import DateField from '@/components/global/DateField.vue'
import { defaultTravelers } from '@/composables/useDefaultTravelers'

vi.mock('@/composables/shared/useHeaderTitle', () => ({ setHeaderTitle: vi.fn() }))
vi.mock('@/composables/shared/useHeaderActions', () => ({ setHeaderActions: vi.fn() }))
vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {}, params: {} }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}))
// A session is what makes the section a multi-user one; none is Single-User.
const session = vi.hoisted(() => ({ on: true }))
vi.mock('@/auth/tokens', () => ({
  loadTokens: () => (session.on ? { access_token: 'a' } : null),
}))
// A5: German is fetched when chosen; this switch makes that fetch fail.
const localeFetch = vi.hoisted(() => ({ fails: false }))
vi.mock('@/i18n', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/i18n')>()
  return {
    ...real,
    setLocale: (next: Parameters<typeof real.setLocale>[0]) =>
      localeFetch.fails ? Promise.reject(new Error('offline')) : real.setLocale(next),
  }
})
vi.mock('@/notifications/push', () => ({
  pushSupported: () => false,
  pushRegistered: () => Promise.resolve(false),
  registerPush: vi.fn(),
  unregisterPush: vi.fn(),
}))

const orchestratorFake = {
  identity: {
    ...identityStub(),
    downloadExport: vi.fn(),
  },
  // The NFR-4.11 reminder reads this, never the real clock.
  now: () => new Date('2026-07-08T12:00:00').getTime(),
  notifications: {
    fetchNotificationPrefs: vi.fn(() =>
      Promise.resolve({
        delegation: true,
        mention: true,
        task: false,
        lock_taken: true,
        note: true,
        note_reply: true,
        task_due: true,
        shopping_due: true,
        excursion_due: true,
        idea: true,
        idea_comment: true,
        idea_shortlisted: true,
      }),
    ),
    saveNotificationPrefs: vi.fn(),
  },
  drainAll: vi.fn(() => Promise.resolve()),
  today: () => '2026-12-24',
}

function mountSettings() {
  return mount(SettingsPage, {
    global: {
      provide: { [ORCHESTRATOR]: orchestratorFake },
      stubs: { AvatarCropModal: true },
    },
  })
}

describe('M17 notification preferences (NFR-4.12)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.setItem('jitpack_mode', 'server')
  })

  afterEach(() => {
    localStorage.removeItem('jitpack_mode')
    localStorage.removeItem(LOCALE_STORAGE_KEY)
    setLocale('en')
  })

  it('renders the row labels in English by default', async () => {
    // The positive signal: without it, "the German word is there" would pass
    // on a build that rendered neither.
    const wrapper = mountSettings()
    await vi.waitFor(() => expect(wrapper.text()).toContain('Delegations'))

    expect(wrapper.text()).toContain('An item was handed to you to pack')
    expect(wrapper.text()).toContain('Mentions')
    expect(wrapper.text()).toContain('Tasks')
    // FR-5.7's kind is a row like any other: switching it off has to stop
    // the notification at the source, which needs a toggle to switch.
    expect(wrapper.text()).toContain('Items taken over')
    // FR-7.9's kind, the fifth.
    expect(wrapper.text()).toContain('Trip notes')
    // FR-7.11's reminder, the sixth — the one no person sets off.
    expect(wrapper.text()).toContain('Tasks due')
    // FR-7.13's kind, its own switch: new codes without the discussion.
    expect(wrapper.text()).toContain('Replies to notes')
    expect(wrapper.find('[data-testid="settings-pref-note_reply"]').exists()).toBe(true)
    // FR-29.8: the planner's three kinds, each its own switch.
    expect(wrapper.text()).toContain('New ideas')
    expect(wrapper.text()).toContain('Comments on ideas')
    for (const kind of ['idea', 'idea_comment', 'idea_shortlisted']) {
      expect(wrapper.find(`[data-testid="settings-pref-${kind}"]`).exists()).toBe(true)
    }
  })

  it('renders them in German once the language is German', async () => {
    setLocale('de')
    const wrapper = mountSettings()
    await vi.waitFor(() => expect(wrapper.text()).toContain('Übergaben'))

    expect(wrapper.text()).toContain('Ein Packelement wurde dir zum Packen übergeben')
    expect(wrapper.text()).toContain('Erwähnungen')
    expect(wrapper.text()).toContain('Aufgaben')
    expect(wrapper.text()).toContain('Übernommene Artikel')
    expect(wrapper.text()).toContain('Reisenotizen')
    expect(wrapper.text()).toContain('Fällige Aufgaben')
    expect(wrapper.text()).toContain('Neue Ideen')
    expect(wrapper.text()).toContain('Kommentare zu Ideen')
    // And the English is gone rather than merely joined by the German.
    expect(wrapper.text()).not.toContain('Delegations')
  })
})

describe('M17 language choice (A5)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    localStorage.removeItem(LOCALE_STORAGE_KEY)
    localeFetch.fails = false
  })

  it('keeps the language it had when the chosen catalogue cannot be fetched', async () => {
    localeFetch.fails = true
    const wrapper = mountSettings()
    const select = wrapper.find('[data-testid="settings-language"]')
    expect((select.element as HTMLIonSelectElement).value).toBe('en')

    select.element.dispatchEvent(new CustomEvent('ionChange', { detail: { value: 'de' } }))
    await flushPromises()

    expect((select.element as HTMLIonSelectElement).value).toBe('en')
  })
})

/*
 * FR-7.11: a Single-User server sends one kind — the due-task reminder,
 * which is nobody's act — so its M17 carries that row and the push toggle,
 * and nothing that needs a second person.
 */
describe('M17 notifications on a Single-User server (FR-7.11)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.setItem('jitpack_mode', 'server')
    session.on = false
  })

  afterEach(() => {
    localStorage.removeItem('jitpack_mode')
    session.on = true
  })

  it('offers the reminders and the push, and nothing a second person would set off', async () => {
    const wrapper = mountSettings()
    await flushPromises()

    expect(wrapper.find('[data-testid="settings-section-notifications"]').exists()).toBe(true)
    const rows = wrapper
      .findAll('[data-testid^="settings-pref-"]')
      .map((r) => r.attributes('data-testid'))
    // FR-7.11 and FR-30.10: the two kinds nobody sets off.
    expect(rows).toEqual([
      'settings-pref-task_due',
      'settings-pref-shopping_due',
      'settings-pref-excursion_due',
    ])
    expect(wrapper.find('[data-testid="settings-push"]').exists()).toBe(true)
  })

  it('offers nothing in Local Mode, which has no server to send anything', async () => {
    localStorage.setItem('jitpack_mode', 'local')
    const wrapper = mountSettings()
    await flushPromises()

    expect(wrapper.find('[data-testid="settings-section-notifications"]').exists()).toBe(false)
  })
})

describe('M17 profile with an OIDC session (FR-17.13)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.setItem('jitpack_mode', 'server')
  })

  afterEach(() => {
    localStorage.removeItem('jitpack_mode')
    setLocale('en')
  })

  it('offers the picture control, because no identity provider supplies a picture', async () => {
    const wrapper = mountSettings()
    await flushPromises()

    expect(wrapper.find('.avatar-upload').exists()).toBe(true)
    expect(wrapper.find('.avatar-upload input[type="file"]').exists()).toBe(true)
  })

  it('leaves the display name read-only, because that one is IdP-sourced', async () => {
    const wrapper = mountSettings()
    await flushPromises()

    // Asserted through the component's prop, not a DOM attribute: Ionic does
    // not reflect a bound boolean onto the element, so `attributes('readonly')`
    // reads undefined whether the binding is true or false and would pass
    // against an editable field.
    const nameInput = wrapper
      .findAllComponents({ name: 'IonInput' })
      .find((c) => c.attributes('data-testid') === 'settings-name-input')
    expect(passedTo(nameInput, 'readonly')).toBe(true)
    expect(wrapper.find('[data-testid="settings-name-save"]').exists()).toBe(false)
  })

  it('says which half the provider owns, rather than claiming the whole profile', async () => {
    const wrapper = mountSettings()
    await flushPromises()

    const note = wrapper.find('[data-testid="settings-name-managed"]')
    expect(note.exists()).toBe(true)
    expect(note.text()).toContain('display name')
    // Not "Profile is managed by your identity provider": the picture is
    // editable here.
    expect(note.text()).not.toMatch(/^Profile is managed/)
  })

  it('says it in German too, and says the same thing', async () => {
    setLocale('de')
    const wrapper = mountSettings()
    await flushPromises()

    const note = wrapper.find('[data-testid="settings-name-managed"]')
    // Both halves, because a catalogue entry that only carries the first
    // sentence would leave the German screen claiming the provider owns the
    // picture as well.
    expect(note.text()).toContain('Anzeigename')
    expect(note.text()).toContain('Bild')
    // Not merely joined by the German — the English must be gone.
    expect(note.text()).not.toContain('identity provider')
  })
})

/**
 * FR-19.8 / G-8 — the move off Local Mode is offered in Local Mode and
 * nowhere else. The e2e projects cannot render the absence (`local` has no
 * Server Mode M17 and `single` no Local Mode one), so it lives here.
 */
describe('M17 leaving Local Mode (FR-19.8)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    localStorage.clear()
    setLocale('en')
  })

  it('offers the three-step move in Local Mode', async () => {
    localStorage.setItem('jitpack_mode', 'local')
    const wrapper = mountSettings()
    await flushPromises()

    expect(wrapper.find('[data-testid="settings-move-card"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Move to a server')
  })

  it('offers nothing of the kind on a server client', async () => {
    localStorage.setItem('jitpack_mode', 'server')
    const wrapper = mountSettings()
    await flushPromises()

    expect(wrapper.find('[data-testid="settings-move-card"]').exists()).toBe(false)
  })
})

describe('M17 document expiry date of a default traveller (FR-2.5c)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.setItem('jitpack_mode', 'local')
    defaultTravelers().set(['Mia', 'Jonas'])
  })

  afterEach(() => {
    localStorage.removeItem('jitpack_mode')
    defaultTravelers().set([])
  })

  const field = '[data-testid="traveler-document-Jonas"]'

  it('offers to add a date where there is none, and shows it once picked', async () => {
    const wrapper = mountSettings()
    await flushPromises()
    expect(wrapper.get(field).text()).toBe('Add document expiry date')

    await wrapper.get(field).trigger('click')
    wrapper.findComponent(DateField).vm.$emit('update', '2027-07-18')
    await flushPromises()

    expect(wrapper.get(field).text()).toBe('Document valid until 18 Jul 2027')
    expect(wrapper.get(field).attributes('aria-label')).toBe(
      'Jonas: Document valid until 18 Jul 2027',
    )
    expect(defaultTravelers().entries.value[1]?.documentValidUntil).toBe('2027-07-18')
    expect(defaultTravelers().entries.value[0]?.documentValidUntil).toBeUndefined()
  })

  it('takes the date away again when the field answers with none', async () => {
    defaultTravelers().setDocumentDate(1, '2027-07-18')
    const wrapper = mountSettings()
    await flushPromises()

    await wrapper.get(field).trigger('click')
    wrapper.findComponent(DateField).vm.$emit('update', '')
    await flushPromises()

    expect(wrapper.get(field).text()).toBe('Add document expiry date')
  })
})

describe('M17 default travellers from the accounts (FR-2.5a)', () => {
  const ME = { user_id: 'u1', display_name: 'Andy' }
  const BOB = { user_id: 'u2', display_name: 'Bob' }

  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.setItem('jitpack_mode', 'server')
    defaultTravelers().set([])
    orchestratorFake.identity.fetchUsers = vi.fn(async () => [ME, BOB])
  })

  afterEach(() => {
    localStorage.removeItem('jitpack_mode')
    orchestratorFake.identity.fetchUsers = vi.fn(async () => [])
  })

  it('adds the picked account as a default, stored with its id', async () => {
    const wrapper = mountSettings()
    await flushPromises()

    await wrapper.get('[data-testid="default-traveler-user"]').trigger('ionChange', {
      detail: { value: 'u2' },
    })

    expect(defaultTravelers().entries.value).toEqual([{ name: 'Bob', userId: 'u2' }])
    expect(wrapper.text()).toContain('Linked account')
  })

  it('stops offering an account once it is a default', async () => {
    defaultTravelers().add('Bob', 'u2')
    const wrapper = mountSettings()
    await flushPromises()

    const offered = wrapper
      .get('[data-testid="default-traveler-user"]')
      .findAll('ion-select-option')
      .map((o) => o.text())
    expect(offered).toEqual(['Andy'])
  })

  it('offers no picker when nobody is left to pick', async () => {
    orchestratorFake.identity.fetchUsers = vi.fn(async () => [ME])
    defaultTravelers().add('Andy', 'u1')
    const wrapper = mountSettings()
    await flushPromises()

    expect(wrapper.find('[data-testid="default-traveler-user"]').exists()).toBe(false)
  })

  it('offers no picker without a session, where there are no accounts (G-8)', async () => {
    localStorage.removeItem('jitpack_mode')
    const wrapper = mountSettings()
    await flushPromises()

    expect(wrapper.find('[data-testid="default-traveler-user"]').exists()).toBe(false)
  })
})
