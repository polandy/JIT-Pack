// @vitest-environment jsdom
/**
 * The two kinds of task the section lists, told apart on the line (FR-7.6),
 * and whose job the trip's own is (FR-7.5).
 *
 * What is worth pinning: a preparation names the row it belongs to and leads
 * to it, and carries no ✕ — it is removed where it lives; the trip's own
 * carries one. For FR-7.5: the seat exists only where somebody can be picked
 * (G-8), a task already assigned still names its person where nothing can be
 * changed, and a finished task names but offers nothing.
 *
 * **The seat is on both kinds** (FR-7.7: a task is handed over like a pack
 * item), and the composer belongs to the screen rather than the list — M4's
 * window has none, because everything it shows hangs off a row. Q3 B's own
 * stamp is the task's own sheet's to show, not the line's.
 */
import { RouterLinkStub, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'

import { ORCHESTRATOR } from '@/composables/shared/useOrchestrator'
import type { TripTask } from '@/domain/tripTasks'

import ListRows from '@/components/global/ListRows.vue'
import TripTaskList from '../TripTaskList.vue'

/** A task of the trip itself (FR-7.4): no row, and therefore a seat. */
function ownTask(
  body: string,
  state: 'open' | 'resolved',
  assignee: string | null = null,
): TripTask {
  return { id: body, body, task_state: state, item: null, assignee_user_id: assignee, ...FACTS }
}

/** FR-7.7's facts, absent unless a case is about them. */
const FACTS = {
  task_tag_id: null,
  phase: 'before',
  author_id: 'u-andy',
  created_at: null,
  resolved_at: null,
  resolved_by_user_id: null,
  due_date: null,
  due_time: null,
} as const

/** A row's preparation (FR-7.3), as FR-7.6 lists it. */
function preparation(
  body: string,
  itemName: string,
  state: 'open' | 'resolved' = 'open',
): TripTask {
  return {
    id: body,
    body,
    task_state: state,
    item: { id: `row-${itemName}`, name: itemName, icon: '📷' },
    assignee_user_id: null,
    ...FACTS,
  }
}

const names: Record<string, string> = { 'u-sia': 'Sia' }

function mountList(tasks: TripTask[], assignable = true, extra: Record<string, unknown> = {}) {
  return mount(TripTaskList, {
    props: {
      tripId: 't1',
      tasks,
      assignable,
      nameOf: (id: string | null) => (id ? (names[id] ?? null) : null),
      ...extra,
    },
    global: {
      provide: { [ORCHESTRATOR]: {} },
      stubs: { RouterLink: RouterLinkStub },
    },
  })
}

describe('TripTaskList — one list, two kinds of task (FR-7.6)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('names the row a preparation belongs to, and leads to that row', () => {
    const wrapper = mountList([preparation('Akkus laden', 'Kamera')])

    const chip = wrapper.get('[data-testid="task-item-Kamera"]')
    expect(chip.text()).toContain('Kamera')
    expect(chip.attributes('aria-label')).toBe('Belongs to Kamera')
    expect(chip.getComponent(RouterLinkStub).props('to')).toBe('/trips/t1?item=row-Kamera')
  })

  /*
   * FR-7.7 reverses half of FR-7.5's rule: a preparation is somebody's job
   * too, so it gains the seat. The ✕ stays away — a preparation is removed on
   * the row it prepares, which is the one place that shows what else that row
   * still owes.
   */
  it('gives a preparation a seat but no ✕ — it is removed where it lives', () => {
    const wrapper = mountList([preparation('Akkus laden', 'Kamera')])

    expect(wrapper.find('[data-testid="trip-task-assign-Akkus laden"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="trip-task-remove-Akkus laden"]').exists()).toBe(false)
  })

  it('carries no chip on a task of the trip itself, which is what tells the two apart', () => {
    const wrapper = mountList([ownTask('Pflanzen giessen', 'open')])

    expect(wrapper.find('[data-testid^="task-item-"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="trip-task-remove-Pflanzen giessen"]').exists()).toBe(true)
  })

  it('reports a tick on either kind, with the task that was ticked', async () => {
    const wrapper = mountList([
      ownTask('Pflanzen giessen', 'open'),
      preparation('Akkus laden', 'Kamera'),
    ])

    await wrapper.get('[data-testid="trip-task-Akkus laden"] ion-checkbox').trigger('ionChange')
    await wrapper
      .get('[data-testid="trip-task-Pflanzen giessen"] ion-checkbox')
      .trigger('ionChange')

    const toggled = wrapper.emitted('toggle') ?? []
    expect(toggled.map(([task]) => (task as TripTask).body)).toEqual([
      'Akkus laden',
      'Pflanzen giessen',
    ])
  })

  it('folds the resolved ones of both kinds away, and opens them together', async () => {
    const wrapper = mountList([
      ownTask('Kühlschrank leeren', 'resolved'),
      preparation('Objektiv putzen', 'Kamera', 'resolved'),
    ])

    expect(wrapper.find('[data-testid="trip-task-Objektiv putzen"]').exists()).toBe(false)
    const fold = wrapper.get('[data-testid="trip-tasks-resolved"]')
    expect(fold.text()).toContain('2')

    await fold.trigger('click')
    expect(wrapper.find('[data-testid="trip-task-Objektiv putzen"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="trip-task-Kühlschrank leeren"]').exists()).toBe(true)
  })
})

describe('TripTaskList — whose job a task is (FR-7.5)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('ends every open task in a seat: the assignee, or an empty one', () => {
    const wrapper = mountList([
      ownTask('Pflanzen giessen', 'open', 'u-sia'),
      ownTask('Kühlschrank leeren', 'open'),
    ])

    const assigned = wrapper.get('[data-testid="trip-task-assign-Pflanzen giessen"]')
    expect(assigned.text()).toBe('SI')
    expect(assigned.attributes('aria-label')).toBe('Assigned to')
    const empty = wrapper.get('[data-testid="trip-task-assign-Kühlschrank leeren"]')
    expect(empty.find('.assign-empty').exists()).toBe(true)
    expect(empty.attributes('aria-label')).toBe('Assign to somebody')
  })

  it('reports a tap on the seat with the task, and nothing else', async () => {
    const wrapper = mountList([ownTask('Pflanzen giessen', 'open')])

    await wrapper.get('[data-testid="trip-task-assign-Pflanzen giessen"]').trigger('click')

    const assigned = wrapper.emitted('assign') ?? []
    expect(assigned.map(([task]) => (task as TripTask).id)).toEqual(['Pflanzen giessen'])
    expect(wrapper.emitted('remove')).toBeUndefined()
  })

  it('offers no seat where nobody can be picked, but still names an assignee', () => {
    const wrapper = mountList(
      [ownTask('Pflanzen giessen', 'open', 'u-sia'), ownTask('Kühlschrank leeren', 'open')],
      false,
    )

    expect(wrapper.find('[data-testid^="trip-task-assign-"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="trip-task-assignee-Pflanzen giessen"]').text()).toBe('SI')
    expect(wrapper.find('[data-testid="trip-task-assignee-Kühlschrank leeren"]').exists()).toBe(
      false,
    )
  })

  it('names who had a finished task, and offers no seat on it', async () => {
    const wrapper = mountList([ownTask('Pflanzen giessen', 'resolved', 'u-sia')])

    await wrapper.get('[data-testid="trip-tasks-resolved"]').trigger('click')

    expect(wrapper.get('[data-testid="trip-task-assignee-Pflanzen giessen"]').text()).toBe('SI')
    expect(wrapper.find('[data-testid="trip-task-assign-Pflanzen giessen"]').exists()).toBe(false)
  })
})

/**
 * Where the tick stands. M4's packing rows put the control at the row's own
 * edge, so the thing you tap is under the thumb; a task in the same list that
 * is ticked on the far side reads as a different kind of row, and is reached
 * across the screen. Both kinds of task and both states are pinned, because
 * the open row and the resolved one are written out separately.
 */
describe('TripTaskList — the tick stands at the row edge, as a packing row does', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  function rowOf(wrapper: ReturnType<typeof mountList>, body: string) {
    return wrapper.get(`[data-testid="trip-task-${body}"]`)
  }

  /** What closes the row — the tick, past everything the end cluster carries. */
  function lastOf(row: ReturnType<typeof rowOf>) {
    const last = row.element.lastElementChild
    return { tag: last?.tagName.toLowerCase(), slot: last?.getAttribute('slot') }
  }

  it('ticks the trip’s own task at the end, past the seat and the ✕', () => {
    const wrapper = mountList([ownTask('Pflanzen giessen', 'open')])

    expect(lastOf(rowOf(wrapper, 'Pflanzen giessen'))).toEqual({ tag: 'ion-checkbox', slot: 'end' })
    expect(wrapper.findAll('ion-checkbox')).toHaveLength(1)
    expect(wrapper.find('ion-checkbox[slot="start"]').exists()).toBe(false)
  })

  it('ticks a preparation there too, past the chip of the row it belongs to', () => {
    const wrapper = mountList([preparation('Akkus laden', 'Kamera')])

    expect(lastOf(rowOf(wrapper, 'Akkus laden'))).toEqual({ tag: 'ion-checkbox', slot: 'end' })
  })

  /**
   * And it stands *beside* the cluster rather than inside it: the cluster is
   * capped at a share of the row so a chip can never push the task's own words
   * off the line, and a tick counted against that cap is paid for by the chip —
   * which then renders as a bare mark with its name clipped away.
   */
  it('leaves the chip its width, standing beside the cluster and not in it', () => {
    const wrapper = mountList([preparation('Akkus laden', 'Kamera')])

    const cluster = rowOf(wrapper, 'Akkus laden').get('span[slot="end"]')
    expect(cluster.findAll('ion-checkbox')).toHaveLength(0)
    expect(cluster.get('[data-testid="task-item-Kamera"]').text()).toContain('Kamera')
  })

  it('unticks a finished task at the same edge, so undoing is where doing was', async () => {
    const wrapper = mountList([ownTask('Pflanzen giessen', 'resolved')])

    await wrapper.get('[data-testid="trip-tasks-resolved"]').trigger('click')

    expect(lastOf(rowOf(wrapper, 'Pflanzen giessen'))).toEqual({ tag: 'ion-checkbox', slot: 'end' })
    expect(wrapper.find('ion-checkbox[slot="start"]').exists()).toBe(false)
  })

  it('still reports the tap from its new place', async () => {
    const wrapper = mountList([ownTask('Pflanzen giessen', 'open')])

    await rowOf(wrapper, 'Pflanzen giessen').get('ion-checkbox').trigger('ionChange')

    expect((wrapper.emitted('toggle') ?? []).map(([task]) => (task as TripTask).id)).toEqual([
      'Pflanzen giessen',
    ])
  })
})

/**
 * FR-7.7 on the line: the way into the task's own sheet, where Q3 B's
 * provenance line lives (not on the row itself).
 */
describe('TripTaskList — what a line says about itself (FR-7.7)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('reports the words being tapped, so the screen can open the sheet', async () => {
    const wrapper = mountList([ownTask('Pflanzen giessen', 'open')])

    await wrapper.get('[data-testid="trip-task-open-Pflanzen giessen"]').trigger('click')

    const opened = wrapper.emitted('open') ?? []
    expect(opened.map(([task]) => (task as TripTask).id)).toEqual(['Pflanzen giessen'])
  })

  /*
   * The row is an overview, not the record — who
   * wrote or finished a task is worth a line in its own sheet, not doubled
   * onto every row of a list read at a glance.
   */
  it('never draws a provenance line on the row, open or resolved, facts or none', async () => {
    const written = { ...FACTS, author_id: 'u-sia', created_at: '2026-09-20T14:32:00Z' }
    const wrapper = mountList([
      { ...ownTask('Pflanzen giessen', 'open'), ...written },
      {
        ...ownTask('Kühlschrank leeren', 'resolved'),
        ...written,
        resolved_at: '2026-09-20T18:05:00Z',
        resolved_by_user_id: 'u-sia',
      },
    ])

    expect(wrapper.find('[data-testid="trip-task-stamp-Pflanzen giessen"]').exists()).toBe(false)
    await wrapper.get('[data-testid="trip-tasks-resolved"]').trigger('click')
    expect(wrapper.find('[data-testid="trip-task-stamp-Kühlschrank leeren"]').exists()).toBe(false)
  })

  it('says what an empty list means, where the screen gave it words', () => {
    const wrapper = mountList([], true, { emptyText: 'Nothing left to do before the trip.' })

    expect(wrapper.get('[data-testid="trip-task-empty"]').text()).toBe(
      'Nothing left to do before the trip.',
    )
  })
})

describe('TripTaskList — when a task is due (FR-7.11)', () => {
  const TODAY = '2026-07-08'
  const dated = (body: string, due: string, state: 'open' | 'resolved' = 'open'): TripTask => ({
    ...ownTask(body, state),
    due_date: due,
    due_time: null,
  })

  it('wears the day on an open task, red once it has passed', () => {
    const list = mountList(
      [dated('Pass holen', '2026-07-01'), dated('Katze', TODAY), dated('Velo', '2026-07-09')],
      true,
      { today: TODAY },
    )
    const badge = (body: string) => list.get(`[data-testid="trip-task-due-${body}"]`)
    expect(badge('Pass holen').attributes('data-due')).toBe('overdue')
    expect(badge('Katze').attributes('data-due')).toBe('today')
    expect(badge('Velo').attributes('data-due')).toBe('soon')
  })

  it('draws nothing for a task without a date, or where the screen gives no today', () => {
    expect(
      mountList([ownTask('Blumen', 'open')], true, { today: TODAY })
        .find('[data-testid="trip-task-due-Blumen"]')
        .exists(),
    ).toBe(false)
    expect(
      mountList([dated('Pass holen', '2026-07-01')])
        .find('[data-testid="trip-task-due-Pass holen"]')
        .exists(),
    ).toBe(false)
  })
})

describe('TripTaskList — a closed phase is history (FR-7.12)', () => {
  it('offers no seat, no ✕ and no tick that works — the words still open the sheet', async () => {
    const list = mountList(
      [ownTask('Pflanzen', 'open', 'u-sia'), ownTask('Post', 'resolved')],
      true,
      {
        readonly: true,
      },
    )
    expect(list.find('[data-testid="trip-task-assign-Pflanzen"]').exists()).toBe(false)
    // The person is still named, where nothing can be changed.
    expect(list.find('[data-testid="trip-task-assignee-Pflanzen"]').exists()).toBe(true)
    expect(list.find('[data-testid="trip-task-remove-Pflanzen"]').exists()).toBe(false)
    // A custom element takes `disabled` as a property, not an attribute.
    const boxes = list.findAll('ion-checkbox')
    expect(boxes.length).toBeGreaterThan(0)
    expect(boxes.every((box) => (box.element as unknown as { disabled: boolean }).disabled)).toBe(
      true,
    )

    await list.get('[data-testid="trip-task-open-Pflanzen"]').trigger('click')
    expect(list.emitted('open')).toHaveLength(1)
  })
})

describe('TripTaskList — M25’s two-line rows (FR-7.14)', () => {
  const TODAY = '2026-07-08'
  const list = (tasks: TripTask[], extra: Record<string, unknown> = {}) =>
    mountList(tasks, true, { variant: 'list', today: TODAY, ...extra })

  it('puts what is known about a task under its words, the person at the edge, and no ✕', () => {
    const wrapper = list([{ ...ownTask('Pass holen', 'open'), due_date: '2026-07-01' }])
    const facts = wrapper.get('[data-testid="trip-task-facts-Pass holen"]')
    expect(facts.find('[data-testid="trip-task-due-Pass holen"]').exists()).toBe(true)
    // The seat is the row's, not the facts line's: it never makes a line of its own.
    expect(facts.find('[data-testid="trip-task-assign-Pass holen"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="trip-task-assign-Pass holen"]').attributes('slot')).toBe(
      'end',
    )
    expect(wrapper.find('[data-testid="trip-task-remove-Pass holen"]').exists()).toBe(false)
  })

  it('draws its open rows in M6’s ListRows, so a task put somewhere else glides there (FR-7.17)', () => {
    const wrapper = list([ownTask('Pass holen', 'open'), ownTask('Visum', 'open')])
    const rows = wrapper.findComponent(ListRows)
    expect(rows.exists()).toBe(true)
    expect(rows.findAll('[data-drop-index]')).toHaveLength(2)
  })

  it('puts M25’s finished rows in a card of their own under the fold (ADR-116)', () => {
    const wrapper = list([ownTask('Post', 'resolved')], { unfolded: true })
    expect(wrapper.get('.jp-card').find('[data-testid="trip-task-Post"]').exists()).toBe(true)
  })

  it('adds no card to M4’s window, which stands in one already', () => {
    const wrapper = mountList([ownTask('Post', 'resolved')], true, { unfolded: true })
    expect(wrapper.find('[data-testid="trip-task-Post"]').exists()).toBe(true)
    expect(wrapper.find('.jp-card').exists()).toBe(false)
  })

  it('draws no second line for a task with nothing to say, even with a seat to offer', () => {
    const wrapper = list([ownTask('Blumen', 'open', 'u-sia')])
    expect(wrapper.find('[data-testid="trip-task-facts-Blumen"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="trip-task-assign-Blumen"]').exists()).toBe(true)
  })

  it('names who had a finished task at the edge, as an avatar that decides nothing', () => {
    const wrapper = list([ownTask('Post', 'resolved', 'u-sia')], { unfolded: true })
    expect(wrapper.find('[data-testid="trip-task-facts-Post"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="trip-task-assignee-Post"]').attributes('slot')).toBe('end')
    expect(wrapper.find('[data-testid="trip-task-assign-Post"]').exists()).toBe(false)
  })

  it('names the row a preparation belongs to on the second line', () => {
    const wrapper = list([preparation('Akkus laden', 'Kamera')])
    expect(wrapper.get('[data-testid="trip-task-facts-Akkus laden"]').text()).toContain('Kamera')
  })

  it('names its tag where the screen asks, the way a row outside its group must', () => {
    const wrapper = list([ownTask('Salbe', 'open')], { tagOf: () => 'Apotheke' })
    expect(wrapper.get('[data-testid="trip-task-tag-Salbe"]').text()).toBe('Apotheke')
  })

  it('draws no second line for a task with nothing to say, where nobody can be named', () => {
    const wrapper = mountList([ownTask('Blumen', 'open')], false, {
      variant: 'list',
      today: TODAY,
    })
    expect(wrapper.find('[data-testid="trip-task-facts-Blumen"]').exists()).toBe(false)
  })
})
