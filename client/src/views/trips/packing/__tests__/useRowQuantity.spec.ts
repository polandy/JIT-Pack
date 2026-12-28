/**
 * FR-25.24, FR-25.31: the undo of an amount. It gives back what the edit
 * changed and nothing a second device packed meanwhile, on the packing list
 * and on an excursion's list alike (FR-31.6).
 */
import { describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'

import type { PackAnnouncer } from '@/composables/usePackAnnouncer'
import { useRowUndo } from '@/composables/useRowUndo'
import type { ExcursionLine, TripItem } from '@/types/domain'

import { useExcursionRowPort } from '../../excursion/useExcursionRowPort'
import type { RowPort } from '../rowPort'
import { useRowQuantity } from '../useRowQuantity'

type Counted = Pick<TripItem, 'id' | 'name' | 'quantity' | 'packed_count'> & {
  state: ExcursionLine['state']
}

const announcer = () =>
  ({
    rowUndo: useRowUndo(),
    announceAct: vi.fn(),
    announcePacked: vi.fn(),
    announceSkipped: vi.fn(),
  }) as unknown as PackAnnouncer

/** A list of one row, whose amount writes land in it as the stores would paint them. */
function list(seed: Partial<Counted>) {
  const row = { id: 'r1', name: 'Socken', quantity: 1, packed_count: 0, state: 'open', ...seed }
  const rows = ref([row as Counted])
  const amount = vi.fn((_: { id: string }, quantity: number) => {
    const now = rows.value[0]!
    rows.value = [{ ...now, quantity, packed_count: Math.min(now.packed_count, quantity) }]
  })
  return { rows, amount, whole: vi.fn() }
}

function packingPort({ rows, amount, whole }: ReturnType<typeof list>): RowPort<TripItem> {
  return {
    ...announcer(),
    rows: computed(() => rows.value as TripItem[]),
    travelers: computed(() => []),
    span: computed(() => ({ start: null, end: null })),
    liveRow: (id: string) => (rows.value.find((r) => r.id === id) as TripItem) ?? null,
    inert: () => false,
    setQuantity: amount,
    restoreSkip: whole,
  } as unknown as RowPort<TripItem>
}

function excursionPort({ rows, amount, whole }: ReturnType<typeof list>): RowPort<ExcursionLine> {
  return useExcursionRowPort({
    orchestrator: {
      setLineCount: whole,
      setLineQuantity: amount,
      toggleLine: vi.fn(),
      skipLine: vi.fn(),
      unskipLine: vi.fn(),
    },
    excursion: computed(() => null),
    lines: computed(() => rows.value as ExcursionLine[]),
    participants: computed(() => []),
    announcer: announcer(),
  }).port
}

describe.each([
  ['a packing row', packingPort],
  ['an excursion line', excursionPort],
] as const)('the undo of an amount on %s (FR-25.24, FR-25.31)', (_, build) => {
  /** Opens the editor on the row, sets each amount, closes it. */
  function edit(held: ReturnType<typeof list>, ...amounts: number[]) {
    const port = build(held) as RowPort
    const editor = useRowQuantity(port)
    editor.open(port.rows.value[0]!)
    for (const n of amounts) editor.set(n)
    editor.closed()
    return port
  }

  it('writes the amount alone, so a pack that arrived meanwhile stays', () => {
    const held = list({ quantity: 1 })
    const port = edit(held, 2, 3)
    held.rows.value = [{ ...held.rows.value[0]!, packed_count: 1, state: 'partial' }]

    port.rowUndo.undo()

    expect(held.amount).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'r1' }), 1)
    expect(held.amount).toHaveBeenCalledTimes(3)
    expect(held.whole).not.toHaveBeenCalled()
  })

  it('gives back the count too where the edit cut it, even if it ended higher', () => {
    const held = list({ quantity: 5, packed_count: 4, state: 'partial' })
    const port = edit(held, 2, 6)

    port.rowUndo.undo()

    expect(held.whole).toHaveBeenCalledTimes(1)
    expect(held.amount).toHaveBeenCalledTimes(2)
  })

  it('writes nothing to a row that was deleted meanwhile', () => {
    const held = list({ quantity: 1 })
    const port = edit(held, 3)
    held.rows.value = []

    port.rowUndo.undo()

    expect(held.amount).toHaveBeenCalledTimes(1)
    expect(held.whole).not.toHaveBeenCalled()
  })
})
