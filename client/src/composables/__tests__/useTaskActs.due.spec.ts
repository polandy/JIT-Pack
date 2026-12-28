// @vitest-environment jsdom
/**
 * FR-7.11, ADR-108: a fixed day drops a task's lead, and the undo brings the
 * lead back — for one task and for a batch. Run on the real comment actions
 * and the real trip store, since what is asserted is the row afterwards.
 */
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { defineComponent, ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { TABLE } from '@/api/tables'
import { createCommentActions } from '@/app/actions/comments'
import { makeSeamContext, pullIn, type SeamContext } from '@/app/__tests__/seamContext'
import { ORCHESTRATOR } from '@/composables/shared/useOrchestrator'
import { tripTasks, type TripTask } from '@/domain/tripTasks'
import { useRowUndo } from '../useRowUndo'
import { useTaskActs } from '../useTaskActs'

const TRIP_ID = 't1'
const TRIP_START = '2026-07-20'
const FIXED_DAY = '2026-07-09'

let ctx: SeamContext

beforeEach(() => {
  setActivePinia(createPinia())
  ;({ ctx } = makeSeamContext())
})

function seedTask(id: string, fields: Record<string, unknown>) {
  pullIn(ctx.tripStore, TABLE.comments, id, {
    trip_id: TRIP_ID,
    body: id,
    is_task: 1,
    task_state: 'open',
    ...fields,
  })
}

function rowOf(id: string) {
  return ctx.tripStore.getOwnTasks(TRIP_ID).find((task) => task.id === id)
}

/** The tasks as M25 lists them: a lead's due day already derived. */
function listed(): TripTask[] {
  return tripTasks(
    ctx.tripStore.getOwnTasks(TRIP_ID),
    [],
    [],
    () => ({ plannedOn: '2026-07-22', dropped: false }),
    TRIP_START,
    () => ({ onDate: '2026-07-22' }),
  )
}

function actsFor() {
  const rowUndo = useRowUndo()
  let acts!: ReturnType<typeof useTaskActs>
  mount(
    defineComponent({
      setup() {
        acts = useTaskActs(() => TRIP_ID, {
          rowUndo,
          announceAct: vi.fn(),
          announceTaskDone: vi.fn(),
          pickAssignee: () => Promise.resolve(undefined),
          nameOf: () => null,
          removing: ref(new Set<string>()),
        })
        return () => null
      },
    }),
    { global: { provide: { [ORCHESTRATOR]: { comments: createCommentActions(ctx) } } } },
  )
  return { acts, rowUndo }
}

describe('the undo of a due day (FR-7.11, ADR-108)', () => {
  it('gives a series task its lead before the trip back', () => {
    seedTask('series', { anchor_kind: 'trip_start', anchor_lead_days: 7 })
    const { acts, rowUndo } = actsFor()

    acts.setDue(listed()[0]!, FIXED_DAY)
    expect(rowOf('series')).toMatchObject({ due_date: FIXED_DAY, anchor_kind: null })
    rowUndo.undo()

    expect(rowOf('series')).toMatchObject({
      due_date: null,
      anchor_kind: 'trip_start',
      anchor_lead_days: 7,
    })
  })

  it.each([
    ['set', FIXED_DAY],
    ['taken off', null],
  ])('gives every task of a batch its own lead or day back, the day %s', (_, day) => {
    seedTask('series', { anchor_kind: 'trip_start', anchor_lead_days: 7 })
    seedTask('idea-step', { idea_id: 'i1', anchor_kind: 'idea', anchor_lead_days: 3 })
    seedTask('entry-step', { day_entry_id: 'e1', anchor_kind: 'entry', anchor_lead_days: 1 })
    seedTask('fixed', { due_date: '2026-07-15', due_time: '14:00' })
    const { acts, rowUndo } = actsFor()

    expect(acts.dueMany(listed(), day)).toBe(4)
    for (const id of ['series', 'idea-step', 'entry-step', 'fixed'])
      expect(rowOf(id)).toMatchObject({ due_date: day, anchor_kind: null, anchor_lead_days: null })
    rowUndo.undo()

    expect(rowOf('series')).toMatchObject({ anchor_kind: 'trip_start', anchor_lead_days: 7 })
    expect(rowOf('idea-step')).toMatchObject({ anchor_kind: 'idea', anchor_lead_days: 3 })
    expect(rowOf('entry-step')).toMatchObject({ anchor_kind: 'entry', anchor_lead_days: 1 })
    expect(rowOf('fixed')).toMatchObject({
      due_date: '2026-07-15',
      due_time: '14:00',
      anchor_kind: null,
    })
    for (const id of ['series', 'idea-step', 'entry-step'])
      expect(rowOf(id)).toMatchObject({ due_date: null })
  })
})
