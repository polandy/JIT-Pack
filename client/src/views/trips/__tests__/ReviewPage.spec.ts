// @vitest-environment jsdom
/**
 * M14 review assistant — the list semantics FR-27.11 promises the user:
 * every proposal visible at once with an open count, a groups-only
 * target picker, applied and skipped rows staying in place marked, and
 * "never ask again" persisting the item–group pair.
 *
 * A component test rather than e2e, deliberately: reaching a flagged
 * archived trip in the browser needs the planning→active transition,
 * which no UI ships yet (see dev-docs/e2e-ledger/, M12 entry). The
 * e2e unit covers what is reachable; the list semantics live here.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { setActivePinia, createPinia } from 'pinia'
import { ref } from 'vue'

import ReviewPage from '../ReviewPage.vue'
import { useMasterStore } from '@/stores/masterStore'
import { useTripStore } from '@/stores/tripStore'
import { isDismissed } from '@/local/reviewDismissals'
import { t } from '@/i18n'
import type { DirectoryUser } from '@/api/types'

import { tripScreenStub } from '@/composables/shared/__tests__/tripScreenStub'
import { identityStub } from '@/composables/shared/__tests__/identityStub'
import { ORCHESTRATOR } from '@/composables/shared/useOrchestrator'

vi.mock('@/composables/shared/useHeaderTitle', () => ({ setHeaderTitle: vi.fn() }))

const TODAY = '2026-01-15'

/** FR-27.9: empty by default — a trip's reason quotes no author nobody named. */
let directoryUsers: DirectoryUser[] = []

/** Whether the master partition is on the device (G-7). */
const masterLoaded = ref(true)

const screen = tripScreenStub()

const orchestratorFake = {
  ...screen,
  masterDataLoaded: () => masterLoaded.value,
  identity: { ...identityStub(), fetchUsers: vi.fn(() => Promise.resolve(directoryUsers)) },
  postTrip: {
    applyReviewProposal: vi.fn(() => 'g1'),
  },
  today: () => TODAY,
}

function seedMaster() {
  const master = useMasterStore()
  master.applyChange({
    seq: 0,
    table: 'templates',
    id: 'g1',
    deleted: false,
    row: { owner_id: 'me', name: 'Fotografie', kind: 'group' },
  })
  master.applyChange({
    seq: 0,
    table: 'templates',
    id: 'g2',
    deleted: false,
    row: { owner_id: 'me', name: 'Extras', kind: 'group' },
  })
  master.applyChange({
    seq: 0,
    table: 'templates',
    id: 'v1',
    deleted: false,
    row: { owner_id: 'me', name: 'Sommerferien', kind: 'template' },
  })
  master.applyChange({
    seq: 0,
    table: 'items',
    id: 'item1',
    deleted: false,
    row: { name: 'Stativ' },
  })
  master.applyChange({
    seq: 0,
    table: 'template_items',
    id: 'g1-item-1',
    deleted: false,
    row: {
      template_id: 'g1',
      item_id: 'item1',
      quantity: 1,
      assignment: 'trip_global',
      dedup: 'max',
      default_mode: 'pack',
      late_packer: 0,
    },
  })
  return master
}

function seedTrip() {
  const trips = useTripStore()
  trips.applyChange({
    seq: 0,
    table: 'trips',
    id: 't1',
    deleted: false,
    row: { name: 'Samedan', status: 'archived', end_date: '2026-08-10' },
  })
  // Unused: came from group g1. Missing: ad-hoc, so it defaults to the
  // dominant group — g1, the only provenance the trip has.
  trips.applyChange({
    seq: 0,
    table: 'trip_items',
    id: 'ti1',
    deleted: false,
    row: {
      trip_id: 't1',
      name: 'Stativ',
      quantity: 1,
      source_item_id: 'item1',
      source_template_id: 'g1',
      flag_unused: 1,
    },
  })
  trips.applyChange({
    seq: 0,
    table: 'trip_items',
    id: 'ti2',
    deleted: false,
    row: { trip_id: 't1', name: 'Moskitonetz', quantity: 1, flag_missing: 1 },
  })
  return trips
}

/**
 * FR-9.6: a `fewer` row — three packed, one needed — whose group line
 * (g1-item-2, quantity 3) a proposal can lower, with a reason attached
 * (FR-7.1) for `m14-reason` to quote.
 */
function seedFewerRow(trips: ReturnType<typeof useTripStore>, authorId = 'u-sia') {
  const master = useMasterStore()
  master.applyChange({
    seq: 0,
    table: 'items',
    id: 'item2',
    deleted: false,
    row: { name: 'Taschenmesser' },
  })
  master.applyChange({
    seq: 0,
    table: 'template_items',
    id: 'g1-item-2',
    deleted: false,
    row: {
      template_id: 'g1',
      item_id: 'item2',
      quantity: 3,
      assignment: 'trip_global',
      dedup: 'max',
      default_mode: 'pack',
      late_packer: 0,
    },
  })
  trips.applyChange({
    seq: 0,
    table: 'trip_items',
    id: 'ti3',
    deleted: false,
    row: {
      trip_id: 't1',
      name: 'Taschenmesser',
      quantity: 3,
      packed_count: 3,
      needed_quantity: 1,
      source_item_id: 'item2',
      source_template_id: 'g1',
    },
  })
  trips.applyChange({
    seq: 0,
    table: 'comments',
    id: 'c1',
    deleted: false,
    row: {
      trip_id: 't1',
      trip_item_id: 'ti3',
      author_id: authorId,
      body: 'Eins hätte gereicht.',
    },
  })
}

function mountPage() {
  return mount(ReviewPage, {
    props: { tripId: 't1' },
    global: { provide: { [ORCHESTRATOR]: orchestratorFake } },
  })
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  localStorage.clear()
  directoryUsers = []
  masterLoaded.value = true
  screen.loadedTrips.add('t1')
})

describe('ReviewPage (M14, FR-27.11)', () => {
  it('renders every proposal as a list with an open count — not one card at a time', () => {
    seedMaster()
    seedTrip()

    const wrapper = mountPage()

    const rows = wrapper.findAll('[data-testid="m14-open-row"]')
    expect(rows).toHaveLength(2)
    expect(wrapper.get('[data-testid="m14-open-count"]').text()).toContain('2')
  })

  it('offers groups only in the target picker, never a Ferien-Vorlage', () => {
    seedMaster()
    seedTrip()

    const wrapper = mountPage()

    const options = wrapper
      .findAll('[data-testid="m14-open-row"]')[1]!
      .findAll('ion-select-option')
      .map((o) => o.text())
    expect(options).toContain('Fotografie')
    expect(options).toContain('Extras')
    expect(options).not.toContain('Sommerferien')
  })

  it('an unused row can only move between groups that carry the item', () => {
    seedMaster()
    seedTrip()

    const wrapper = mountPage()

    // Row 0 is the unused Stativ; only g1 contains item1.
    const options = wrapper
      .findAll('[data-testid="m14-open-row"]')[0]!
      .findAll('ion-select-option')
      .map((o) => o.text())
    expect(options).toEqual(['Fotografie'])
  })

  it('apply writes to the row target and the row stays visible, marked', async () => {
    seedMaster()
    seedTrip()

    const wrapper = mountPage()
    await wrapper.findAll('[data-testid="m14-apply"]')[0]!.trigger('click')

    expect(orchestratorFake.postTrip.applyReviewProposal).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'unused', itemId: 'item1' }),
      'g1',
    )
    // FR-27.11: it stays visible and marked — under the outcome block since
    // FR-9.4, never gone.
    const handled = wrapper.findAll('[data-testid="m14-handled-row"]')
    expect(handled).toHaveLength(1)
    expect(handled[0]!.get('[data-testid="m14-state"]').text()).toContain('applied')
    // The footer counts what was written; the open count drops.
    const summary = wrapper.get('[data-testid="m14-summary"]').text()
    expect(summary).toContain('1')
    // FR-27.4 is an *offer*: a trip following the group is asked on its next
    // open and may decline. A footer saying planning trips "pick it up
    // immediately" would make a promise the app does not keep.
    expect(summary).not.toMatch(/immediately|sofort/i)
    expect(wrapper.get('[data-testid="m14-open-count"]').text()).toContain('1')
  })

  it('skip marks the row in place without writing anything', async () => {
    seedMaster()
    seedTrip()

    const wrapper = mountPage()
    await wrapper.findAll('[data-testid="m14-skip"]')[0]!.trigger('click')

    expect(orchestratorFake.postTrip.applyReviewProposal).not.toHaveBeenCalled()
    expect(wrapper.findAll('[data-testid="m14-handled-row"]')).toHaveLength(1)
    expect(wrapper.get('[data-testid="m14-state"]').text()).toContain('skipped')
  })

  it('"never ask again" removes the row and persists the item–group pair only', async () => {
    seedMaster()
    seedTrip()

    const wrapper = mountPage()
    await wrapper.findAll('[data-testid="m14-never"]')[0]!.trigger('click')

    expect(wrapper.findAll('[data-testid="m14-open-row"]')).toHaveLength(1)
    expect(isDismissed('item1::g1')).toBe(true)
    // Pair-scoped, not item-global (UI-Spec M14 decision).
    expect(isDismissed('item1::g2')).toBe(false)
  })

  it('states the FR-27.4 blast radius when the target group reaches a trip that still follows it', () => {
    seedMaster()
    const trips = seedTrip()
    trips.applyChange({
      seq: 0,
      table: 'trips',
      id: 't2',
      deleted: false,
      row: { name: 'Engadin 2027', status: 'planning', end_date: '2027-08-10' },
    })
    trips.applyChange({
      seq: 0,
      table: 'trip_items',
      id: 'ti3',
      deleted: false,
      row: {
        trip_id: 't2',
        name: 'Stativ',
        quantity: 1,
        source_item_id: 'item1',
        source_template_id: 'g1',
      },
    })

    const wrapper = mountPage()

    const blasts = wrapper.findAll('[data-testid="m14-blast"]')
    expect(blasts.length).toBeGreaterThan(0)
    expect(blasts[0]!.text()).toContain('1')
  })

  // The why line has two branches, and the archived-history one is pinned
  // only here: `historyCount` is the page's own function, the domain takes
  // the count as a *parameter*, and E2E-M14-01's trip is in no series — so
  // the branch cannot fail there.
  it('counts the item across the archived trips of the series, not just this one', () => {
    seedMaster()
    const trips = seedTrip()
    trips.applyChange({
      seq: 0,
      table: 'trips',
      id: 't1',
      deleted: false,
      row: { name: 'Samedan', status: 'archived', end_date: '2026-08-10', series_id: 's1' },
    })
    // Last year's trip in the same series, archived, with the same item
    // judged unused — the history the wording is about.
    trips.applyChange({
      seq: 0,
      table: 'trips',
      id: 't0',
      deleted: false,
      row: { name: 'Samedan 2025', status: 'archived', end_date: '2025-08-10', series_id: 's1' },
    })
    trips.applyChange({
      seq: 0,
      table: 'trip_items',
      id: 'ti0',
      deleted: false,
      row: {
        trip_id: 't0',
        name: 'Stativ',
        quantity: 1,
        source_item_id: 'item1',
        source_template_id: 'g1',
        flag_unused: 1,
      },
    })

    const unused = mountPage().findAll('[data-testid="m14-open-row"]')[0]!

    expect(unused.text()).toContain(t('review.whyUnused', { n: 2 }))
    expect(unused.text()).not.toContain(t('review.whyUnused', { n: 1 }))
  })

  it('counts only the same series — a foreign archived trip is not this history', () => {
    seedMaster()
    const trips = seedTrip()
    trips.applyChange({
      seq: 0,
      table: 'trips',
      id: 't1',
      deleted: false,
      row: { name: 'Samedan', status: 'archived', end_date: '2026-08-10', series_id: 's1' },
    })
    trips.applyChange({
      seq: 0,
      table: 'trips',
      id: 't0',
      deleted: false,
      row: { name: 'Elba 2025', status: 'archived', end_date: '2025-08-10', series_id: 's2' },
    })
    trips.applyChange({
      seq: 0,
      table: 'trip_items',
      id: 'ti0',
      deleted: false,
      row: {
        trip_id: 't0',
        name: 'Stativ',
        quantity: 1,
        source_item_id: 'item1',
        source_template_id: 'g1',
        flag_unused: 1,
      },
    })

    const unused = mountPage().findAll('[data-testid="m14-open-row"]')[0]!

    expect(unused.text()).toContain(t('review.whyUnused', { n: 1 }))
  })

  it('shows the empty state when there is nothing to review', () => {
    seedMaster()
    const trips = useTripStore()
    trips.applyChange({
      seq: 0,
      table: 'trips',
      id: 't1',
      deleted: false,
      row: { name: 'Samedan', status: 'archived', end_date: '2026-08-10' },
    })

    const wrapper = mountPage()

    expect(wrapper.find('[data-testid="m14-open-row"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="m14-empty"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="m14-empty"]').text()).toContain(t('review.empty'))
  })
  // --- FR-9.4: what M14's first render with real proposals showed ---

  it('a handled row leaves Offen and is counted once, under the outcome block', async () => {
    seedMaster()
    seedTrip()

    const wrapper = mountPage()
    await wrapper.findAll('[data-testid="m14-apply"]')[0]!.trigger('click')

    // The heading counted open proposals while the cards stayed where they
    // were, so a finished pass read "Offen · 0" above two cards — and the
    // block below counted one of them a second time.
    const open = wrapper.findAll('[data-testid="m14-open-row"]')
    const handled = wrapper.findAll('[data-testid="m14-handled-row"]')
    expect(open).toHaveLength(1)
    expect(handled).toHaveLength(1)
    expect(open[0]!.text()).toContain('Moskitonetz')
    expect(handled[0]!.text()).toContain('Stativ')
    expect(wrapper.get('[data-testid="m14-open-count"]').text()).toContain('1')
    expect(wrapper.get('[data-testid="m14-handled-count"]').text()).toContain('1')
  })

  it('a skipped row is handled too — it leaves Offen without being applied', async () => {
    seedMaster()
    seedTrip()

    const wrapper = mountPage()
    await wrapper.findAll('[data-testid="m14-skip"]')[0]!.trigger('click')

    expect(wrapper.findAll('[data-testid="m14-open-row"]')).toHaveLength(1)
    const handled = wrapper.findAll('[data-testid="m14-handled-row"]')
    expect(handled).toHaveLength(1)
    expect(handled[0]!.get('[data-testid="m14-state"]').text()).toContain('skipped')
    // Nothing was written, so the applied summary must not claim it.
    expect(wrapper.find('[data-testid="m14-summary"]').exists()).toBe(false)
  })

  it('handling every proposal reaches the finished state — the empty state is not behind the dismissal', async () => {
    seedMaster()
    seedTrip()

    const wrapper = mountPage()
    await wrapper.findAll('[data-testid="m14-apply"]')[0]!.trigger('click')
    await wrapper.findAll('[data-testid="m14-skip"]')[0]!.trigger('click')

    expect(wrapper.findAll('[data-testid="m14-open-row"]')).toHaveLength(0)
    expect(wrapper.get('[data-testid="m14-open-count"]').text()).toContain('0')
    expect(wrapper.find('[data-testid="m14-empty"]').exists()).toBe(true)
    // Finished a pass, not "nothing was ever there" — asserted against the
    // catalogue, because the suite runs in English and a German literal here
    // would pass no matter which of the two the screen renders.
    expect(wrapper.get('[data-testid="m14-empty"]').text()).toContain(t('review.done'))
    expect(wrapper.get('[data-testid="m14-empty"]').text()).not.toContain(t('review.empty'))
    expect(wrapper.findAll('[data-testid="m14-handled-row"]')).toHaveLength(2)
  })

  it('"never ask again" is worded, not an unlabelled icon (FR-27.15 grammar)', () => {
    seedMaster()
    seedTrip()

    const button = mountPage().findAll('[data-testid="m14-never"]')[0]!
    // aria-label and title are no label at all on a phone, and this is the
    // one action on the screen that is permanent and device-local.
    expect(button.text().trim()).not.toBe('')
    expect(button.find('ion-icon[slot="icon-only"]').exists()).toBe(false)
  })

  // --- FR-9.6: a `fewer` proposal — the third verdict, beside unused/missing ---

  it('a fewer row names its kind, its line change and quotes its reason', async () => {
    seedMaster()
    const trips = seedTrip()
    seedFewerRow(trips)

    const wrapper = mountPage()
    await flushPromises()

    const row = wrapper
      .findAll('[data-testid="m14-open-row"]')
      .find((r) => r.text().includes('Taschenmesser'))!
    expect(row.text()).toContain(t('review.kindFewer'))
    expect(row.text()).toContain(t('review.whyFewer', { n: 1, m: 3 }))
    expect(row.get('[data-testid="m14-fewer-change"]').text()).toContain(
      t('review.fewerChange', { group: 'Fotografie', from: 3, to: 1 }),
    )
    const reason = row.get('[data-testid="m14-reason"]')
    expect(reason.text()).toContain('Eins hätte gereicht.')
  })

  it('omits the reason’s author where the instance names nobody (Local/Single-User, G-8)', async () => {
    seedMaster()
    const trips = seedTrip()
    seedFewerRow(trips, 'u-sia')

    const wrapper = mountPage()
    await flushPromises()
    const reason = wrapper
      .findAll('[data-testid="m14-open-row"]')
      .find((r) => r.text().includes('Taschenmesser'))!
      .get('[data-testid="m14-reason"]')
    expect(reason.text()).not.toContain('Sia')
  })

  it('names the reason’s author when the instance knows one (FR-27.9)', async () => {
    seedMaster()
    const trips = seedTrip()
    seedFewerRow(trips, 'u-sia')
    directoryUsers = [{ user_id: 'u-sia', display_name: 'Sia' }]

    const wrapper = mountPage()
    await flushPromises()
    const reason = wrapper
      .findAll('[data-testid="m14-open-row"]')
      .find((r) => r.text().includes('Taschenmesser'))!
      .get('[data-testid="m14-reason"]')
    expect(reason.text()).toContain('Sia')
  })

  it('measures a fewer proposal against the amount the row was generated with (FR-9.6)', async () => {
    seedMaster()
    const trips = seedTrip()
    seedFewerRow(trips)
    // Raised on the trip after generation: the row says 5, the group's line still the 3 it gave.
    trips.applyChange({
      seq: 0,
      table: 'trip_items',
      id: 'ti3',
      deleted: false,
      row: {
        trip_id: 't1',
        name: 'Taschenmesser',
        quantity: 5,
        packed_count: 3,
        needed_quantity: 1,
        source_item_id: 'item2',
        source_template_id: 'g1',
      },
    })
    trips.applyChange({
      seq: 0,
      table: 'trip_generated_positions',
      id: 'gp3',
      deleted: false,
      row: { trip_id: 't1', trip_item_id: 'ti3', quantity: 3 },
    })

    const wrapper = mountPage()
    await flushPromises()

    expect(wrapper.get('[data-testid="m14-fewer-change"]').text()).toContain(
      t('review.fewerChange', { group: 'Fotografie', from: 3, to: 1 }),
    )
  })

  it('applying a fewer row lowers the group line and leaves it handled', async () => {
    seedMaster()
    const trips = seedTrip()
    seedFewerRow(trips)

    const wrapper = mountPage()
    await flushPromises()
    const applyButton = wrapper
      .findAll('[data-testid="m14-open-row"]')
      .find((r) => r.text().includes('Taschenmesser'))!
      .get('[data-testid="m14-apply"]')
    await applyButton.trigger('click')

    expect(orchestratorFake.postTrip.applyReviewProposal).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'fewer', itemId: 'item2' }),
      'g1',
    )
    const handled = wrapper
      .findAll('[data-testid="m14-handled-row"]')
      .find((r) => r.text().includes('Taschenmesser'))!
    expect(handled.get('[data-testid="m14-state"]').text()).toContain('applied')
  })
})

describe('M14 — why there is nothing to propose (FR-9.2)', () => {
  function seedJudged(row: Record<string, unknown>) {
    const trips = useTripStore()
    trips.applyChange({
      seq: 0,
      table: 'trips',
      id: 't1',
      deleted: false,
      row: { name: 'Samedan', status: 'archived', end_date: '2026-08-10' },
    })
    trips.applyChange({
      seq: 0,
      table: 'trip_items',
      id: 'ti1',
      deleted: false,
      row: { trip_id: 't1', name: 'Moskitonetz', quantity: 1, ...row },
    })
  }
  const emptyText = () => mountPage().get('[data-testid="m14-empty"]')

  it('says no row comes from a group, and offers the inventory', () => {
    seedMaster()
    seedJudged({ flag_missing: 1 })

    const empty = emptyText()

    expect(empty.text()).toContain(t('review.emptyNoGroup'))
    expect(empty.text()).not.toContain(t('review.empty'))
    expect(empty.find('[data-testid="m14-open-inventory"]').exists()).toBe(true)
  })

  it('says no flags were set only when none were, with no inventory offer', () => {
    seedMaster()
    seedJudged({})

    const empty = emptyText()

    expect(empty.text()).toContain(t('review.empty'))
    expect(empty.find('[data-testid="m14-open-inventory"]').exists()).toBe(false)
  })

  it('says the verdicts change nothing where a group row gives no proposal', () => {
    seedMaster()
    // g1 holds no line for this item, so there is no position to zero.
    seedJudged({ flag_unused: 1, source_template_id: 'g1', source_item_id: 'item9' })

    expect(emptyText().text()).toContain(t('review.emptyNoChange'))
  })

  it.each([
    ['the trip rows', () => screen.loadedTrips.clear()],
    ['the groups', () => (masterLoaded.value = false)],
  ])('gives no reason while %s are not on the device (G-7)', async (_what, unload) => {
    seedMaster()
    seedJudged({ flag_missing: 1 })
    unload()

    const wrapper = mountPage()

    expect(wrapper.find('[data-testid="m14-loading"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="m14-empty"]').exists()).toBe(false)

    screen.loadedTrips.add('t1')
    masterLoaded.value = true
    await flushPromises()

    expect(wrapper.find('[data-testid="m14-loading"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="m14-empty"]').exists()).toBe(true)
  })

  it('does not claim the groups need no change after "Never ask again"', async () => {
    seedMaster()
    seedJudged({ flag_unused: 1, source_template_id: 'g1', source_item_id: 'item1' })
    const wrapper = mountPage()

    await wrapper.get('[data-testid="m14-never"]').trigger('click')

    expect(wrapper.get('[data-testid="m14-empty"]').text()).toContain(
      'no change to your groups is open',
    )
  })
})
