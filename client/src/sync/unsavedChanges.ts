/** The queued changes the device refused to write: while one still waits, the queue is not saved (G-2). */
import type { Mutation } from '@/api/types'

export class UnsavedChanges {
  private readonly ids = new Set<string>()

  /** Notes that the write of a queued change was refused. */
  refused(change?: Mutation): void {
    if (change) this.ids.add(change.mutation_id)
  }

  /** Per queue, its changes from the first refused one on: written again in this order, they keep the queue's. */
  fromFirstRefused<K>(queues: Map<K, Mutation[]>): [K, Mutation][] {
    return [...queues].flatMap(([key, queue]) => {
      const first = queue.findIndex((m) => this.ids.has(m.mutation_id))
      return first < 0 ? [] : queue.slice(first).map((m): [K, Mutation] => [key, m])
    })
  }

  /** Notes that a write landed, `change`'s own where it is named, and says whether every queued change is stored. */
  allSaved(queues: Iterable<Mutation[]>, change?: Mutation): boolean {
    if (change) this.ids.delete(change.mutation_id)
    if (this.ids.size === 0) return true
    // One that left the queue was answered; sent again, it is written anew.
    const waiting = new Set([...queues].flat().map((m) => m.mutation_id))
    for (const id of this.ids) if (!waiting.has(id)) this.ids.delete(id)
    return this.ids.size === 0
  }
}
