/**
 * The trip's own life runs on a context and three named group edges (R-4).
 *
 * What each action does to the rows is specified in
 * `composables/__tests__/tripProperties.spec.ts` and `groupToTrip.spec.ts`.
 * What is asserted here is the seam: that each edge is actually wired and not
 * a dead parameter, that the two partitions stay apart, and that the guards
 * a store is reachable past — a trip that is not loaded, a trip that has
 * already started — still hold with no orchestrator around them.
 */
// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

import { createTripLifecycleActions } from '../actions/tripLifecycle'
import { createCommentActions } from '../actions/comments'
import { createPackingActions } from '../actions/packing'
import { createGroupRefreshActions } from '../actions/groupRefresh'
import {
  changesOf,
  makeSeamContext,
  pullIn,
  type Recorded,
  paintedRow,
  SEAM_NOW_ISO,
  type SeamContext,
} from './seamContext'
import { TABLE } from '@/api/tables'
import { TRIP_STATUS_ACTIVE, TRIP_STATUS_ARCHIVED } from '@/types/domain'

const TRIP_ID = 'trip-1'
const GROUP_ID = 'grp-1'
const ITEM_ID = 'item-kamera'
const TRAVELER_ID = 'trav-1'

/** After the seam context's clock, so the trip still follows its groups. */
const TRIP_END = '2026-09-08'

let queued: Recorded[]
let ctx: SeamContext

function build(ctx: SeamContext) {
  const comments = createCommentActions(ctx)
  return createTripLifecycleActions(ctx, {
    comments,
    packing: createPackingActions(ctx),
    groupRefresh: createGroupRefreshActions(ctx, { comments }),
  })
}

function seedTrip(status = 'planning') {
  pullIn(ctx.tripStore, TABLE.trips, TRIP_ID, {
    name: 'Samedan',
    year: 2026,
    status,
    end_date: TRIP_END,
  })
}

/** One group carrying one position, with an FR-27.7 task on it. */
function seedGroup(assignment = 'trip_global') {
  pullIn(ctx.masterStore, TABLE.templates, GROUP_ID, {
    name: 'Makro Fotografie',
    kind: 'group',
    owner_id: 'u1',
  })
  pullIn(ctx.masterStore, TABLE.items, ITEM_ID, {
    name: 'Kamera',
    weight_grams: 780,
  })
  pullIn(ctx.masterStore, TABLE.templateItems, 'pos-1', {
    template_id: GROUP_ID,
    item_id: ITEM_ID,
    quantity: 1,
    assignment,
    dedup: 'max',
    default_mode: 'pack',
    late_packer: 0,
  })
  pullIn(ctx.masterStore, TABLE.templateItemTasks, 'task-1', {
    template_item_id: 'pos-1',
    task: 'Akku laden',
  })
}

const tablesQueued = () => queued.flatMap((q) => q.muts).map((m) => m.mutation.table)

beforeEach(() => {
  setActivePinia(createPinia())
  ;({ ctx, queued } = makeSeamContext())
})

describe('createTripLifecycleActions without an orchestrator', () => {
  it('updateTrip writes the whole row on the master partition', () => {
    seedTrip()

    build(ctx).updateTrip(TRIP_ID, { name: 'Samedan Winter' })

    expect(queued).toHaveLength(1)
    expect(queued[0]!.type).toBe('master')
    // The paint is the row plus the edit — a field the builder forgot is
    // blanked on every unrelated edit, and no pull comes to fix it in
    // Local Mode (PR #158).
    expect(paintedRow(queued[0]!.muts[0]!)).toMatchObject({
      name: 'Samedan Winter',
      year: 2026,
    })
  })

  it('addGroupToTrip writes the row, the FR-27.7 task and the source registration', () => {
    seedTrip()
    seedGroup()

    const report = build(ctx).addGroupToTrip(TRIP_ID, GROUP_ID)

    expect(report).toMatchObject({ groupName: 'Makro Fotografie', added: 1 })
    // Each of the three is a different edge: the row is this group's own
    // write, the preparation goes through the comment group, and the registration
    // is the master-partition half (P-3).
    expect(tablesQueued()).toContain(TABLE.tripItems)
    expect(tablesQueued()).toContain(TABLE.comments)
    const source = queued.find((q) => q.muts[0]!.mutation.table === TABLE.tripTemplateSources)
    expect(source?.type).toBe('master')
  })

  it('addGroupToTrip refuses while the trip’s own rows are not on the device', () => {
    const { ctx: unloaded, queued: writes } = makeSeamContext({
      tripDataLoaded: () => false,
    })
    pullIn(unloaded.tripStore, TABLE.trips, TRIP_ID, {
      name: 'Samedan',
      year: 2026,
    })
    pullIn(unloaded.masterStore, TABLE.templates, GROUP_ID, {
      name: 'Makro Fotografie',
      kind: 'group',
      owner_id: 'u1',
    })

    expect(build(unloaded).addGroupToTrip(TRIP_ID, GROUP_ID)).toBeNull()
    expect(writes).toEqual([])
  })

  it('adding a traveller lets the plan follow through the refresh group', () => {
    seedTrip()
    seedGroup('per_person')
    pullIn(ctx.tripStore, TABLE.tripTemplateSources, 'src-1', {
      trip_id: TRIP_ID,
      template_id: GROUP_ID,
    })

    const report = build(ctx).addTravelerToTrip(TRIP_ID, 'Andrea')

    // The roster write is this group's; the rows that follow are FR-27.4's,
    // reached through the edge rather than expanded a second way here.
    expect(tablesQueued()).toContain(TABLE.travelers)
    expect(tablesQueued()).toContain(TABLE.tripItems)
    expect(report?.added).toBe(1)
  })

  it('links a new traveller *after* the per-person rows their arrival generates', () => {
    seedTrip()
    seedGroup()
    // A per-person position beside the shared one: its generated row is what
    // carries an `assigned_traveler_id`, and so the thing the server would
    // notify the linked account about.
    pullIn(ctx.masterStore, TABLE.templateItems, 'pos-2', {
      template_id: GROUP_ID,
      item_id: ITEM_ID,
      quantity: 1,
      assignment: 'per_person',
      dedup: 'max',
      default_mode: 'pack',
      late_packer: 0,
    })
    pullIn(ctx.tripStore, TABLE.tripTemplateSources, 'src-1', {
      trip_id: TRIP_ID,
      template_id: GROUP_ID,
    })

    build(ctx).addTravelerToTrip(TRIP_ID, 'Andrea', 'u-andrea')

    const writes = queued.flatMap((q) => q.muts).map((m) => m.mutation)
    const roster = writes.filter((m) => m.table === TABLE.travelers)
    // Two writes, not one: the insert carries no account, the link that
    // follows carries it. Inserted linked, every generated row in between
    // would have earned `u-andrea` its own delegation notification.
    expect(roster).toHaveLength(2)
    expect(roster[0]!.fields?.['linked_user_id'] ?? null).toBeNull()
    expect(roster[1]!.fields).toMatchObject({ linked_user_id: 'u-andrea' })

    const tables = writes.map((m) => m.table)
    expect(tables.indexOf(TABLE.tripItems)).toBeGreaterThan(tables.indexOf(TABLE.travelers))
    expect(tables.lastIndexOf(TABLE.travelers)).toBeGreaterThan(tables.lastIndexOf(TABLE.tripItems))
  })

  it('removing a traveller detaches their packed row through the packing group', () => {
    seedTrip()
    pullIn(ctx.tripStore, TABLE.travelers, TRAVELER_ID, {
      trip_id: TRIP_ID,
      name: 'Andrea',
    })
    pullIn(ctx.tripStore, TABLE.tripItems, 'ti-1', {
      trip_id: TRIP_ID,
      name: 'Kamera',
      quantity: 1,
      packed_count: 1,
      state: 'packed',
      mode: 'pack',
      assigned_traveler_id: TRAVELER_ID,
    })

    build(ctx).removeTraveler(TRIP_ID, TRAVELER_ID)

    // Default, not `includePacked`: the row stays and loses its assignment,
    // which is the packing group's write, not a delete.
    const detach = queued.find((q) => q.muts[0]!.mutation.table === TABLE.tripItems)
    expect(detach?.muts[0]!.mutation.fields).toMatchObject({
      assigned_traveler_id: null,
    })
    expect(detach?.muts[0]!.mutation.op).not.toBe('delete')
  })

  it('removeTraveler refuses once the trip has started (FR-2.7)', () => {
    seedTrip('active')
    pullIn(ctx.tripStore, TABLE.travelers, TRAVELER_ID, {
      trip_id: TRIP_ID,
      name: 'Andrea',
    })

    // The control is disabled on a started trip; this is the second line,
    // and it exists because a store is reachable from more than one screen.
    expect(build(ctx).removeTraveler(TRIP_ID, TRAVELER_ID)).toBeNull()
    expect(queued).toEqual([])
  })

  it('the status trio names the trip’s own vocabulary', () => {
    seedTrip()
    const actions = build(ctx)

    actions.activateTrip(TRIP_ID)
    actions.archiveTrip(TRIP_ID)

    expect(queued.map((q) => q.muts[0]!.mutation.fields?.status)).toEqual([
      TRIP_STATUS_ACTIVE,
      TRIP_STATUS_ARCHIVED,
    ])
    expect(queued.every((q) => q.type === 'master')).toBe(true)
  })

  /**
   * FR-5.10. The seam worth pinning is the *pair*: the rows are the trip
   * partition's and the stamp is the master's, and a close that wrote only
   * one of them would either lose the decision or claim one nothing backs.
   */
  it('closePacking decides the open rows and stamps the trip', () => {
    seedTrip(TRIP_STATUS_ACTIVE)
    pullIn(ctx.tripStore, TABLE.tripItems, 'row-open', {
      trip_id: TRIP_ID,
      name: 'Regenjacke',
      quantity: 1,
      packed_count: 0,
      state: 'open',
      mode: 'pack',
    })
    pullIn(ctx.tripStore, TABLE.tripItems, 'row-partial', {
      trip_id: TRIP_ID,
      name: 'Wandersocken',
      quantity: 6,
      packed_count: 4,
      state: 'partial',
      mode: 'pack',
    })

    const changed = build(ctx).closePacking(TRIP_ID).rows

    expect(changed.map((row) => row.name)).toEqual(['Regenjacke', 'Wandersocken'])
    const rowWrites = queued.find((q) => q.type === 'trip')
    expect(rowWrites?.muts.map((m) => m.mutation.fields)).toEqual([
      {
        quantity: 0,
        packed_count: 0,
        state: 'skipped',
        packing_now_by: null,
        packing_now_at: null,
      },
      // P1: the amount shrinks to what is in the bag, never to zero.
      { quantity: 4, packed_count: 4, state: 'packed', packing_now_by: null, packing_now_at: null },
    ])
    const stamp = queued.find((q) => q.muts[0]!.mutation.table === TABLE.trips)
    expect(stamp?.type).toBe('master')
    expect(stamp?.muts[0]!.mutation.fields).toEqual({ packing_closed_at: SEAM_NOW_ISO })
  })

  it('closePacking stamps a list that is already fully packed', () => {
    seedTrip(TRIP_STATUS_ACTIVE)
    pullIn(ctx.tripStore, TABLE.tripItems, 'row-packed', {
      trip_id: TRIP_ID,
      name: 'Zelt',
      quantity: 1,
      packed_count: 1,
      state: 'packed',
      mode: 'pack',
    })

    expect(build(ctx).closePacking(TRIP_ID)).toEqual({ rows: [], tasks: [], buyRows: [] })
    // The one write is the stamp: finishing a list with nothing left open is
    // the ordinary case, not a no-op.
    expect(tablesQueued()).toEqual([TABLE.trips])
  })

  it('closePacking leaves the lifecycle alone', () => {
    seedTrip(TRIP_STATUS_ACTIVE)

    build(ctx).closePacking(TRIP_ID)

    expect(queued.flatMap((q) => q.muts).some((m) => 'status' in (m.mutation.fields ?? {}))).toBe(
      false,
    )
  })

  it('reopenPacking clears the stamp and decides nothing', () => {
    seedTrip(TRIP_STATUS_ACTIVE)
    pullIn(ctx.tripStore, TABLE.tripItems, 'row-open', {
      trip_id: TRIP_ID,
      name: 'Regenjacke',
      quantity: 1,
      packed_count: 0,
      state: 'open',
      mode: 'pack',
    })

    build(ctx).reopenPacking(TRIP_ID)

    expect(tablesQueued()).toEqual([TABLE.trips])
    expect(queued[0]!.muts[0]!.mutation.fields).toEqual({ packing_closed_at: null })
  })

  it('restorePackingClose puts the rows back and reopens the packing', () => {
    seedTrip(TRIP_STATUS_ACTIVE)
    pullIn(ctx.tripStore, TABLE.tripItems, 'row-open', {
      trip_id: TRIP_ID,
      name: 'Regenjacke',
      quantity: 0,
      packed_count: 0,
      state: 'skipped',
      mode: 'pack',
    })

    build(ctx).restorePackingClose(TRIP_ID, [
      { itemId: 'row-open', quantity: 1, packedCount: 0, state: 'open' },
    ])

    expect(tablesQueued()).toEqual([TABLE.tripItems, TABLE.trips])
    expect(queued[0]!.muts[0]!.mutation.fields).toMatchObject({ quantity: 1, state: 'open' })
    expect(queued[1]!.muts[0]!.mutation.fields).toEqual({ packing_closed_at: null })
  })

  /*
   * FR-7.12: closing the packing ends *before departure* on the shopping list
   * too. A row still to buy there moves to *at the destination*; a bought one
   * (FR-3.3 made it a packing row) and a row already local stay where they
   * are. The move is written before the stamp, like the tasks' crossing.
   */
  it('closePacking moves what is still to buy before departure to the destination (FR-7.12)', () => {
    seedTrip(TRIP_STATUS_ACTIVE)
    const buyRow = (id: string, mode: string) =>
      pullIn(ctx.tripStore, TABLE.tripItems, id, {
        trip_id: TRIP_ID,
        name: id,
        quantity: 1,
        packed_count: 0,
        state: 'open',
        mode,
      })
    buyRow('hat', 'buy_before')
    buyRow('sunscreen', 'buy_local')

    const effect = build(ctx).closePacking(TRIP_ID)

    expect(effect.buyRows.map((row) => row.id)).toEqual(['hat'])
    expect(tablesQueued()).toEqual([TABLE.tripItems, TABLE.trips])
    // FR-7.16: marked as carried in the same write, at the stamp's moment.
    const carried = queued[0]!.muts[0]!.mutation.fields!['carried_over_at']
    expect(queued[0]!.muts[0]!.mutation).toMatchObject({
      id: 'hat',
      fields: { mode: 'buy_local', carried_over_at: expect.any(String) },
    })
    expect(queued[1]!.muts[0]!.mutation.fields).toEqual({ packing_closed_at: carried })
  })

  it('restorePackingClose puts a crossed row back before departure — only where the close left it', () => {
    seedTrip(TRIP_STATUS_ACTIVE)
    pullIn(ctx.tripStore, TABLE.tripItems, 'hat', {
      trip_id: TRIP_ID,
      name: 'Hut',
      quantity: 1,
      packed_count: 0,
      state: 'open',
      mode: 'buy_local',
    })
    // Bought at the destination in the meantime: it is a packing row now.
    pullIn(ctx.tripStore, TABLE.tripItems, 'map', {
      trip_id: TRIP_ID,
      name: 'Karte',
      quantity: 1,
      packed_count: 1,
      state: 'packed',
      mode: 'pack',
    })
    const crossed = ['hat', 'map'].map((id) =>
      ctx.tripStore.getItems(TRIP_ID).find((i) => i.id === id)!,
    )

    build(ctx).restorePackingClose(TRIP_ID, [], [], crossed)

    const modes = queued
      .flatMap((q) => q.muts)
      .filter((m) => m.mutation.table === TABLE.tripItems)
      .map((m) => [m.mutation.id, m.mutation.fields])
    expect(modes).toEqual([['hat', { mode: 'buy_before', carried_over_at: null }]])
  })

  /*
   * FR-7.16: a trip task without a tag crosses filed under *Von vor der
   * Abreise* — a tag of the vocabulary, made by the first close that needs
   * it and reused by the next. A tagged task and a row's preparation keep
   * what files them; the undo takes the tag off only where the close gave it.
   */
  describe('the carried tag (FR-7.16)', () => {
    const TAG = 'Von vor der Abreise'

    function seedTasks() {
      seedTrip(TRIP_STATUS_ACTIVE)
      pullIn(ctx.tripStore, TABLE.tripItems, 'row-salve', {
        trip_id: TRIP_ID,
        name: 'Salbe',
        quantity: 1,
        packed_count: 1,
        state: 'packed',
        mode: 'pack',
      })
      const task = (id: string, extra: Record<string, unknown> = {}) =>
        pullIn(ctx.tripStore, TABLE.comments, id, {
          trip_id: TRIP_ID,
          trip_item_id: null,
          author_id: 'u-a',
          body: id,
          is_task: 1,
          task_state: 'open',
          phase: 'before',
          ...extra,
        })
      task('plants')
      task('pharmacy', { task_tag_id: 'tt-apo' })
      task('prep', { trip_item_id: 'row-salve' })
    }

    const taskWrites = () =>
      queued.flatMap((q) => q.muts).filter((m) => m.mutation.table === TABLE.comments)

    /** Each task's writes, merged by id — the order the store holds them in is not the rule. */
    const taskFields = () => {
      const byId: Record<string, Record<string, unknown>> = {}
      for (const m of taskWrites()) {
        byId[m.mutation.id] = { ...byId[m.mutation.id], ...m.mutation.fields }
      }
      return byId
    }

    it('makes the tag once and files only the untagged trip task under it', () => {
      seedTasks()

      const effect = build(ctx).closePacking(TRIP_ID, { carriedTagName: TAG })

      const made = queued.flatMap((q) => q.muts).filter((m) => m.mutation.table === TABLE.taskTags)
      expect(made.map((m) => m.mutation.fields)).toEqual([expect.objectContaining({ name: TAG })])
      const tagId = made[0]!.mutation.id
      expect(taskFields()).toEqual({
        plants: { phase: 'during', task_tag_id: tagId },
        pharmacy: { phase: 'during' },
        prep: { phase: 'during' },
      })
      expect(Object.fromEntries(effect.tasks.map((r) => [r.task.id, r.tagged]))).toEqual({
        plants: true,
        pharmacy: false,
        prep: false,
      })
    })

    it('writes the tag apart from the phase, so a refused tag leaves the move standing', () => {
      seedTasks()

      build(ctx).closePacking(TRIP_ID, { carriedTagName: TAG })

      // Another device may have made the tag first under this name: the
      // server then refuses this device's tag, and every write naming it.
      const plants = taskWrites()
        .filter((m) => m.mutation.id === 'plants')
        .map((m) => Object.keys(m.mutation.fields ?? {}))
      expect(plants).toEqual([['phase'], ['task_tag_id']])
    })

    it('reuses a tag of that name the vocabulary already has', () => {
      seedTasks()
      pullIn(ctx.masterStore, TABLE.taskTags, 'tt-carried', {
        name: 'von vor der abreise',
        sort_order: 3,
      })

      build(ctx).closePacking(TRIP_ID, { carriedTagName: TAG })

      expect(queued.flatMap((q) => q.muts).some((m) => m.mutation.table === TABLE.taskTags)).toBe(
        false,
      )
      expect(taskFields()['plants']).toEqual({ phase: 'during', task_tag_id: 'tt-carried' })
    })

    it('makes no tag where nothing takes one', () => {
      seedTrip(TRIP_STATUS_ACTIVE)

      build(ctx).closePacking(TRIP_ID, { carriedTagName: TAG })

      expect(queued.flatMap((q) => q.muts).some((m) => m.mutation.table === TABLE.taskTags)).toBe(
        false,
      )
    })

    it('the undo puts each phase back and takes the tag off only where the close gave it', () => {
      seedTasks()
      const effect = build(ctx).closePacking(TRIP_ID, { carriedTagName: TAG })
      queued.length = 0

      build(ctx).restorePackingClose(TRIP_ID, [], effect.tasks)

      expect(taskFields()).toEqual({
        plants: { phase: 'before', task_tag_id: null },
        pharmacy: { phase: 'before' },
        prep: { phase: 'before' },
      })
    })
  })

  it('deleteTrip tombstones on the master partition', () => {
    seedTrip()

    build(ctx).deleteTrip(TRIP_ID)

    expect(queued[0]!.type).toBe('master')
    expect(changesOf(queued[0]!.muts[0]!).at(-1)).toMatchObject({
      table: TABLE.trips,
      id: TRIP_ID,
      deleted: true,
    })
  })

  /**
   * C-3a: the cascade is expressed as changes, never as mutations. Pushing a
   * delete per child would ask the server to repeat a cascade it performs
   * itself — and the outbox would carry rows whose parent is already gone.
   */
  it('deleteTrip tombstones every child row without queueing a mutation for it', () => {
    seedTrip()
    pullIn(ctx.tripStore, TABLE.travelers, TRAVELER_ID, {
      trip_id: TRIP_ID,
      name: 'Ada',
    })
    pullIn(ctx.tripStore, TABLE.comments, 'com-1', {
      trip_id: TRIP_ID,
      body: 'Karte',
    })

    build(ctx).deleteTrip(TRIP_ID)

    expect(queued).toHaveLength(1)
    expect(queued[0]!.muts).toHaveLength(1)
    const changes = changesOf(queued[0]!.muts[0]!)
    expect(changes.every((c) => c.deleted)).toBe(true)
    // The children in any order among themselves — neither hangs off the
    // other — and the trip's own tombstone last.
    expect(changes.slice(0, -1).map((c) => `${c.table}/${c.id}`)).toEqual(
      expect.arrayContaining([`${TABLE.comments}/com-1`, `${TABLE.travelers}/${TRAVELER_ID}`]),
    )
    expect(changes).toHaveLength(3)
    expect(changes.at(-1)).toMatchObject({ table: TABLE.trips, id: TRIP_ID })
  })
})
