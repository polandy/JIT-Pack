/** The queued changes the device refused to write: while one still waits, the queue is not saved (G-2). */
import type { Mutation } from '@/api/types'

export class UnsavedChanges {
  private readonly ids = new Set<string>()

  /** Notes that the write of a queued change was refused. */
  refused(change?: Mutation): void {
    if (change) this.ids.add(change.mutation_id)
  }

  /** Notes that a write landed, `change`'s own where it is named, and says whether every queued change is stored. */
  allSaved(queues: Iterable<Mutation[]>, change?: Mutation): boolean {
    if (change) this.ids.delete(change.mutation_id)
    if (this.ids.size === 0) return true
    const waiting = [...queues].flat().map((m) => m.mutation_id)
    return !waiting.some((id) => this.ids.has(id))
  }
}
