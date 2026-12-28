/**
 * The planner through the real orchestrator (§3.29, FR-29.9).
 *
 * Like the shopping module, the planner is handed to the orchestrator as a
 * `FeatureStore` and writes through the `ModuleHost`. These cases pin the
 * hand-over — the pull funnel, the write path, the idea's own cascade and
 * the trip's — and the two rules that live in the actions: one vote row per
 * person, and an undo that does not overwrite somebody else's move.
 */
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

import { installHarness, type Harness } from '@/__tests__/harness'
import { useSyncOrchestrator } from '@/composables/useSyncOrchestrator'
import { fixedClock, FIXED_NOW_ISO } from '@/__tests__/fixedClock'
import { IndexedDBPersistence } from '@/local/persistence'
import { useTripStore } from '@/stores/tripStore'
import type { IdeaPictures, ModuleHost } from '@/sync/featureModule'
import { TABLE } from '@/api/tables'
import { createPlannerActions, type IdeaFields } from '../actions'
import { voteTally } from '../domain/ideas'
import { LINK_NEW, LINK_OWN, LINK_ROW, ideaLinks } from '../domain/links'
import { plannerFeatureStore, usePlannerStore } from '../store'
import { cascadeOf } from '@/sync/cascade'
import { ideaPlanWrites } from '@/planner'

let harness: Harness

beforeEach(() => {
  harness = installHarness()
  globalThis.indexedDB = new IDBFactory()
})

function serverOrch() {
  return useSyncOrchestrator({
    baseUrl: 'http://localhost',
    getToken: () => null,
    features: [plannerFeatureStore()],
    now: fixedClock,
  })
}

function localOrch(persistence = new IndexedDBPersistence()) {
  return useSyncOrchestrator({
    baseUrl: '',
    getToken: () => null,
    local: persistence,
    features: [plannerFeatureStore()],
    now: fixedClock,
  })
}

const GORROPU: IdeaFields = {
  title: 'Schlucht Gola Gorropu',
  note: null,
  links: [{ kind: LINK_NEW, id: 'l-gorropu', url: 'https://gorropu.info', label: null }],
  tag: 'hiking',
  rainProof: false,
}

/**
 * The host with its picture channel recorded. The channel's own two modes
 * are `ideaImages.seam.spec.ts`'s; what is pinned here is what the planner
 * asks of it, and that a move or a delete is an ordinary trip write.
 */
function withPictures(host: ModuleHost) {
  const pictures = {
    add: vi.fn<IdeaPictures['add']>(() => Promise.resolve()),
    url: vi.fn<IdeaPictures['url']>(() => Promise.resolve(null)),
    forget: vi.fn<IdeaPictures['forget']>(() => Promise.resolve()),
  }
  return { host: { ...host, pictures }, pictures }
}

function pulledPicture(id: string, position: number) {
  return {
    seq: 2 + position,
    table: TABLE.ideaImages,
    id,
    deleted: false,
    row: { trip_id: 't1', idea_id: 'idea-1', image_hash: `h-${id}`, position },
  }
}

const pulledIdea = {
  seq: 1,
  table: TABLE.ideas,
  id: 'idea-1',
  deleted: false,
  row: {
    trip_id: 't1',
    author_id: 'user-sia',
    title: 'Museo Nivola',
    state: 'idea',
    rain_proof: 1,
  },
}

describe('Server Mode', () => {
  it('routes a pulled idea to the planner store, and to it alone', async () => {
    const orch = serverOrch()
    harness.mockPull([pulledIdea])

    await orch.drainTrip('t1')

    expect(usePlannerStore().getIdeas('t1')).toMatchObject([
      { id: 'idea-1', title: 'Museo Nivola', rain_proof: true, author_id: 'user-sia' },
    ])
    expect(useTripStore().getTripComments('t1')).toEqual([])
  })

  it('pushes a new idea on the trip’s partition, with my id standing in for the stamp', async () => {
    const orch = serverOrch()
    harness.mockDrain()

    createPlannerActions(orch.moduleHost, usePlannerStore()).addIdea('t1', GORROPU, 'user-andy')
    await orch.drainTrip('t1')

    expect(harness.pushedMutations()).toMatchObject([
      {
        op: 'insert',
        table: TABLE.ideas,
        fields: {
          trip_id: 't1',
          author_id: 'user-andy',
          title: 'Schlucht Gola Gorropu',
          link: 'https://gorropu.info',
          tag: 'hiking',
          rain_proof: 0,
          state: 'idea',
        },
      },
    ])
  })

  /*
   * FR-29.3: a vote is one row per person and idea. Withdrawing keeps the
   * row, so casting again updates it instead of asking the server for a
   * second one, which the UNIQUE constraint would refuse.
   */
  it('casts, withdraws and casts again on one row (FR-29.3)', async () => {
    const orch = serverOrch()
    harness.mockDrain()
    const plannerStore = usePlannerStore()
    const actions = createPlannerActions(orch.moduleHost, plannerStore)
    const id = actions.addIdea('t1', GORROPU, 'user-andy')!
    const tally = () => voteTally(id, plannerStore.getVotes('t1'), 'user-andy')

    actions.vote('t1', id, tally(), 'up', 'user-andy')
    expect(tally()).toMatchObject({ up: ['user-andy'], mine: 'up' })
    actions.vote('t1', id, tally(), null, 'user-andy')
    expect(tally()).toMatchObject({ up: [], mine: null })
    actions.vote('t1', id, tally(), 'down', 'user-andy')
    expect(tally()).toMatchObject({ down: ['user-andy'], mine: 'down' })
    await orch.drainTrip('t1')

    const votes = harness.pushedMutations().filter((m) => m.table === TABLE.ideaVotes)
    expect(votes.map((m) => m.op)).toEqual(['insert', 'upsert', 'upsert'])
    expect(new Set(votes.map((m) => m.id)).size).toBe(1)
    expect(plannerStore.getVotes('t1')).toHaveLength(1)
  })

  it('writes an edit field by field, so it overwrites nobody else’s', async () => {
    const orch = serverOrch()
    harness.mockDrain()
    const plannerStore = usePlannerStore()
    const actions = createPlannerActions(orch.moduleHost, plannerStore)
    const id = actions.addIdea('t1', GORROPU, 'user-andy')!

    actions.updateIdea(plannerStore.getIdea(id)!, {
      ...GORROPU,
      rainProof: true,
      note: '  ',
      openedLinks: plannerStore.getLinks('t1'),
    })
    await orch.drainTrip('t1')

    expect(harness.pushedMutations()[1]).toMatchObject({ op: 'upsert', fields: { rain_proof: 1 } })
    expect(Object.keys(harness.pushedMutations()[1]!.fields ?? {})).toEqual(['rain_proof'])
  })

  it('writes an idea’s further links row by row, and a move only where it lands (FR-29.22)', async () => {
    const orch = serverOrch()
    harness.mockDrain()
    const plannerStore = usePlannerStore()
    const actions = createPlannerActions(orch.moduleHost, plannerStore)
    const bus = { kind: LINK_NEW, id: 'l-bus', url: 'https://arst.sardegna.it', label: 'Bus' }
    const id = actions.addIdea('t1', { ...GORROPU, links: [...GORROPU.links, bus] }, 'user-andy')!
    await orch.drainTrip('t1')

    expect(harness.pushedMutations()).toMatchObject([
      {
        op: 'insert',
        table: TABLE.ideas,
        fields: { link: 'https://gorropu.info', link_label: null },
      },
      {
        op: 'insert',
        table: TABLE.ideaLinks,
        id: 'l-bus',
        fields: { idea_id: id, url: 'https://arst.sardegna.it', label: 'Bus', position: 1 },
      },
    ])

    harness.mockDrain()
    const idea = plannerStore.getIdea(id)!
    actions.updateIdea(idea, {
      ...GORROPU,
      openedLinks: plannerStore.getLinks('t1'),
      links: [
        { kind: LINK_ROW, id: 'l-bus', url: 'https://arst.sardegna.it', label: 'Bus' },
        { kind: LINK_OWN, id, url: 'https://gorropu.info', label: 'Schlucht' },
      ],
    })
    await orch.drainTrip('t1')

    expect(harness.pushedMutations().slice(2)).toEqual([
      expect.objectContaining({
        op: 'upsert',
        table: TABLE.ideas,
        fields: { link_label: 'Schlucht' },
      }),
      expect.objectContaining({ op: 'upsert', table: TABLE.ideaLinks, fields: { position: -1 } }),
    ])
  })

  /** A link row another device wrote, as a pull lands it. */
  function pulledLink(id: string, fields: Record<string, unknown>, deleted = false) {
    return {
      seq: 50,
      table: TABLE.ideaLinks,
      id,
      deleted,
      row: deleted ? null : { trip_id: 't1', idea_id: 'idea-x', label: null, ...fields },
    }
  }

  it('a save leaves the links another device changed while the sheet was open (FR-29.22, NFR-4.2a)', async () => {
    const orch = serverOrch()
    harness.mockDrain()
    const plannerStore = usePlannerStore()
    const actions = createPlannerActions(orch.moduleHost, plannerStore)
    const bus = { kind: LINK_NEW, id: 'l-bus', url: 'https://arst.sardegna.it', label: 'Bus' }
    const id = actions.addIdea('t1', { ...GORROPU, links: [...GORROPU.links, bus] }, 'user-andy')!
    await orch.drainTrip('t1')
    harness.mockDrain()
    // The sheet opens: its drafts and the rows they were read from.
    const idea = plannerStore.getIdea(id)!
    const openedLinks = [...plannerStore.getLinks('t1')]
    const drafts = ideaLinks(idea, openedLinks).map(({ kind, id: linkId, url, label }) => ({
      kind,
      id: linkId,
      url,
      label,
    }))
    // Meanwhile another device adds a link and relabels the bus.
    plannerStore.applyChanges([
      pulledLink('l-ferry', { idea_id: id, url: 'https://ferry.example', position: 2 }),
      pulledLink('l-bus', {
        idea_id: id,
        url: 'https://arst.sardegna.it',
        label: 'Bus 605',
        position: 1,
      }),
    ] as never)

    actions.updateIdea(idea, { ...GORROPU, title: 'Gorropu', links: drafts, openedLinks })
    await orch.drainTrip('t1')

    expect(harness.pushedMutations().slice(2)).toEqual([
      expect.objectContaining({ op: 'upsert', table: TABLE.ideas, fields: { title: 'Gorropu' } }),
    ])
    expect(plannerStore.getLinks('t1').map((l) => [l.id, l.label])).toEqual(
      expect.arrayContaining([
        ['l-bus', 'Bus 605'],
        ['l-ferry', null],
      ]),
    )
  })

  it('a save does not bring back a link another device deleted, nor edit it into being (FR-29.22)', async () => {
    const orch = serverOrch()
    harness.mockDrain()
    const plannerStore = usePlannerStore()
    const actions = createPlannerActions(orch.moduleHost, plannerStore)
    const bus = { kind: LINK_NEW, id: 'l-bus', url: 'https://arst.sardegna.it', label: 'Bus' }
    const id = actions.addIdea('t1', { ...GORROPU, links: [...GORROPU.links, bus] }, 'user-andy')!
    await orch.drainTrip('t1')
    harness.mockDrain()
    const idea = plannerStore.getIdea(id)!
    const openedLinks = [...plannerStore.getLinks('t1')]
    plannerStore.applyChanges([pulledLink('l-bus', {}, true)] as never)

    const kept = { kind: LINK_ROW, id: 'l-bus', url: 'https://arst.sardegna.it', label: 'Bus' }
    actions.updateIdea(idea, { ...GORROPU, links: [GORROPU.links[0]!, kept], openedLinks })
    actions.updateIdea(idea, {
      ...GORROPU,
      links: [GORROPU.links[0]!, { ...kept, label: 'Bus 605' }],
      openedLinks,
    })
    await orch.drainTrip('t1')

    expect(harness.pushedMutations().slice(2)).toEqual([])
    expect(plannerStore.getLinks('t1')).toEqual([])
  })

  /* FR-29.4: an edit writes the words and when, and nothing for a blank or unchanged body. */
  it('edits a word by its body and time alone', async () => {
    const orch = serverOrch()
    harness.mockDrain()
    const plannerStore = usePlannerStore()
    const actions = createPlannerActions(orch.moduleHost, plannerStore)
    const id = actions.addIdea('t1', GORROPU, 'user-andy')!
    actions.addComment('t1', id, 'Mit Guide', 'user-andy')
    const word = () => plannerStore.getComments('t1')[0]!

    actions.editComment(word(), '  ')
    actions.editComment(word(), 'Mit Guide')
    actions.editComment(word(), 'Nur mit Guide')
    await orch.drainTrip('t1')

    expect(word()).toMatchObject({ body: 'Nur mit Guide' })
    expect(word().edited_at).toBe(FIXED_NOW_ISO)
    const edits = harness
      .pushedMutations()
      .filter((m) => m.table === TABLE.ideaComments && m.op === 'upsert')
    expect(edits).toHaveLength(1)
    expect(Object.keys(edits[0]!.fields ?? {}).sort()).toEqual(['body', 'edited_at'])
  })

  /* FR-29.2: an undo gives the old state back only while nobody has moved the idea since. */
  it('undoes a move, but not over a later one', () => {
    const orch = serverOrch()
    harness.mockDrain()
    const plannerStore = usePlannerStore()
    const actions = createPlannerActions(orch.moduleHost, plannerStore)
    const id = actions.addIdea('t1', GORROPU, 'user-andy')!

    const undo = actions.setState(plannerStore.getIdea(id)!, 'shortlisted')
    undo()
    expect(plannerStore.getIdea(id)?.state).toBe('idea')

    const stale = actions.setState(plannerStore.getIdea(id)!, 'shortlisted')
    actions.setState(plannerStore.getIdea(id)!, 'done')
    stale()
    expect(plannerStore.getIdea(id)?.state).toBe('done')
  })

  it('a trip’s tombstone takes its ideas, votes and words off the device', async () => {
    const orch = serverOrch()
    harness.mockDrain()
    const plannerStore = usePlannerStore()
    const actions = createPlannerActions(orch.moduleHost, plannerStore)
    const id = actions.addIdea('t1', GORROPU, 'user-andy')!
    actions.vote('t1', id, voteTally(id, [], 'user-andy'), 'up', 'user-andy')
    actions.addComment('t1', id, 'Nur mit Guide', 'user-andy')

    harness.mockPull([{ seq: 9, table: TABLE.trips, id: 't1', deleted: true, row: null }])
    await orch.drainMaster()

    expect([
      plannerStore.getIdeas('t1'),
      plannerStore.getVotes('t1'),
      plannerStore.getComments('t1'),
    ]).toEqual([[], [], []])
  })
})

describe('the day plan (FR-29.14, FR-29.15)', () => {
  /* FR-29.14: a day and a time, written as the fields that change; no day takes the time with it. */
  it('plans an idea on a day and takes the day away again', async () => {
    const orch = serverOrch()
    harness.mockDrain()
    const plannerStore = usePlannerStore()
    const actions = createPlannerActions(orch.moduleHost, plannerStore)
    const id = actions.addIdea('t1', GORROPU, 'user-andy')!
    const idea = () => plannerStore.getIdea(id)!

    actions.planIdea(idea(), '2026-07-14', '09:00')
    expect(idea()).toMatchObject({ planned_on: '2026-07-14', planned_at: '09:00' })
    actions.planIdea(idea(), '2026-07-14', '09:00')
    actions.planIdea(idea(), null, '09:00')
    expect(idea()).toMatchObject({ planned_on: null, planned_at: null })
    await orch.drainTrip('t1')

    const plans = harness.pushedMutations().filter((m) => m.op === 'upsert')
    expect(plans.map((m) => m.fields)).toEqual([
      { planned_on: '2026-07-14', planned_at: '09:00' },
      { planned_on: null, planned_at: null },
    ])
  })

  /*
   * FR-29.15: the port the packing side reaches when an excursion made from an
   * idea is deleted — the idea keeps its state, loses its day, and an idea
   * this device does not hold is no write.
   */
  it('takes an idea’s day away for the packing side, and writes nothing for one it lacks', async () => {
    const orch = serverOrch()
    harness.mockDrain()
    const plannerStore = usePlannerStore()
    const actions = createPlannerActions(orch.moduleHost, plannerStore)
    const id = actions.addIdea('t1', GORROPU, 'user-andy')!
    actions.planIdea(plannerStore.getIdea(id)!, '2026-07-14', '09:00')
    const port = ideaPlanWrites(orch.moduleHost)

    port.unplan('t1', id)
    port.unplan('t1', 'idea-unknown')

    expect(plannerStore.getIdea(id)).toMatchObject({
      state: 'idea',
      planned_on: null,
      planned_at: null,
    })
    await orch.drainTrip('t1')
    const plans = harness.pushedMutations().filter((m) => m.op === 'upsert')
    expect(plans.map((m) => [m.id, m.fields])).toEqual([
      [id, { planned_on: '2026-07-14', planned_at: '09:00' }],
      [id, { planned_on: null, planned_at: null }],
    ])
  })

  it('writes an entry of its own, edits it field by field and deletes it', async () => {
    const orch = serverOrch()
    harness.mockDrain()
    const plannerStore = usePlannerStore()
    const actions = createPlannerActions(orch.moduleHost, plannerStore)

    expect(
      actions.addDayEntry('t1', '2026-07-14', { title: '  ', note: null, time: null }, null),
    ).toBeNull()
    const id = actions.addDayEntry(
      't1',
      '2026-07-14',
      { title: 'Tisch Su Gologone', note: '4 Personen', time: '19:30' },
      'user-andy',
    )!
    const entry = () => plannerStore.getDayEntry(id)!
    actions.updateDayEntry(entry(), {
      title: 'Tisch Su Gologone',
      note: '4 Personen',
      time: '20:00',
    })
    expect(entry()).toMatchObject({ at_time: '20:00', title: 'Tisch Su Gologone' })
    actions.removeDayEntry(entry())
    expect(plannerStore.getDayEntries('t1')).toEqual([])
    await orch.drainTrip('t1')

    expect(harness.pushedMutations().map((m) => [m.table, m.op, m.fields])).toEqual([
      [
        TABLE.dayEntries,
        'insert',
        {
          trip_id: 't1',
          author_id: 'user-andy',
          on_date: '2026-07-14',
          at_time: '19:30',
          title: 'Tisch Su Gologone',
          note: '4 Personen',
        },
      ],
      [TABLE.dayEntries, 'upsert', { at_time: '20:00' }],
      [TABLE.dayEntries, 'delete', undefined],
    ])
  })

  it('an entry gains a connection, keeps its own title, and is a note again without it (FR-29.18)', async () => {
    const orch = serverOrch()
    harness.mockDrain()
    const plannerStore = usePlannerStore()
    const actions = createPlannerActions(orch.moduleHost, plannerStore)
    const legs = [
      {
        from: 'Luzern',
        to: 'Hergiswil Matt',
        dep: '2026-07-16T08:06',
        arr: '2026-07-16T08:31',
        line: 'S 4',
        mode: 'train' as const,
        fromAt: [47.05, 8.31] as [number, number],
        toAt: [46.99, 8.3] as [number, number],
      },
    ]
    const id = actions.addDayEntry(
      't1',
      '2026-07-14',
      { title: 'Glasi Hergiswil', note: null, time: '09:30' },
      'user-andy',
    )!
    const entry = () => plannerStore.getDayEntry(id)!

    actions.updateDayEntry(entry(), {
      title: 'Glasi Hergiswil',
      note: null,
      time: '09:30',
      connection: { legs, link: null },
    })
    expect(entry()).toMatchObject({
      kind: 'connection',
      title: 'Glasi Hergiswil',
      at_time: '09:30',
      on_date: '2026-07-16',
      legs,
    })

    actions.updateDayEntry(entry(), {
      title: 'Glasi Hergiswil',
      note: null,
      time: '09:30',
      connection: null,
    })
    expect(entry()).toMatchObject({ kind: 'note', legs: null, link: null })
    await orch.drainTrip('t1')

    expect(
      harness
        .pushedMutations()
        .slice(1)
        .map((m) => m.fields),
    ).toEqual([
      { kind: 'connection', legs: JSON.stringify(legs), on_date: '2026-07-16' },
      { kind: 'note', legs: null },
    ])
  })

  it('a new entry with a connection and no time stands at its first departure (FR-29.18)', async () => {
    const orch = serverOrch()
    harness.mockDrain()
    const plannerStore = usePlannerStore()
    const actions = createPlannerActions(orch.moduleHost, plannerStore)
    const legs = [
      {
        from: 'Spiez',
        to: 'Kandersteg',
        dep: '2026-07-14T08:06',
        arr: '2026-07-14T08:34',
        line: 'RE',
      },
    ]
    const id = actions.addDayEntry(
      't1',
      '2026-07-14',
      { title: '', note: null, time: null, connection: { legs, link: null } },
      null,
      { excursionId: 'exc-1', role: 'out' },
    )!

    expect(plannerStore.getDayEntry(id)).toMatchObject({
      kind: 'connection',
      title: 'Spiez → Kandersteg',
      at_time: '08:06',
      excursion_id: 'exc-1',
      excursion_role: 'out',
    })
  })

  it('an entry names whom it is for, row by row, and nobody named is everybody again (FR-29.15)', async () => {
    const orch = serverOrch()
    harness.mockDrain()
    const plannerStore = usePlannerStore()
    const actions = createPlannerActions(orch.moduleHost, plannerStore)
    const whom = () =>
      plannerStore
        .getDayEntryTravelers('t1')
        .map((row) => row.traveler_id)
        .sort()

    const id = actions.addDayEntry(
      't1',
      '2026-07-15',
      { title: 'Coiffeur', note: null, time: '10:30', travelerIds: ['tr-sia'] },
      null,
    )!
    const entry = () => plannerStore.getDayEntry(id)!
    expect(whom()).toEqual(['tr-sia'])

    actions.updateDayEntry(entry(), {
      title: 'Coiffeur',
      note: null,
      time: '10:30',
      travelerIds: ['tr-sia', 'tr-leo'],
      openedTravelerIds: ['tr-sia'],
    })
    expect(whom()).toEqual(['tr-leo', 'tr-sia'])

    actions.updateDayEntry(entry(), { title: 'Coiffeur', note: null, time: '10:30' })
    expect(whom()).toEqual(['tr-leo', 'tr-sia'])

    actions.updateDayEntry(entry(), {
      title: 'Coiffeur',
      note: null,
      time: '10:30',
      travelerIds: null,
      openedTravelerIds: ['tr-sia', 'tr-leo'],
    })
    expect(whom()).toEqual([])
    await orch.drainTrip('t1')

    expect(
      harness.pushedMutations().map((m) => [m.table, m.op, m.fields?.['traveler_id']]),
    ).toEqual([
      [TABLE.dayEntries, 'insert', undefined],
      [TABLE.dayEntryTravelers, 'insert', 'tr-sia'],
      [TABLE.dayEntryTravelers, 'insert', 'tr-leo'],
      [TABLE.dayEntryTravelers, 'delete', undefined],
      [TABLE.dayEntryTravelers, 'delete', undefined],
    ])
  })

  it('a save adds and removes only the people the user did, and keeps whom another device named (FR-29.15, NFR-4.2a)', async () => {
    const orch = serverOrch()
    harness.mockDrain()
    const plannerStore = usePlannerStore()
    const actions = createPlannerActions(orch.moduleHost, plannerStore)
    const whom = () =>
      plannerStore
        .getDayEntryTravelers('t1')
        .map((row) => row.traveler_id)
        .sort()
    const id = actions.addDayEntry(
      't1',
      '2026-07-15',
      { title: 'Coiffeur', note: null, time: '10:30', travelerIds: ['tr-sia', 'tr-leo'] },
      null,
    )!
    await orch.drainTrip('t1')
    harness.mockDrain()
    // Opened on Sia and Leo; meanwhile another device names Mia too.
    plannerStore.applyChanges([
      {
        seq: 70,
        table: TABLE.dayEntryTravelers,
        id: 'det-mia',
        deleted: false,
        row: { trip_id: 't1', day_entry_id: id, traveler_id: 'tr-mia' },
      },
    ] as never)

    actions.updateDayEntry(plannerStore.getDayEntry(id)!, {
      title: 'Coiffeur',
      note: null,
      time: '10:30',
      travelerIds: ['tr-sia', 'tr-ben'],
      openedTravelerIds: ['tr-sia', 'tr-leo'],
    })
    await orch.drainTrip('t1')

    expect(whom()).toEqual(['tr-ben', 'tr-mia', 'tr-sia'])
    expect(
      harness
        .pushedMutations()
        .slice(3)
        .map((m) => [m.op, m.fields?.['traveler_id']]),
    ).toEqual([
      ['delete', undefined],
      ['insert', 'tr-ben'],
    ])
  })

  it('a deleted entry takes whom it was for with it, in one mutation (FR-29.15)', async () => {
    const orch = serverOrch()
    harness.mockDrain()
    const plannerStore = usePlannerStore()
    const actions = createPlannerActions(orch.moduleHost, plannerStore)
    const id = actions.addDayEntry(
      't1',
      '2026-07-15',
      { title: 'Kinderclub', note: null, time: '09:00', travelerIds: ['tr-leo'] },
      null,
    )!
    await orch.drainTrip('t1')
    harness.mockDrain()

    actions.removeDayEntry(plannerStore.getDayEntry(id)!)
    await orch.drainTrip('t1')

    expect(plannerStore.getDayEntryTravelers('t1')).toEqual([])
    expect(
      harness
        .pushedMutations()
        .slice(2)
        .map((m) => [m.table, m.op]),
    ).toEqual([[TABLE.dayEntries, 'delete']])
  })

  it('a traveller taken off the trip is named by the planner’s cascade (FR-29.15)', () => {
    const orch = serverOrch()
    const plannerStore = usePlannerStore()
    const actions = createPlannerActions(orch.moduleHost, plannerStore)
    actions.addDayEntry(
      't1',
      '2026-07-15',
      { title: 'Coiffeur', note: null, time: null, travelerIds: ['tr-sia', 'tr-leo'] },
      null,
    )
    const sia = plannerStore.getDayEntryTravelers('t1').find((row) => row.traveler_id === 'tr-sia')!

    expect(cascadeOf(TABLE.travelers, 'tr-sia', plannerFeatureStore(plannerStore))).toEqual([
      { table: TABLE.dayEntryTravelers, id: sia.id },
    ])
  })

  it('a trip’s tombstone takes its day entries off the device', async () => {
    const orch = serverOrch()
    harness.mockDrain()
    const plannerStore = usePlannerStore()
    const actions = createPlannerActions(orch.moduleHost, plannerStore)
    actions.addDayEntry('t1', '2026-07-14', { title: 'Mietauto', note: null, time: null }, null)

    harness.mockPull([{ seq: 9, table: TABLE.trips, id: 't1', deleted: true, row: null }])
    await orch.drainMaster()

    expect(plannerStore.getDayEntries('t1')).toEqual([])
  })
})

describe('pictures (FR-29.5)', () => {
  it('routes a pulled picture to the planner store', async () => {
    const orch = serverOrch()
    harness.mockPull([pulledIdea, pulledPicture('ii-1', 0)])

    await orch.drainTrip('t1')

    expect(usePlannerStore().getImages('t1')).toEqual([
      { id: 'ii-1', trip_id: 't1', idea_id: 'idea-1', image_hash: 'h-ii-1', position: 0 },
    ])
  })

  it('adds a picture behind the last one, and a fifth not at all', async () => {
    const orch = serverOrch()
    harness.mockPull([pulledIdea, pulledPicture('ii-1', 0), pulledPicture('ii-2', 2)])
    await orch.drainTrip('t1')
    const plannerStore = usePlannerStore()
    const { host, pictures } = withPictures(orch.moduleHost)
    const actions = createPlannerActions(host, plannerStore)
    const source = new Blob(['photo'])

    expect(await actions.addPicture(plannerStore.getIdea('idea-1')!, source)).toBe(true)
    expect(pictures.add).toHaveBeenCalledWith(
      { id: expect.any(String), trip_id: 't1', idea_id: 'idea-1', position: 3 },
      source,
    )

    harness.mockPull([pulledPicture('ii-3', 3), pulledPicture('ii-4', 4)])
    await orch.drainTrip('t1')
    pictures.add.mockClear()
    expect(await actions.addPicture(plannerStore.getIdea('idea-1')!, source)).toBe(false)
    expect(pictures.add).not.toHaveBeenCalled()
  })

  /* FR-29.16: a link's picture comes in the background, and only to an idea without one. */
  it('adds a link’s picture only where the idea still has none when it arrives', async () => {
    const orch = serverOrch()
    harness.mockPull([pulledIdea])
    await orch.drainTrip('t1')
    const plannerStore = usePlannerStore()
    const { host, pictures } = withPictures(orch.moduleHost)
    const actions = createPlannerActions(host, plannerStore)
    const source = new Blob(['from the page'])

    expect(await actions.addLinkPicture('idea-1', source)).toBe(true)
    expect(pictures.add).toHaveBeenCalledTimes(1)

    harness.mockPull([pulledPicture('ii-1', 0)])
    await orch.drainTrip('t1')
    expect(await actions.addLinkPicture('idea-1', source)).toBe(false)
    expect(await actions.addLinkPicture('idea-gone', source)).toBe(false)
    expect(pictures.add).toHaveBeenCalledTimes(1)
  })

  /* FR-29.16: the idea shows its link's picture coming, until it is there — or is not coming after all. */
  it('marks the picture coming while it is awaited, and quietly not when it fails', async () => {
    const orch = serverOrch()
    harness.mockPull([pulledIdea])
    await orch.drainTrip('t1')
    const plannerStore = usePlannerStore()
    const { host, pictures } = withPictures(orch.moduleHost)
    const actions = createPlannerActions(host, plannerStore)

    let deliver: (blob: Blob | null) => void = () => {}
    const waiting = actions.awaitLinkPicture(
      'idea-1',
      new Promise<Blob | null>((resolve) => (deliver = resolve)),
    )
    expect(plannerStore.pictureComing('idea-1')).toBe(true)
    deliver(new Blob(['from the page']))
    await waiting
    expect(plannerStore.pictureComing('idea-1')).toBe(false)
    expect(pictures.add).toHaveBeenCalledTimes(1)

    await actions.awaitLinkPicture('idea-1', Promise.reject(new Error('offline')))
    expect(plannerStore.pictureComing('idea-1')).toBe(false)
  })

  it('makes a picture the cover by moving only what has to move', async () => {
    const orch = serverOrch()
    harness.mockPull([
      pulledIdea,
      pulledPicture('ii-a', 0),
      pulledPicture('ii-b', 1),
      pulledPicture('ii-c', 2),
    ])
    await orch.drainTrip('t1')
    harness.mockDrain()
    const plannerStore = usePlannerStore()
    const actions = createPlannerActions(withPictures(orch.moduleHost).host, plannerStore)

    actions.makeCover(plannerStore.getIdea('idea-1')!, 'ii-b')
    await orch.drainTrip('t1')

    expect(harness.pushedMutations()).toMatchObject([
      { op: 'upsert', table: TABLE.ideaImages, id: 'ii-b', fields: { position: 0 } },
      { op: 'upsert', table: TABLE.ideaImages, id: 'ii-a', fields: { position: 1 } },
    ])
    expect(
      plannerStore
        .getImages('t1')
        .sort((a, b) => a.position - b.position)
        .map((image) => image.id),
    ).toEqual(['ii-b', 'ii-a', 'ii-c'])
  })

  it('removes a picture as a trip write and lets its bytes go', async () => {
    const orch = serverOrch()
    harness.mockPull([pulledIdea, pulledPicture('ii-1', 0)])
    await orch.drainTrip('t1')
    harness.mockDrain()
    const plannerStore = usePlannerStore()
    const { host, pictures } = withPictures(orch.moduleHost)

    createPlannerActions(host, plannerStore).removePicture(plannerStore.getImages('t1')[0]!)
    await orch.drainTrip('t1')

    expect(harness.pushedMutations()).toMatchObject([
      { op: 'delete', table: TABLE.ideaImages, id: 'ii-1' },
    ])
    expect(plannerStore.getImages('t1')).toEqual([])
    expect(pictures.forget).toHaveBeenCalledWith(['ii-1'])
  })

  it('a deleted idea takes its pictures with it', async () => {
    const orch = serverOrch()
    harness.mockPull([pulledIdea, pulledPicture('ii-1', 0)])
    await orch.drainTrip('t1')
    harness.mockDrain()
    const plannerStore = usePlannerStore()
    const { host, pictures } = withPictures(orch.moduleHost)

    createPlannerActions(host, plannerStore).removeIdea(plannerStore.getIdea('idea-1')!)

    expect(plannerStore.getImages('t1')).toEqual([])
    expect(pictures.forget).toHaveBeenCalledWith(['ii-1'])
  })
})

describe('Local Mode', () => {
  it('an idea with its vote and its words survives a restart', async () => {
    const persistence = new IndexedDBPersistence()
    const first = localOrch(persistence)
    await first.connect()
    const actions = createPlannerActions(first.moduleHost, usePlannerStore())
    const id = actions.addIdea('t1', GORROPU, null)!
    actions.addComment('t1', id, 'Festes Schuhwerk', null)
    await persistence.whenSettled()

    setActivePinia(createPinia())
    await localOrch(new IndexedDBPersistence()).connect()

    const plannerStore = usePlannerStore()
    expect(plannerStore.getIdeas('t1').map((idea) => idea.title)).toEqual(['Schlucht Gola Gorropu'])
    expect(plannerStore.getComments('t1').map((comment) => comment.body)).toEqual([
      'Festes Schuhwerk',
    ])
  })

  /*
   * FR-29.2: Local Mode has no server to cascade, and the disk deletes only
   * the keys it is handed — so the idea's delete names its votes and words.
   */
  it('deleting an idea takes its votes and words off the disk (C-3a)', async () => {
    const persistence = new IndexedDBPersistence()
    const orch = localOrch(persistence)
    await orch.connect()
    const plannerStore = usePlannerStore()
    const actions = createPlannerActions(orch.moduleHost, plannerStore)
    const id = actions.addIdea('t1', GORROPU, null)!
    actions.vote('t1', id, voteTally(id, [], null), 'up', null)
    actions.addComment('t1', id, 'Festes Schuhwerk', null)
    await persistence.whenSettled()

    actions.removeIdea(plannerStore.getIdea(id)!)
    await persistence.whenSettled()

    expect((await persistence.load()).map((row) => row.table)).toEqual([])
    expect([
      plannerStore.getIdeas('t1'),
      plannerStore.getVotes('t1'),
      plannerStore.getComments('t1'),
    ]).toEqual([[], [], []])
  })

  it('an idea’s links survive a restart in their order, and go with their idea (FR-29.22, C-3a)', async () => {
    const persistence = new IndexedDBPersistence()
    const first = localOrch(persistence)
    await first.connect()
    const bus = { kind: LINK_NEW, id: 'l-bus', url: 'https://arst.sardegna.it', label: 'Bus' }
    const id = createPlannerActions(first.moduleHost, usePlannerStore()).addIdea(
      't1',
      { ...GORROPU, links: [bus, ...GORROPU.links] },
      null,
    )!
    await persistence.whenSettled()

    setActivePinia(createPinia())
    const reopened = new IndexedDBPersistence()
    const second = localOrch(reopened)
    await second.connect()
    const plannerStore = usePlannerStore()
    const idea = plannerStore.getIdea(id)!
    expect(ideaLinks(idea, plannerStore.getLinks('t1')).map((l) => l.url)).toEqual([
      'https://arst.sardegna.it',
      'https://gorropu.info',
    ])

    createPlannerActions(second.moduleHost, plannerStore).removeIdea(idea)
    await reopened.whenSettled()

    expect(plannerStore.getLinks('t1')).toEqual([])
    expect((await reopened.load()).map((row) => row.table)).toEqual([])
  })

  it('a deleted trip takes its ideas off the device (C-3a)', async () => {
    const persistence = new IndexedDBPersistence()
    await persistence.save([
      {
        seq: 0,
        table: TABLE.trips,
        id: 't1',
        deleted: false,
        row: { name: 'Engadin', year: 2026 },
      },
      { ...pulledIdea, seq: 0 },
    ])

    const orch = localOrch(persistence)
    await orch.connect()
    orch.tripLifecycle.deleteTrip('t1')
    await persistence.whenSettled()

    expect((await persistence.load()).map((r) => `${r.table}/${r.id}`)).toEqual([])
    expect(usePlannerStore().getIdeas('t1')).toEqual([])
  })
})
