// @vitest-environment jsdom
/**
 * M2's FR-27.4 chip: one chip for what a trip *took over* from its groups and
 * what is still *waiting* on it, and the sheet it opens (UX-20). A running
 * trip carries it too — only a past trip is frozen.
 *
 * A component test rather than e2e for the chip's *rules*: which trips may
 * carry it, how its two counts are worded, what the sheet lists and in which
 * order, and that each entry is worded from its structured detail. The
 * reachable flow — edit a group, see the chip appear — is E2E-M8-09; the row's
 * height at 412 px is E2E-M2-36.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { setActivePinia, createPinia } from 'pinia'

import TripListPage from '../TripListPage.vue'
import { useTripStore } from '@/stores/tripStore'
import { TABLE } from '@/api/tables'
import { DEFAULT_LOCALE, setLocale, t } from '@/i18n'
import { LONG_PRESS_MS } from '@/composables/shared/useLongPress'
import type { AppliedChange } from '@/types/domain'

import { identityStub } from '@/composables/shared/__tests__/identityStub'
import { masterDataStub } from '@/composables/__tests__/masterDataStub'
import { ORCHESTRATOR } from '@/composables/shared/useOrchestrator'
import { chooseMode } from '@/mode'
import { OPEN_SYNC_DETAIL } from '@/composables/syncDetail'
import { tripClosingPath, tripOpenPath, tripStartingPath, tripSubPath } from '@/router/paths'

vi.mock('@/composables/shared/useHeaderTitle', () => ({ setHeaderTitle: vi.fn() }))
vi.mock('@/composables/shared/useHeaderActions', () => ({ setHeaderActions: vi.fn() }))
// M2 opens on the *active* segment, so each test names the one it needs the
// way M18 does — through `?status=`. Mutable rather than fixed: the frozen
// case has to render an active trip's row and find no chip on it, and a test
// that simply filtered the row away would pass against a chip with no rule
// at all.
let segment = 'planned'

const { pushed, sheets } = vi.hoisted(() => ({
  pushed: [] as string[],
  sheets: [] as {
    header?: string
    buttons: SheetButton[]
    leave: () => void
    dismiss: () => void
  }[],
}))

vi.mock('vue-router', () => ({
  useRoute: () => ({
    get query() {
      return { status: segment }
    },
    params: {},
  }),
  useRouter: () => ({ push: (path: string) => pushed.push(path), replace: vi.fn() }),
}))

/**
 * What the row menu was asked to render, and a seam to close it with — the
 * AppHeader spec's shape. The sheet is an Ionic overlay whose DOM jsdom is
 * not where to assert; what the row owes is the *list*, and that a tap while
 * the sheet is up does not also open the trip. `leave` starts the sheet's
 * leave animation and `dismiss` is the sheet gone, both in the test's hand
 * rather than on a clock.
 */
interface SheetButton {
  text: string
  role?: string
  htmlAttributes?: Record<string, string>
  handler?: () => void
}

vi.mock('@ionic/vue', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('@ionic/vue')
  return {
    ...actual,
    actionSheetController: {
      create: async (opts: { header?: string; buttons: SheetButton[] }) => {
        let leave = () => {}
        let gone = () => {}
        const leaving = new Promise<void>((resolve) => (leave = resolve))
        const left = new Promise<void>((resolve) => (gone = resolve))
        const dismiss = () => {
          leave()
          gone()
        }
        sheets.push({ header: opts.header, buttons: opts.buttons, leave, dismiss })
        return {
          present: async () => {},
          onWillDismiss: () => leaving.then(() => ({})),
          onDidDismiss: () => left.then(() => ({})),
        }
      },
    },
  }
})

const { saveText, presentToast } = vi.hoisted(() => ({ saveText: vi.fn(), presentToast: vi.fn() }))
vi.mock('@/lib/download', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('@/lib/download')),
  saveText,
}))
vi.mock('@/composables/shared/toast', () => ({ presentToast }))

const master = masterDataStub()

/** The day the hero is read on — the third of a 5–19 October trip. */
const HERO_TODAY = '2026-10-07'

const orchestratorFake = {
  identity: {
    ...identityStub(),
    fetchMe: vi.fn(() => Promise.resolve(null)),
  },
  tripLifecycle: {
    activateTrip: vi.fn(),
    archiveTrip: vi.fn(),
    deleteTrip: vi.fn(),
  },
  drainAll: vi.fn(() => Promise.resolve()),
  groupRefresh: {
    refreshProposals: { value: {} as Record<string, unknown> },
  },
  // ADR-033: whether a trip's own rows are on this device, and the request
  // that fetches them. The set is what a test decides.
  loadedTrips: new Set<string>(),
  tripDataLoaded: vi.fn((tripId: string) => orchestratorFake.loadedTrips.has(tripId)),
  // FR-2.8: whether the trip list itself is on the device. Default true, so
  // the cases above see a settled list; the FR-2.8 block drives it.
  ...master,
  ensureTripData: vi.fn(() => Promise.resolve()),
  // The hero's phase and day counter read the day (FR-7.10); a fixed one,
  // never the real clock.
  today: vi.fn(() => HERO_TODAY),
  now: vi.fn(() => new Date(`${HERO_TODAY}T12:00:00`).getTime()),
}

function seedTrip(status: string, extra: Record<string, unknown> = {}, id = 't1') {
  const trips = useTripStore()
  trips.applyChange({
    seq: 0,
    table: TABLE.trips,
    id,
    deleted: false,
    row: { name: 'Samedan', year: 2026, status, ...extra },
  })
  return trips
}

function logEntry(extra: Partial<AppliedChange> = {}) {
  return {
    seq: 0,
    table: TABLE.tripAppliedChanges,
    id: extra.id ?? 'log-1',
    deleted: false,
    row: {
      trip_id: 't1',
      source_template_id: 'g1',
      source_template_name: 'Makro Fotografie',
      kind: 'added',
      item_name: 'Stativ',
      detail: null,
      created_at: '2026-08-18T10:00:00Z',
      ...extra,
    },
  }
}

/** n distinct log rows, for a record longer than any row could carry. */
function manyEntries(n: number) {
  return Array.from({ length: n }, (_, i) =>
    logEntry({ id: `log-${i}`, item_name: `Artikel ${i}` } as never),
  )
}

function mountPage() {
  return mount(TripListPage, {
    global: { provide: { [ORCHESTRATOR]: orchestratorFake } },
  })
}

enableAutoUnmount(afterEach)

beforeEach(() => {
  // jsdom has no matchMedia; „no" is the phone-width layout the segment cases assume.
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }) as unknown as typeof window.matchMedia
  segment = 'planned'
  pushed.length = 0
  sheets.length = 0
  orchestratorFake.groupRefresh.refreshProposals.value = {}
  orchestratorFake.loadedTrips = new Set<string>()
  master.masterLoaded.value = true
  setActivePinia(createPinia())
  vi.clearAllMocks()
  localStorage.clear()
  setLocale(DEFAULT_LOCALE)
})

/*
 * The sheet's chrome is Ionic's modal, which jsdom cannot present; the stub
 * keeps what the page relies on — the body while open, and `dismiss` once it
 * is closed, which is when „Zur Reise" navigates.
 */
const SheetModalStub = defineComponent({
  props: { isOpen: Boolean, testid: { type: String, default: undefined } },
  emits: ['dismiss'],
  watch: {
    isOpen(open: boolean) {
      if (!open) this.$emit('dismiss')
    },
  },
  template: '<div v-if="isOpen" :data-testid="testid"><slot /></div>',
})

function mountWithSheet() {
  return mount(TripListPage, {
    global: {
      provide: { [ORCHESTRATOR]: orchestratorFake },
      stubs: { SheetModal: SheetModalStub },
    },
  })
}

function proposal(log: Record<string, unknown>[], add = log.length) {
  return {
    add: Array.from({ length: add }, () => ({})),
    update: [],
    remove: [],
    ledgerUpsert: [],
    ledgerDelete: [],
    log,
  }
}

const STIRNLAMPE = {
  kind: 'added',
  item_name: 'Stirnlampe',
  source_template_name: 'Makro Fotografie',
  detail: null,
}

describe('TripListPage — the FR-27.4 changes chip (UX-20)', () => {
  it('counts what a planned trip took over from its groups', async () => {
    setLocale('de')
    const trips = seedTrip('planning')
    trips.applyChanges([logEntry(), logEntry({ id: 'log-2', item_name: 'Fernauslöser' })])

    const wrapper = mountPage()

    const chip = wrapper.find('button[data-testid="m2-changes-chip-Samedan"]')
    expect(chip.text()).toBe('⟳ 2 Änderungen übernommen')
  })

  it('names both counts on one chip when a trip took changes over and has one waiting', async () => {
    setLocale('de')
    const trips = seedTrip('planning')
    trips.applyChanges(manyEntries(11))
    orchestratorFake.groupRefresh.refreshProposals.value = { t1: proposal([STIRNLAMPE]) }

    const wrapper = mountPage()

    const chips = wrapper.findAll('[data-testid^="m2-changes-chip-"]')
    expect(chips).toHaveLength(1)
    expect(chips[0]!.text().replace(/\s+/g, ' ')).toBe('⟳ 12 Änderungen · 1 offen')
    // Nothing of the log stands in the row any more, however long it is.
    expect(wrapper.find('[data-testid="trip-row-Samedan"]').text()).not.toContain('Artikel')
  })

  it('says what is waiting when nothing was taken over yet', async () => {
    setLocale('de')
    seedTrip('planning')
    orchestratorFake.groupRefresh.refreshProposals.value = {
      t1: proposal([STIRNLAMPE, { ...STIRNLAMPE, item_name: 'Kabel' }, STIRNLAMPE]),
    }

    const wrapper = mountPage()

    expect(wrapper.find('[data-testid="m2-changes-chip-Samedan"]').text()).toBe(
      '⟳ 3 Änderungen offen',
    )
  })

  it('counts what is open in the lines its sheet names, as the record is counted', async () => {
    // One row whose quantity and preparation both change is one update but
    // two lines on M4's card and in the sheet; the chip counts the lines, the
    // unit the taken-over half is counted in, so its sum adds like with like.
    setLocale('de')
    const trips = seedTrip('planning')
    trips.applyChanges([logEntry()])
    const quantity = {
      ...STIRNLAMPE,
      kind: 'changed',
      detail: { field: 'quantity', from: 1, to: 2 },
    }
    const tasks = { ...STIRNLAMPE, kind: 'changed', detail: { field: 'tasks', from: 0, to: 1 } }
    orchestratorFake.groupRefresh.refreshProposals.value = {
      t1: { ...proposal([quantity, tasks], 0), update: [{}] },
    }
    const wrapper = mountWithSheet()

    const chip = wrapper.find('[data-testid="m2-changes-chip-Samedan"]')
    expect(chip.text().replace(/\s+/g, ' ')).toBe('⟳ 3 Änderungen · 2 offen')
    await chip.trigger('click')
    expect(wrapper.find('[data-testid="m2-changes-open"]').text()).toContain('Offen · 2')
  })

  it('appears on a running trip too — departure no longer freezes it', async () => {
    // Departure does not mean frozen; only a past trip is.
    segment = 'active'
    const trips = seedTrip('active')
    trips.applyChanges([logEntry()])

    const wrapper = mountPage()

    // The running trip is the hero rather than a row (FR-21.15), and the
    // chip comes with it: the trip a person is packing is where the
    // question „what changed under me" is asked most.
    expect(wrapper.find('[data-testid="trip-hero-Samedan"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="trip-row-Samedan"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="m2-changes-chip-Samedan"]').exists()).toBe(true)
  })

  it('stays away when the plan only moves the ledger — that is nothing to answer', async () => {
    seedTrip('planning')
    orchestratorFake.groupRefresh.refreshProposals.value = {
      t1: { ...proposal([], 0), ledgerUpsert: [{ id: 'l1' }] },
    }

    const wrapper = mountPage()

    expect(wrapper.find('[data-testid="trip-row-Samedan"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="m2-changes-chip-Samedan"]').exists()).toBe(false)
  })

  it('says nothing about a trip with no record and no proposal on this device', async () => {
    seedTrip('planning')

    const wrapper = mountPage()

    expect(wrapper.find('[data-testid="trip-row-Samedan"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="m2-changes-chip-Samedan"]').exists()).toBe(false)
  })
})

describe('TripListPage — the FR-27.4 changes sheet (UX-20)', () => {
  it('opens on the chip without opening the trip, the open change first', async () => {
    setLocale('de')
    const trips = seedTrip('planning')
    trips.applyChanges([logEntry()])
    orchestratorFake.groupRefresh.refreshProposals.value = { t1: proposal([STIRNLAMPE]) }
    const wrapper = mountWithSheet()
    expect(wrapper.find('[data-testid="m2-changes-sheet"]').exists()).toBe(false)

    await wrapper.find('[data-testid="m2-changes-chip-Samedan"]').trigger('click')

    const sheet = wrapper.find('[data-testid="m2-changes-sheet"]')
    expect(sheet.text()).toContain('Samedan')
    expect(wrapper.find('[data-testid="m2-changes-open"]').text()).toContain(
      '„Makro Fotografie“: Stirnlampe kommt dazu',
    )
    const applied = wrapper.find('[data-testid="m2-changes-applied"]')
    expect(applied.text()).toContain('Stativ')
    expect(applied.text()).toContain(t('trips.appliedFrozen'))
    expect(sheet.text().indexOf('Stirnlampe')).toBeLessThan(sheet.text().indexOf('Stativ'))
    expect(pushed).toHaveLength(0)
  })

  it('lists every change however many, since the row no longer carries them', async () => {
    const trips = seedTrip('planning')
    trips.applyChanges(manyEntries(11))
    const wrapper = mountWithSheet()

    await wrapper.find('[data-testid="m2-changes-chip-Samedan"]').trigger('click')

    const applied = wrapper.find('[data-testid="m2-changes-applied"]')
    expect(applied.findAll('p')).toHaveLength(12) // eleven changes plus the frozen note
    // Nothing waits, so there is nothing to go and answer.
    expect(wrapper.find('[data-testid="m2-changes-open"]').exists()).toBe(false)
  })

  it('words a quantity change from its structured detail, not from a stored sentence', async () => {
    const trips = seedTrip('planning')
    trips.applyChanges([
      logEntry({
        kind: 'changed',
        detail: JSON.stringify({ field: 'quantity', from: 2, to: 4 }),
      } as never),
    ])
    const wrapper = mountWithSheet()

    await wrapper.find('[data-testid="m2-changes-chip-Samedan"]').trigger('click')

    const text = wrapper.find('[data-testid="m2-changes-applied"]').text()
    expect(text).toContain('2')
    expect(text).toContain('4')
  })

  it('opens from the hero’s chip too — the running trip carries the same sheet', async () => {
    segment = 'active'
    const trips = seedTrip('active')
    trips.applyChanges([logEntry()])
    const wrapper = mountWithSheet()

    await wrapper.find('[data-testid="m2-changes-chip-Samedan"]').trigger('click')

    expect(wrapper.find('[data-testid="m2-changes-applied"]').text()).toContain('Stativ')
    expect(pushed).toHaveLength(0)
  })

  it('leads to the trip from the open change, once the sheet is gone', async () => {
    seedTrip('planning')
    orchestratorFake.groupRefresh.refreshProposals.value = { t1: proposal([STIRNLAMPE]) }
    const wrapper = mountWithSheet()
    await wrapper.find('[data-testid="m2-changes-chip-Samedan"]').trigger('click')

    await wrapper.find('[data-testid="m2-changes-go"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="m2-changes-sheet"]').exists()).toBe(false)
    expect(pushed).toEqual([tripOpenPath('t1')])
  })
})

describe('TripListPage — a planned row is name, dates, chip (UX-20)', () => {
  it('draws no ring for a planned trip and puts its count on the dates line', async () => {
    seedTrip('planning')
    orchestratorFake.loadedTrips = new Set(['t1'])

    const wrapper = mountPage()

    const row = wrapper.find('[data-testid="trip-row-Samedan"]')
    expect(row.find('.progress-ring').exists()).toBe(false)
    const when = row.find('[data-testid="trip-when"]')
    const summary = row.find('[data-testid="trip-item-summary"]')
    expect(summary.element.parentElement).toBe(when.element.parentElement)
  })

  it('keeps the ring on a trip that is not planned', async () => {
    segment = 'archived'
    seedTrip('archived')

    const wrapper = mountPage()

    const row = wrapper.find('[data-testid="trip-row-Samedan"]')
    expect(row.find('.progress-ring').exists()).toBe(true)
  })
})

/**
 * M2's row menu: a hold or a right-click opens the trip's actions as a
 * sheet, the way M4 and M7 do. *Which*
 * actions a status earns is `tripRowActions`' table in the domain spec; what
 * is asserted here is the wiring — the gesture reaches the sheet, the sheet
 * reaches the orchestrator, and the tap that ends a hold does not also open
 * the trip.
 */
describe('TripListPage — the row menu (hold / right-click)', () => {
  function labels(sheet: { buttons: SheetButton[] }): string[] {
    return sheet.buttons.map((b) => b.text)
  }

  function button(label: string): SheetButton {
    const found = sheets[0]!.buttons.find((b) => b.text === label)
    if (!found) throw new Error(`no „${label}" in ${labels(sheets[0]!).join(', ')}`)
    return found
  }

  it('opens on a right-click, headed by the trip, with the step its status earns', async () => {
    seedTrip('planning')
    const page = mountPage()

    await page.find('[data-testid="trip-row-Samedan"]').trigger('contextmenu')
    await flushPromises()

    expect(sheets).toHaveLength(1)
    expect(sheets[0]!.header).toBe('Samedan')
    expect(labels(sheets[0]!)).toEqual([
      t('tripEdit.title'),
      t('trips.actionExport'),
      t('trips.actionStart'),
      t('trips.actionDelete'),
      t('common.cancel'),
    ])
  })

  it('opens on a hold too — the touch entry, through the same timer as M7', async () => {
    vi.useFakeTimers()
    try {
      seedTrip('planning')
      const page = mountPage()
      const row = page.find('[data-testid="trip-row-Samedan"]')

      await row.trigger('pointerdown')
      expect(sheets).toHaveLength(0)
      vi.advanceTimersByTime(LONG_PRESS_MS)
      await flushPromises()

      expect(sheets).toHaveLength(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('offers the finish step on a running row, which opens the closing pass rather than archiving (FR-9.3)', async () => {
    segment = 'active'
    // Two running trips: the one departing first is lifted into the hero, so
    // the other one stays a row with a menu of its own.
    seedTrip('active', { start_date: '2026-11-02' })
    seedTrip('active', { name: 'Elba', start_date: '2026-09-20' }, 't2')
    const page = mountPage()

    await page.find('[data-testid="trip-row-Samedan"]').trigger('contextmenu')
    await flushPromises()
    button(t('trips.actionArchive')).handler!()

    // The pass is what archives, so nothing is archived from here.
    expect(pushed).toContain(tripClosingPath('t1'))
    expect(orchestratorFake.tripLifecycle.archiveTrip).not.toHaveBeenCalled()
    expect(labels(sheets[0]!)).not.toContain(t('trips.actionStart'))
  })

  it('starting a trip whose packing is finished asks the orchestrator to activate it', async () => {
    seedTrip('planning', { packing_closed_at: '2026-09-28T20:00:00Z' })
    const page = mountPage()

    await page.find('[data-testid="trip-row-Samedan"]').trigger('contextmenu')
    await flushPromises()
    button(t('trips.actionStart')).handler!()

    expect(orchestratorFake.tripLifecycle.activateTrip).toHaveBeenCalledWith('t1')
    expect(pushed).not.toContain(tripStartingPath('t1'))
  })

  // FR-7.16: with the packing still open the start asks first, on the list.
  it('starting a trip whose packing is open asks on the packing list instead', async () => {
    seedTrip('planning')
    const page = mountPage()

    await page.find('[data-testid="trip-row-Samedan"]').trigger('contextmenu')
    await flushPromises()
    button(t('trips.actionStart')).handler!()

    expect(pushed).toContain(tripStartingPath('t1'))
    expect(orchestratorFake.tripLifecycle.activateTrip).not.toHaveBeenCalled()
  })

  it('offers clone from the archive, and marks delete as the destructive entry, last (G-14)', async () => {
    segment = 'archived'
    seedTrip('archived')
    const page = mountPage()

    await page.find('[data-testid="trip-row-Samedan"]').trigger('contextmenu')
    await flushPromises()
    button(t('trips.actionClone')).handler!()

    expect(pushed).toEqual(['/trips/t1/clone'])
    expect(button(t('trips.actionDelete')).role).toBe('destructive')
    expect(labels(sheets[0]!).slice(-2)).toEqual([t('trips.actionDelete'), t('common.cancel')])
    expect(button(t('common.cancel')).role).toBe('cancel')
  })

  it('ignores a tap while the menu is up, and opens the trip once it is gone', async () => {
    seedTrip('planning')
    const page = mountPage()
    const row = page.find('[data-testid="trip-row-Samedan"]')

    await row.trigger('contextmenu')
    await flushPromises()
    await row.trigger('click')
    expect(pushed).toEqual([])

    sheets[0]!.dismiss()
    await flushPromises()
    await row.trigger('click')

    expect(pushed).toEqual(['/trips/t1/open'])
  })

  it('opens a new menu while the last one is still leaving', async () => {
    // E2E-M2-05 on a slow runner: the delete confirm was cancelled before the
    // menu that led to it had finished its leave animation, and the next
    // right-click opened nothing.
    seedTrip('planning')
    const page = mountPage()
    const row = page.find('[data-testid="trip-row-Samedan"]')

    await row.trigger('contextmenu')
    await flushPromises()
    sheets[0]!.leave()
    await flushPromises()
    await row.trigger('contextmenu')
    await flushPromises()

    expect(sheets).toHaveLength(2)

    // The first one going away leaves the second in charge: taps still wait,
    // and a third request is still one too many.
    sheets[0]!.dismiss()
    await flushPromises()
    await row.trigger('click')
    await row.trigger('contextmenu')
    await flushPromises()
    expect(pushed).toEqual([])
    expect(sheets).toHaveLength(2)

    sheets[1]!.dismiss()
    await flushPromises()
    await row.trigger('click')
    expect(pushed).toEqual(['/trips/t1/open'])
  })

  it('opens one menu for a touch hold, which fires the timer and contextmenu both', async () => {
    seedTrip('planning')
    const page = mountPage()
    const row = page.find('[data-testid="trip-row-Samedan"]')

    await row.trigger('contextmenu')
    await row.trigger('contextmenu')
    await flushPromises()

    expect(sheets).toHaveLength(1)
  })
})

/**
 * ADR-033: `trip_items` live in the trip's own partition, so a trip this
 * device has never opened has nothing to sum. The sum of nothing —
 * `0/0 gepackt`, ring at 0 % — reads as "you packed nothing" for a trip that
 * was fully packed years ago.
 */
describe('TripListPage — a trip whose own rows are not here yet', () => {
  it('says the items are still coming instead of claiming there are none', () => {
    seedTrip('archived')
    segment = 'archived'

    const wrapper = mountPage()

    const summary = wrapper.find('[data-testid="trip-item-summary"]')
    expect(summary.text()).toBe(t('trips.itemsUnknown'))
    // The positive half: the sum of nothing is *not* there.
    expect(summary.text()).not.toContain('0/0')
  })

  it('leaves the ring unfilled and unlabelled rather than showing 0 %', () => {
    seedTrip('archived')
    segment = 'archived'

    const wrapper = mountPage()

    expect(wrapper.find('.ring-fg').attributes('stroke-dasharray')).toBe('0 100')
    expect(wrapper.find('.ring-text').text()).not.toContain('%')
  })

  it('shows the real numbers once the rows are here', () => {
    const trips = seedTrip('archived')
    segment = 'archived'
    orchestratorFake.loadedTrips.add('t1')
    trips.applyChange({
      seq: 1,
      table: TABLE.tripItems,
      id: 'ti-1',
      deleted: false,
      row: { trip_id: 't1', name: 'Zelt', quantity: 2, packed_count: 2, state: 'packed' },
    })

    const wrapper = mountPage()

    expect(wrapper.find('[data-testid="trip-item-summary"]').text()).toContain('2')
    expect(wrapper.find('.ring-fg').attributes('stroke-dasharray')).toBe('100 100')
    expect(wrapper.find('.ring-text').text()).toContain('100%')
  })

  it('asks for a row it is showing — jsdom has no observer, so every row counts as shown', () => {
    seedTrip('archived')
    segment = 'archived'

    mountPage()

    expect(orchestratorFake.ensureTripData).toHaveBeenCalledWith('t1')
  })

  it('does not ask again for a trip whose rows it already has', () => {
    seedTrip('archived')
    segment = 'archived'
    orchestratorFake.loadedTrips.add('t1')

    mountPage()

    // The guard is in `ensureTripData`, and the screen still calls it — what
    // matters is that a loaded trip costs no request, which its own unit
    // asserts. Here: the screen does not decide to skip the call, so a trip
    // that becomes stale later can still be refreshed.
    expect(orchestratorFake.ensureTripData).toHaveBeenCalledWith('t1')
  })
})

/**
 * FR-2.8 — the opening segment is derived from what the list holds. The pure
 * walk is `openingFilter`'s own unit; what is tested here is the wiring the
 * screen owes it: the settled guard, the `?status=` precedence, and the
 * counts on the segment buttons.
 */
describe('TripListPage — the opening segment (FR-2.8)', () => {
  /** A second trip beside `seedTrip`'s, so a walk has somewhere to walk to. */
  function seedAlso(id: string, name: string, status: string) {
    useTripStore().applyChange({
      seq: 0,
      table: TABLE.trips,
      id,
      deleted: false,
      row: { name, year: 2026, status },
    })
  }

  function countOf(wrapper: ReturnType<typeof mountPage>, name: string): string | null {
    const button = wrapper.find(`[data-testid="trips-filter-${name}"]`)
    const count = button.find('.segment-count')
    return count.exists() ? count.text() : null
  }

  beforeEach(() => {
    // No caller naming a segment: this is the ordinary opening of the tab.
    segment = ''
  })

  it('leaves an empty Active for the planned trip', async () => {
    seedTrip('planning')

    const wrapper = mountPage()
    await flushPromises()

    expect(wrapper.find('[data-testid="trip-row-Samedan"]').exists()).toBe(true)
  })

  it('falls through to the archive when nothing is active or planned', async () => {
    seedTrip('archived')

    const wrapper = mountPage()
    await flushPromises()

    expect(wrapper.find('[data-testid="trip-row-Samedan"]').exists()).toBe(true)
  })

  it('stays on Active, with its own empty state, when there is no trip at all', async () => {
    const wrapper = mountPage()
    await flushPromises()

    expect(wrapper.text()).toContain(t('trips.emptyActive'))
  })

  it('honours a caller that names an empty segment', async () => {
    // M18's restore and M15's migration land where their own result is, even
    // when that is nowhere — being shown somebody else's trips instead would
    // read as "your import went in there".
    segment = 'active'
    seedTrip('archived')

    const wrapper = mountPage()
    await flushPromises()

    expect(wrapper.text()).toContain(t('trips.emptyActive'))
    expect(wrapper.find('[data-testid="trip-row-Samedan"]').exists()).toBe(false)
  })

  it('does not decide on a list that has not arrived, and decides once it has', async () => {
    // The sharpest edge in the FR: zeros read off an unpulled list are not
    // zeros. Without the guard this lands on the archive on every cold start
    // and stays there, because the walk decides on entry only.
    master.masterLoaded.value = false
    seedTrip('archived')

    const wrapper = mountPage()
    await flushPromises()

    expect(wrapper.find('[data-testid="trip-row-Samedan"]').exists()).toBe(false)
    expect(countOf(wrapper, 'archived')).toBeNull()

    // The same entry, now settled: the deferred decision is what fires here,
    // which is also what proves the assertion above was not simply empty.
    master.masterLoaded.value = true
    await flushPromises()

    expect(wrapper.find('[data-testid="trip-row-Samedan"]').exists()).toBe(true)
    expect(countOf(wrapper, 'archived')).toBe('(1)')
  })

  it('says the list is loading rather than claiming it is empty (ADR-033, G-7)', async () => {
    // The same guard as the case above, one layer up: it reached the counts
    // and the walk, and not the screen. An unsettled device therefore told
    // the user it had no trips — the one place the rule is read.
    master.masterLoaded.value = false

    const wrapper = mountPage()
    await flushPromises()

    expect(wrapper.find('[data-testid="m2-list-loading"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="m2-empty"]').exists()).toBe(false)
    expect(wrapper.text()).toContain(t('trips.listUnknown'))

    // Settled and genuinely empty: now the absence is established, and the
    // G-7 state is the honest answer. Without this half the case above would
    // pass against a screen that had simply stopped rendering either one.
    master.masterLoaded.value = true
    await flushPromises()

    expect(wrapper.find('[data-testid="m2-list-loading"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="m2-empty"]').exists()).toBe(true)
  })

  it('writes each segment its count, zero included', async () => {
    seedTrip('planning')
    seedAlso('t2', 'Rom', 'planning')
    seedAlso('t3', 'Kreta 2019', 'archived')

    const wrapper = mountPage()
    await flushPromises()

    expect(countOf(wrapper, 'active')).toBe('(0)')
    expect(countOf(wrapper, 'planned')).toBe('(2)')
    expect(countOf(wrapper, 'archived')).toBe('(1)')
  })

  it('says the count in the button’s name, not only as a digit beside it', async () => {
    seedTrip('planning')

    const wrapper = mountPage()
    await flushPromises()

    expect(wrapper.find('[data-testid="trips-filter-planned"]').attributes('aria-label')).toBe(
      t('trips.filterCount', { label: t('trips.filterPlanned'), n: 1 }),
    )
  })
})

describe('TripListPage — the hero (FR-21.15)', () => {
  /** A second trip, so „the head of the list" can be told from „the only one". */
  function seedSecond(status: string, over: Record<string, unknown>) {
    return seedTrip(status, { name: 'Elba', ...over }, 't2')
  }

  it('draws the running trip as a card and does not also list it as a row', async () => {
    segment = 'active'
    seedTrip('active')

    const page = mountPage()

    expect(page.find('[data-testid="trip-hero-Samedan"]').exists()).toBe(true)
    // The lift is the whole point: two cards for one trip say two trips, and
    // the series header under them would count one it no longer shows.
    expect(page.find('[data-testid="trip-row-Samedan"]').exists()).toBe(false)
  })

  it('names the running trip that departs soonest, and leaves the other a row', async () => {
    segment = 'active'
    seedTrip('active', { start_date: '2026-11-02' })
    seedSecond('active', { year: 2026, start_date: '2026-09-20' })

    const page = mountPage()

    // M1 answers this question with the same rule (`heroTripOf`), which is
    // why the answer is not „whatever this screen sorted first": M2 orders
    // its segments newest-first, and that would name Samedan.
    expect(page.find('[data-testid="trip-hero-Elba"]').exists()).toBe(true)
    expect(page.find('[data-testid="trip-hero-Samedan"]').exists()).toBe(false)
    expect(page.find('[data-testid="trip-row-Samedan"]').exists()).toBe(true)
  })

  it('draws no hero on a segment that is a list by definition', async () => {
    // A planned trip is not being packed and an archived one is done, so a
    // card over either would state something untrue about the list below it.
    segment = 'planned'
    seedTrip('planning')

    const page = mountPage()

    expect(page.find('[data-testid="trip-hero-Samedan"]').exists()).toBe(false)
    expect(page.find('[data-testid="trip-row-Samedan"]').exists()).toBe(true)
  })

  it('keeps saying who the trip is for and which series it came out of', async () => {
    segment = 'active'
    const trips = seedTrip('active', { series_id: 's1' })
    trips.applyChange({
      seq: 0,
      table: TABLE.travelers,
      id: 'tr1',
      deleted: false,
      row: { trip_id: 't1', name: 'Andy' },
    })
    orchestratorFake.loadedTrips.add('t1')

    const page = mountPage()

    // The two facts the row carried as faces and as its position in a group.
    // Losing them is what deferred this card in the first place (FR-21.13).
    const meta = page.find('[data-testid="hero-meta"]')
    expect(meta.exists()).toBe(true)
    expect(meta.text()).toBe(`${t('trips.seriesFallback')} · Andy`)
  })

  it('asks for the rows of a trip no observer will ever ask for', async () => {
    // The hero is not a row and never enters M2's intersection observer, so
    // without this it says „items loading" forever on the one trip the
    // screen exists to answer for (ADR-033).
    segment = 'active'
    seedTrip('active')

    mountPage()

    expect(orchestratorFake.ensureTripData).toHaveBeenCalledWith('t1')
  })

  /** Picks a button out of the sheet the card opened, by its words. */
  function sheetButton(text: string) {
    const button = sheets[0]!.buttons.find((b) => b.text === text)
    expect(button).toBeDefined()
    return button!
  }

  it('finishes from the card’s menu through the closing pass, not by archiving', async () => {
    segment = 'active'
    seedTrip('active')

    const page = mountPage()
    await page.find('[data-testid="trip-hero-Samedan"]').trigger('contextmenu')
    await flushPromises()
    sheetButton(t('trips.actionArchive')).handler!()

    expect(pushed).toContain(tripClosingPath('t1'))
    expect(orchestratorFake.tripLifecycle.archiveTrip).not.toHaveBeenCalled()
  })

  // The trip's properties are M2's alone, since M4's ⋮ holds packing only.
  it('opens the trip’s properties from the card’s menu', async () => {
    segment = 'active'
    seedTrip('active')

    const page = mountPage()
    await page.find('[data-testid="trip-hero-Samedan"]').trigger('contextmenu')
    await flushPromises()
    sheetButton(t('tripEdit.title')).handler!()

    expect(pushed).toContain(tripSubPath('t1', 'edit'))
  })

  it('opens the rows’ menu on a right-click too — a card is not an exception to the hold', async () => {
    segment = 'active'
    seedTrip('active')
    const page = mountPage()

    await page.find('[data-testid="trip-hero-Samedan"]').trigger('contextmenu')
    await flushPromises()

    expect(sheets).toHaveLength(1)
    expect(sheets[0]!.header).toBe('Samedan')
    expect(sheets[0]!.buttons.map((b) => b.text)).toEqual([
      t('tripEdit.title'),
      t('trips.actionExport'),
      t('trips.actionArchive'),
      t('trips.actionDelete'),
      t('common.cancel'),
    ])
  })

  it('opens it on a hold, and the release does not follow the card’s link', async () => {
    vi.useFakeTimers()
    try {
      segment = 'active'
      seedTrip('active')
      const page = mountPage()
      const hero = page.find('[data-testid="trip-hero-Samedan"]')

      await hero.trigger('pointerdown')
      vi.advanceTimersByTime(LONG_PRESS_MS)
      await flushPromises()
      expect(sheets).toHaveLength(1)

      const release = new MouseEvent('click', { bubbles: true, cancelable: true })
      hero.find('[data-testid="hero-name"]').element.dispatchEvent(release)
      expect(release.defaultPrevented).toBe(true)

      sheets[0]!.dismiss()
      await flushPromises()
      // Once the menu is gone the card is a door again.
      const tap = new MouseEvent('click', { bubbles: true, cancelable: true })
      hero.find('[data-testid="hero-name"]').element.dispatchEvent(tap)
      expect(tap.defaultPrevented).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('states no action row — its actions are the menu’s words, not four glyphs (UX-06)', async () => {
    segment = 'active'
    seedTrip('active')

    const page = mountPage()

    // A bare delete glyph among three look-alikes was one slip from a
    // confirm nobody wanted; the hold sheet says each action in words.
    for (const action of ['edit', 'export', 'archive', 'delete', 'share']) {
      expect(page.find(`[data-testid="m2-hero-${action}-Samedan"]`).exists()).toBe(false)
    }
    expect(page.find('[data-testid="trip-hero-Samedan"] .actions').exists()).toBe(false)
  })

  it('opens the same menu from its ⋮, the door a mouse can see (UX-06)', async () => {
    segment = 'active'
    seedTrip('active')
    const page = mountPage()

    await page.find('[data-testid="m2-hero-more-Samedan"]').trigger('click')
    await flushPromises()

    expect(sheets).toHaveLength(1)
    expect(sheets[0]!.header).toBe('Samedan')
    expect(sheets[0]!.buttons.map((b) => b.text)).toContain(t('trips.actionDelete'))
    // The ⋮ sits beside the card's link, not in it: a click on it must not
    // also open the trip.
    expect(pushed).toEqual([])
  })

  it('carries M1’s head: the phase word and the day counter (FR-21.15, UX-06)', async () => {
    segment = 'active'
    seedTrip('active', { start_date: '2026-10-05', end_date: '2026-10-19' })

    const page = mountPage()

    expect(page.find('[data-testid="hero-phase"]').text()).toBe(t('dashboard.phaseOnSite'))
    const counter = page.find('[data-testid="hero-counter"]').text()
    expect(counter).toContain(t('dashboard.dayOf', { day: 3, total: 15 }))
    expect(counter).toContain(t('dashboard.dayRemaining', { n: 12 }))
  })

  it('says how much is still open under the share, as M1’s figure does', async () => {
    segment = 'active'
    const trips = seedTrip('active')
    trips.applyChange({
      seq: 0,
      table: TABLE.tripItems,
      id: 'i1',
      deleted: false,
      row: { trip_id: 't1', name: 'Zelt', quantity: 1, packed_count: 0 },
    })
    orchestratorFake.loadedTrips.add('t1')

    const page = mountPage()

    expect(page.find('[data-testid="hero-detail"]').text()).toBe(t('dashboard.openCount', { n: 1 }))
  })
})

// ADR-111: Local Mode's plain state is said once, here, in words, instead of as a glyph in every bar.
describe('TripListPage — the Local Mode chip', () => {
  it('says the trips live only on this device in Local Mode', () => {
    chooseMode('local', null)
    expect(mountPage().get('[data-testid="m2-local-only"]').text()).toBe(t('trips.localOnly'))
  })

  // G-2: the bars carry no Local glyph, so the chip is the way to the storage and backup sheet.
  it('opens the frame’s storage and backup sheet when tapped', async () => {
    chooseMode('local', null)
    const open = vi.fn()
    const wrapper = mount(TripListPage, {
      global: { provide: { [ORCHESTRATOR]: orchestratorFake, [OPEN_SYNC_DETAIL]: open } },
    })
    await wrapper.get('[data-testid="m2-local-only"]').trigger('click')
    expect(open).toHaveBeenCalledOnce()
  })

  it('says nothing of the kind against a server', () => {
    chooseMode('server', 'https://example.test')
    const wrapper = mountPage()
    expect(wrapper.find('[data-testid="trips-filter-planned"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="m2-local-only"]').exists()).toBe(false)
  })
})

describe('TripListPage — the calendar file (FR-2.9)', () => {
  const DATES = { start_date: '2026-10-05', end_date: '2026-10-19' }

  /** `onChosen` runs once the menu is up, after the list's own fetch for the row. */
  async function chooseCalendar(onChosen: () => void = () => {}) {
    const page = mountPage()
    await page.find('[data-testid="trip-row-Samedan"]').trigger('contextmenu')
    await flushPromises()
    onChosen()
    sheets[0]!.buttons.find((b) => b.text === t('trips.actionCalendar'))!.handler!()
    await flushPromises()
  }

  it('fetches the trip’s rows first, then saves the file under the trip’s name', async () => {
    seedTrip('planning', DATES)

    // The rows arrive only on a call made after the choice.
    await chooseCalendar(() =>
      orchestratorFake.ensureTripData.mockImplementationOnce(async () => {
        orchestratorFake.loadedTrips.add('t1')
      }),
    )

    expect(saveText).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('SUMMARY:Samedan'),
      'Samedan.ics',
      'text/calendar;charset=utf-8',
    )
  })

  it('writes no file while the tasks are not on the device, and says so', async () => {
    seedTrip('planning', DATES)
    orchestratorFake.ensureTripData.mockRejectedValue(new Error('offline'))

    await chooseCalendar()

    expect(presentToast).toHaveBeenCalledWith(
      expect.objectContaining({ message: t('trips.calendarNotLoaded') }),
    )
    expect(saveText).not.toHaveBeenCalled()
  })
})
