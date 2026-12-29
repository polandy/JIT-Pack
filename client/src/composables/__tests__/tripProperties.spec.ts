/**
 * FR-2.7 write path: a trip's own fields and its traveller roster, changed
 * after the wizard finished.
 *
 * What the consequences *are* is FR-27.4's rule and is tested in
 * `domain/__tests__/refresh.spec.ts`. What is asserted here is that a
 * traveller change actually runs that rule — immediately, per the FR-27.4
 * amendment — and that it runs it per row rather than per position.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'

import { useSyncOrchestrator } from '../useSyncOrchestrator'
import { fixedClock } from '@/__tests__/fixedClock'
import { useTripStore } from '@/stores/tripStore'
import { useMasterStore } from '@/stores/masterStore'
import { TABLE } from '@/api/tables'
import type { PullChange } from '@/api/types'
import { installHarness } from '@/__tests__/harness'

const TRIP_ID = 'trip-1'
const TEMPLATE_ID = 'tpl-1'
const RAINPANTS = 'item-regenhose'
const TENT = 'item-zelt'
const TODAY = '2026-01-15'
const TRIP_YEAR = 2031

beforeEach(() => {
  installHarness()
})

function change(table: string, id: string, row: Record<string, unknown>): PullChange {
  return { seq: 0, table, id, deleted: false, row }
}

async function localOrchestrator(today = TODAY, save = () => Promise.resolve()) {
  const orch = useSyncOrchestrator({
    baseUrl: 'http://localhost',
    getToken: () => null,
    today: () => today,
    local: {
      save,
      load: () => Promise.resolve([]),
      requestDurability: () => Promise.resolve(true),
    } as never,
    now: fixedClock,
  })
  await orch.connect()
  return orch
}

/**
 * A planning trip generated from a Vorlage it still follows, with two
 * travellers and one per-person position expanded for both — the shape the
 * whole FR-2.7 argument is about.
 */
function seedTrip(status = 'planning') {
  useMasterStore().applyChanges([
    change(TABLE.templates, TEMPLATE_ID, { name: 'Ferien', kind: 'vacation', owner_id: 'u1' }),
    change(TABLE.items, RAINPANTS, { name: 'Regenhose', weight_grams: 400, value_cents: null }),
    change(TABLE.items, TENT, { name: 'Zelt', weight_grams: 2400, value_cents: null }),
    change(TABLE.templateItems, 'pos-pants', {
      template_id: TEMPLATE_ID,
      item_id: RAINPANTS,
      quantity: 1,
      assignment: 'per_person',
      dedup: 'max',
      default_mode: 'pack',
      late_packer: 0,
    }),
    change(TABLE.templateItems, 'pos-tent', {
      template_id: TEMPLATE_ID,
      item_id: TENT,
      quantity: 1,
      assignment: 'trip_global',
      dedup: 'max',
      default_mode: 'pack',
      late_packer: 0,
    }),
  ])
  useTripStore().applyChanges([
    change(TABLE.trips, TRIP_ID, {
      name: 'Samedan',
      // Deliberately not the current year: `rowToTrip` defaults a missing
      // `year` to it, so a trip seeded with this year's number cannot tell a
      // kept field from a dropped one.
      year: TRIP_YEAR,
      status,
      end_date: '2026-02-08',
    }),
    change(TABLE.travelers, 'trv-x', { trip_id: TRIP_ID, name: 'Xenia' }),
    change(TABLE.travelers, 'trv-z', { trip_id: TRIP_ID, name: 'Zoe' }),
  ])
}

/**
 * Generates the trip's rows the way the app does and settles the FR-27.4
 * bookkeeping: adding the Vorlage registers it as a source and expands its
 * positions, and the first proposal adopts what generation produced into the
 * ledger. Without that second step the refresh would read every row as
 * hand-added and protect it, which is exactly the state these tests are not
 * about.
 */
function seedGeneratedRows(orch: ReturnType<typeof useSyncOrchestrator>) {
  orch.tripLifecycle.addGroupToTrip(TRIP_ID, TEMPLATE_ID)
  orch.groupRefresh.proposeTripRefresh(TRIP_ID)
}

/** Every row of the trip that came from the rain-trousers position. */
function pantsRows() {
  return useTripStore()
    .getItems(TRIP_ID)
    .filter((i) => i.source_item_id === RAINPANTS)
}

describe('updateTrip (FR-2.7)', () => {
  it('renames the trip and moves its dates', async () => {
    const orch = await localOrchestrator()
    seedTrip()

    orch.tripLifecycle.updateTrip(TRIP_ID, { name: 'Samedan Sommer', start_date: '2026-02-14' })

    const trip = useTripStore().getTrip(TRIP_ID)
    expect(trip?.name).toBe('Samedan Sommer')
    expect(trip?.start_date).toBe('2026-02-14')
  })

  it('leaves the fields the editor never showed exactly as they were', async () => {
    const orch = await localOrchestrator()
    seedTrip('active')

    orch.tripLifecycle.updateTrip(TRIP_ID, { name: 'Samedan Sommer' })

    const trip = useTripStore().getTrip(TRIP_ID)
    // An editor saves a form, not a whole row. Losing `status` in Local Mode
    // drops the trip out of M2 for good — there is no server pull to put it
    // back — and losing `year` is the same wound one field over.
    expect(trip?.status).toBe('active')
    expect(trip?.year).toBe(TRIP_YEAR)
  })

  it('re-derives the duration when the dates move', async () => {
    const orch = await localOrchestrator()
    seedTrip()

    orch.tripLifecycle.updateTrip(TRIP_ID, { start_date: '2026-02-01', end_date: '2026-02-08' })

    expect(useTripStore().getTrip(TRIP_ID)?.duration_days).toBe(8)
  })
})

describe('activateTrip (FR-11.1)', () => {
  it('moves the status and carries the rest of the trip across', async () => {
    const orch = await localOrchestrator()
    seedTrip()

    orch.tripLifecycle.activateTrip(TRIP_ID)

    const trip = useTripStore().getTrip(TRIP_ID)
    expect(trip?.status).toBe('active')
    expect(trip?.year).toBe(TRIP_YEAR)
  })
})

describe('renameTraveler (FR-2.7)', () => {
  it('keeps the traveller’s rows, because a rename is not a removal and an addition', async () => {
    const orch = await localOrchestrator()
    seedTrip()
    seedGeneratedRows(orch)

    const before = pantsRows().map((r) => r.id)
    orch.tripLifecycle.renameTraveler(TRIP_ID, 'trv-z', 'Zoë')

    expect(
      useTripStore()
        .getTravelers(TRIP_ID)
        .find((t) => t.id === 'trv-z')?.name,
    ).toBe('Zoë')
    expect(pantsRows().map((r) => r.id)).toEqual(before)
  })

  it('keeps the account the traveller is linked to', async () => {
    const orch = await localOrchestrator()
    seedTrip()
    useTripStore().applyChanges([
      change(TABLE.travelers, 'trv-z', { trip_id: TRIP_ID, name: 'Zoe', linked_user_id: 'u-zoe' }),
    ])

    orch.tripLifecycle.renameTraveler(TRIP_ID, 'trv-z', 'Zoë')

    // The link is what makes the roster row a person with an account
    // (FR-2.5); a rename that drops it silently un-invites them.
    expect(
      useTripStore()
        .getTravelers(TRIP_ID)
        .find((t) => t.id === 'trv-z')?.linked_user_id,
    ).toBe('u-zoe')
  })
})

describe('linkTraveler (FR-2.5, ADR-058)', () => {
  const travelerLink = () =>
    useTripStore()
      .getTravelers(TRIP_ID)
      .find((t) => t.id === 'trv-z')?.linked_user_id

  it('records the account a traveller is, and keeps their rows', async () => {
    const orch = await localOrchestrator()
    seedTrip()
    seedGeneratedRows(orch)

    const before = pantsRows().map((r) => r.id)
    orch.tripLifecycle.linkTraveler(TRIP_ID, 'trv-z', 'u-zoe')

    expect(travelerLink()).toBe('u-zoe')
    // The link is a fact about the person, not about the plan: FR-27.4 has
    // nothing to follow here, and a row that moved would mean it did.
    expect(pantsRows().map((r) => r.id)).toEqual(before)
  })

  it('clears the link when nobody is picked', async () => {
    const orch = await localOrchestrator()
    seedTrip()
    useTripStore().applyChanges([
      change(TABLE.travelers, 'trv-z', { trip_id: TRIP_ID, name: 'Zoe', linked_user_id: 'u-zoe' }),
    ])

    orch.tripLifecycle.linkTraveler(TRIP_ID, 'trv-z', null)

    // `null` has to reach the row as a deliberate clear. A mutation that
    // dropped the field instead would leave the old account linked and the
    // screen showing „no account" over it.
    expect(travelerLink()).toBeNull()
  })

  it('writes nothing when the link is already what it would be set to', async () => {
    // The durable-write sink is the positive signal: every applied change
    // passes through it (FR-19.2), so "no write" is a recorded absence
    // beside a recorded presence rather than an assertion about nothing.
    const save = vi.fn(() => Promise.resolve())
    const orch = await localOrchestrator(TODAY, save)
    seedTrip()
    save.mockClear()

    orch.tripLifecycle.linkTraveler(TRIP_ID, 'trv-z', 'u-zoe')
    expect(save).toHaveBeenCalledTimes(1)

    // `IonSelect` emits `ionChange` while it paints its own value, so a
    // no-op that still wrote would push a mutation per visit to this screen.
    orch.tripLifecycle.linkTraveler(TRIP_ID, 'trv-z', 'u-zoe')
    expect(save).toHaveBeenCalledTimes(1)
  })
})

describe('removeTraveler (FR-2.7 + FR-27.4)', () => {
  it('takes the removed traveller’s row and never the sibling’s', async () => {
    const orch = await localOrchestrator()
    seedTrip()
    seedGeneratedRows(orch)
    expect(pantsRows()).toHaveLength(2)

    orch.tripLifecycle.removeTraveler(TRIP_ID, 'trv-z')

    const left = pantsRows()
    expect(left).toHaveLength(1)
    // The positive signal: Xenia's rain trousers are still there, named. A
    // removal that matched the *position* instead of the traveller empties
    // the list and would pass a "Zoe's row is gone" assertion.
    expect(left[0]?.assigned_traveler_id).toBe('trv-x')
  })

  it('leaves a packed row of theirs standing and only drops the assignment', async () => {
    const orch = await localOrchestrator()
    seedTrip()
    seedGeneratedRows(orch)

    const zoes = pantsRows().find((r) => r.assigned_traveler_id === 'trv-z')!
    orch.packing.packComplete(zoes)

    orch.tripLifecycle.removeTraveler(TRIP_ID, 'trv-z')

    const survivor = useTripStore()
      .getItems(TRIP_ID)
      .find((i) => i.id === zoes.id)
    // FR-27.4's protection is untouched by the FR-2.7 amendment: a row that
    // was packed is evidence of work somebody did.
    expect(survivor).toBeDefined()
    expect(survivor?.assigned_traveler_id).toBeNull()
  })

  it('removes them even when a *sibling* row is part-packed — the e2e shape', async () => {
    const orch = await localOrchestrator()
    seedTrip()
    seedGeneratedRows(orch)

    // Xenia's share is worked on; Zoe's is untouched. The protection belongs
    // to the row, not to the position, so Zoe still leaves.
    const xenias = pantsRows().find((r) => r.assigned_traveler_id === 'trv-x')!
    orch.packing.packIncrement(xenias)

    orch.tripLifecycle.removeTraveler(TRIP_ID, 'trv-z')

    expect(
      useTripStore()
        .getTravelers(TRIP_ID)
        .map((t) => t.id),
    ).toEqual(['trv-x'])
    expect(pantsRows().map((r) => r.assigned_traveler_id)).toEqual(['trv-x'])
  })

  it('takes the packed row too when the user asks for it (FR-2.7 choice)', async () => {
    const orch = await localOrchestrator()
    seedTrip()
    seedGeneratedRows(orch)

    const zoes = pantsRows().find((r) => r.assigned_traveler_id === 'trv-z')!
    orch.packing.packComplete(zoes)

    orch.tripLifecycle.removeTraveler(TRIP_ID, 'trv-z', { includePacked: true })

    // Gone, not merely unassigned: the user answered that the trousers come
    // back out of the bag.
    expect(
      useTripStore()
        .getItems(TRIP_ID)
        .some((i) => i.id === zoes.id),
    ).toBe(false)
    // And still only theirs — the choice widens what leaves with the person,
    // never whose rows are considered.
    expect(pantsRows().map((r) => r.assigned_traveler_id)).toEqual(['trv-x'])
  })

  it('reports how many packed rows the choice concerns, so it is not asked blind', async () => {
    const orch = await localOrchestrator()
    seedTrip()
    seedGeneratedRows(orch)

    const zoes = pantsRows().find((r) => r.assigned_traveler_id === 'trv-z')!
    orch.packing.packComplete(zoes)

    // The screen asks only when there is something to answer about.
    expect(orch.tripLifecycle.packedRowsOf(TRIP_ID, 'trv-z')).toBe(1)
    expect(orch.tripLifecycle.packedRowsOf(TRIP_ID, 'trv-x')).toBe(0)
  })

  it('refuses on a trip that has started, because the control is disabled there', async () => {
    const orch = await localOrchestrator()
    seedTrip('active')
    seedGeneratedRows(orch)

    const report = orch.tripLifecycle.removeTraveler(TRIP_ID, 'trv-z')

    expect(report).toBeNull()
    expect(useTripStore().getTravelers(TRIP_ID)).toHaveLength(2)
  })
})

describe('addTravelerToTrip (FR-2.7 + FR-27.4 amendment)', () => {
  it('extends the per-person positions immediately rather than proposing them', async () => {
    const orch = await localOrchestrator()
    seedTrip()
    seedGeneratedRows(orch)

    const report = orch.tripLifecycle.addTravelerToTrip(TRIP_ID, 'Mia')

    expect(pantsRows()).toHaveLength(3)
    expect(report?.added).toBe(1)
    // Immediately: nothing is left waiting on M4's card.
    expect(orch.groupRefresh.refreshProposals.value[TRIP_ID]).toBeUndefined()
  })

  it('records the account the new person is, in the same act (FR-2.5)', async () => {
    const orch = await localOrchestrator()
    seedTrip()
    seedGeneratedRows(orch)

    const report = orch.tripLifecycle.addTravelerToTrip(TRIP_ID, 'Mia', 'u-mia')

    const added = useTripStore()
      .getTravelers(TRIP_ID)
      .find((t) => t.id === report?.travelerId)
    expect(added?.name).toBe('Mia')
    expect(added?.linked_user_id).toBe('u-mia')
    // And the plan still followed: the link is written around the refresh,
    // not instead of it.
    expect(pantsRows()).toHaveLength(3)
  })

  it('leaves the person unlinked when no account was picked', async () => {
    const orch = await localOrchestrator()
    seedTrip()

    const report = orch.tripLifecycle.addTravelerToTrip(TRIP_ID, 'Mia')

    const added = useTripStore()
      .getTravelers(TRIP_ID)
      .find((t) => t.id === report?.travelerId)
    expect(added?.linked_user_id).toBeNull()
  })

  it('does not multiply a shared position — one tent stays one tent', async () => {
    const orch = await localOrchestrator()
    seedTrip()
    seedGeneratedRows(orch)

    orch.tripLifecycle.addTravelerToTrip(TRIP_ID, 'Mia')

    const tents = useTripStore()
      .getItems(TRIP_ID)
      .filter((i) => i.source_item_id === TENT)
    expect(tents).toHaveLength(1)
  })
})

describe('a traveller change answers no group question (FR-27.4)', () => {
  /** The Vorlage drops the tent and raises the trousers; the trip has been asked and has not answered. */
  async function withOpenQuestion() {
    const orch = await localOrchestrator()
    seedTrip()
    seedGeneratedRows(orch)
    const tent = useTripStore()
      .getItems(TRIP_ID)
      .find((i) => i.source_item_id === TENT)!
    orch.comments.addPrepTask(TRIP_ID, tent.id, 'u1', 'Heringe zählen')
    const master = useMasterStore()
    const [pants, tentLine] = [RAINPANTS, TENT].map((id) =>
      master.getTemplateItems(TEMPLATE_ID).find((ti) => ti.item_id === id)!,
    )
    orch.masterData.updateTemplateItem(pants!, { quantity: 2 })
    orch.masterData.deleteTemplateItem(tentLine!.id)
    orch.groupRefresh.proposeTripRefresh(TRIP_ID)
    return { orch, tent }
  }

  function expectStillAsked(orch: ReturnType<typeof useSyncOrchestrator>, tentId: string) {
    const trips = useTripStore()
    expect(trips.getItems(TRIP_ID).map((i) => i.id)).toContain(tentId)
    expect(trips.getPrepTasks(TRIP_ID).map((task) => task.body)).toEqual(['Heringe zählen'])
    const open = orch.groupRefresh.refreshProposals.value[TRIP_ID]
    expect(open?.remove.map((r) => r.item.id)).toEqual([tentId])
    expect(open?.update.map((u) => u.item.assigned_traveler_id)).toContain('trv-x')
  }

  it('adding one gives them their rows and leaves the removal and the new amount open', async () => {
    const { orch, tent } = await withOpenQuestion()

    const report = orch.tripLifecycle.addTravelerToTrip(TRIP_ID, 'Mia')

    expect(report).toMatchObject({ added: 1, removed: 0, kept: 0 })
    expect(
      pantsRows()
        .filter((r) => r.assigned_traveler_id !== report!.travelerId)
        .map((r) => r.quantity),
    ).toEqual([1, 1])
    expect(pantsRows()).toHaveLength(3)
    expectStillAsked(orch, tent.id)
  })

  it('removing one takes their rows along and leaves the rest open', async () => {
    const { orch, tent } = await withOpenQuestion()

    const report = orch.tripLifecycle.removeTraveler(TRIP_ID, 'trv-z')

    expect(report).toMatchObject({ added: 0, removed: 1, kept: 0 })
    expect(pantsRows().map((r) => [r.assigned_traveler_id, r.quantity])).toEqual([['trv-x', 1]])
    expectStillAsked(orch, tent.id)
  })
})
