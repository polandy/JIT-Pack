/**
 * Comment and task actions (FR-7.1/7.2/7.3/7.4) — one group, because they are one
 * table: a task is a comment with `is_task = 1`, and `flagCommentAsTask`
 * carries a row across the line. Moved out of the orchestrator closure under
 * R-4; moves only, so `useSyncOrchestrator`'s return shape is untouched.
 *
 * `toggleNoteTick` (FR-7.9) sits here too: a note is the same trip-level
 * comment shape, and its tick hangs off `comment.id` the way a task's
 * resolution hangs off the same row.
 */
import { optimisticDelete } from '@/sync/optimistic'
import { cascadeChanges } from '@/sync/cascade'
import { TABLE } from '@/api/tables'
import type { NoteEdit } from '@/sync/mutations/notes'
import type { ItemComment, PrepTask, NoteAck, TaskPhase, OwnTask } from '@/types/domain'
import type { TaskAnchorColumns } from '@/types/taskColumns'
import { TASK_PHASE_BEFORE, TASK_PHASE_DURING } from '@/types/domain'
import type { SyncContext } from '../context'
import type { NoteThreadFields, TaskFiling } from '@/sync/mutations'
import { phaseForNewTask } from '@/domain/closePacking'
import { standingOf } from '@/domain/shared/tripPhase'
import { nextPosition } from '@/domain/shared/handOrder'

/** createCommentActions binds the comment/task group to one sync context. */
export function createCommentActions(ctx: SyncContext) {
  const { mutations, write, tripStore, masterStore, today } = ctx

  /** FR-7.12, FR-7.14: never into *before* once the trip is under way. */
  function newTaskPhase(tripId: string, asked: TaskPhase): TaskPhase {
    const trip = tripStore.getTrip(tripId)
    return trip ? phaseForNewTask(asked, standingOf(trip), today()) : asked
  }

  /**
   * FR-7.13/FR-7.15: `thread` opens a titled thread, perhaps about an
   * excursion, or answers one — see `mutations.addComment`.
   */
  function addComment(
    tripId: string,
    tripItemId: string | null,
    authorId: string,
    body: string,
    thread?: NoteThreadFields,
  ): string {
    const { mutation, id } = mutations.addComment(tripId, tripItemId, authorId, body, thread)
    write(mutation)
    return id
  }

  /** Promote a plain comment into an open ticket (FR-7.2). */
  function flagCommentAsTask(tripId: string, comment: ItemComment) {
    const phase = newTaskPhase(tripId, TASK_PHASE_BEFORE)
    write(mutations.flagCommentAsTask(comment.id, phase === TASK_PHASE_DURING ? phase : undefined))
  }

  /** A first note goes with its thread (FR-7.13), as the server's cascade does. */
  function deleteComment(commentId: string) {
    const mutation = mutations.deleteComment(commentId)
    write({
      mutation,
      optimistic: [
        ...cascadeChanges(TABLE.comments, commentId, tripStore, masterStore),
        optimisticDelete(mutation),
      ],
    })
  }

  /** FR-7.13: the author changes an entry's words — only those named in `edit`. */
  function editNote(note: ItemComment, edit: NoteEdit) {
    write(mutations.editNote(note.id, edit))
  }

  /** FR-7.15: the author says which excursion a thread is about, or none. */
  function setNoteExcursion(note: ItemComment, excursionId: string | null) {
    write(mutations.setNoteExcursion(note.id, excursionId))
  }

  /**
   * FR-7.9/FR-7.13: tick or un-tick a thread. `existing` is this reader's own
   * `note_acks` row, if `domain/tripNotes.ts`'s `myAckFor` found one — the
   * first tick inserts a fresh row (one per (note, person), ADR-073), every
   * later tap writes the row that already exists.
   *
   * What the tap means is the thread's, not the row's: a thread ticked last
   * week with a reply since shows unticked, and its tap ticks it again
   * through the newest entry rather than taking the old tick away. So the
   * caller says whether the thread reads `ticked` now, and `seenThrough` is
   * how far a new tick reaches.
   */
  function toggleNoteTick(
    tripId: string,
    noteId: string,
    userId: string,
    existing: NoteAck | null,
    seen: { ticked: boolean; seenThrough: string | null },
  ) {
    if (!existing) {
      const { mutation } = mutations.tickNote(tripId, noteId, userId, seen.seenThrough)
      write(mutation)
      return
    }
    const mut = seen.ticked
      ? mutations.setNoteAcked(existing.id, false)
      : mutations.setNoteAcked(existing.id, true, seen.seenThrough)
    write(mut)
  }

  /**
   * FR-7.3 with FR-7.7's phase: a preparation is written *before* the trip
   * unless the caller says otherwise — M5 writes one while packing, M25 can
   * write one for the road.
   */
  function addPrepTask(
    tripId: string,
    tripItemId: string,
    authorId: string,
    body: string,
    phase: TaskPhase = TASK_PHASE_BEFORE,
  ) {
    const { mutation } = mutations.addTask(
      tripId,
      tripItemId,
      authorId,
      body,
      newTaskPhase(tripId, phase),
    )
    write(mutation)
  }

  function resolvePrepTask(task: PrepTask) {
    write(mutations.resolveTask(task.id))
  }

  function reopenPrepTask(task: PrepTask) {
    write(mutations.reopenTask(task.id))
  }

  // --- The trip's own tasks (FR-7.4): the same row with no anchor ---

  function addOwnTask(
    tripId: string,
    authorId: string,
    body: string,
    phase: TaskPhase = TASK_PHASE_BEFORE,
    filed: TaskFiling = {},
  ): string {
    // FR-7.17: at the end of whichever group it is filed in — past every
    // task of the trip, so past every task of that group.
    const position = nextPosition(
      [...tripStore.getOwnTasks(tripId), ...tripStore.getPrepTasks(tripId)].map((t) => t.position),
    )
    const { mutation, id } = mutations.addTask(
      tripId,
      null,
      authorId,
      body,
      newTaskPhase(tripId, phase),
      { ...filed, position },
    )
    write(mutation)
    return id
  }

  function resolveOwnTask(task: OwnTask) {
    write(mutations.resolveTask(task.id))
  }

  function reopenOwnTask(task: OwnTask) {
    write(mutations.reopenTask(task.id))
  }

  /** FR-7.5: `null` hands it back to everybody. */
  function assignOwnTask(task: OwnTask, userId: string | null) {
    write(mutations.setTaskAssignee(task.id, userId))
  }

  /**
   * FR-7.7: a preparation is somebody's job too. The same column and the same
   * mutation as the trip's own task — what differs is only which row the
   * optimistic update is rebuilt from, because the two kinds live in
   * different buckets of the store.
   */
  function assignPrepTask(task: PrepTask, userId: string | null) {
    write(mutations.setTaskAssignee(task.id, userId))
  }

  /**
   * FR-7.7's crossing: the task moves to the other phase and nothing else
   * about it changes. Both kinds pass through here — the caller says which
   * row to rebuild, because that is the only difference.
   */
  function setTaskPhase(task: PrepTask | OwnTask, phase: TaskPhase | null) {
    write(mutations.setTaskPhase(task.id, phase))
  }

  /**
   * FR-7.8: the one tag a task carries, given, changed or taken off. One
   * field, like the phase beside it — the task keeps everything else it was.
   */
  function setTaskTag(task: PrepTask | OwnTask, taskTagId: string | null) {
    write(mutations.setTaskTag(task.id, taskTagId))
  }

  /**
   * FR-7.11: the day a task is due, set, moved or taken off — one field, and
   * the time with it when the day goes (FR-7.18). An undo hands back the
   * `anchor` the task had (ADR-108).
   */
  function setTaskDueDate(
    task: PrepTask | OwnTask,
    dueDate: string | null,
    anchor?: TaskAnchorColumns,
  ) {
    write(mutations.setTaskDueDate(task.id, dueDate, anchor))
  }

  /** FR-29.21: a day-plan entry's step back on a lead before the entry's day, its fixed day dropped. */
  function setTaskEntryLead(task: OwnTask, leadDays: number) {
    write(mutations.setTaskEntryLead(task.id, leadDays))
  }

  /** FR-7.18: the time a task's reminder arrives, set, moved or taken off — one field. */
  function setTaskDueTime(task: PrepTask | OwnTask, dueTime: string | null) {
    write(mutations.setTaskDueTime(task.id, dueTime))
  }

  /** FR-7.17: a task's place inside its group, either kind — one field. */
  function placeTask(task: PrepTask | OwnTask, position: number) {
    write(mutations.placeTask(task.id, position))
  }

  /** FR-7.14: a task's words, corrected — either kind, one field. */
  function setTaskBody(task: PrepTask | OwnTask, body: string) {
    write(mutations.setTaskBody(task.id, body))
  }

  /** FR-29.21: a preparation step's lead before its idea's day — one field. */
  function setTaskLead(task: OwnTask, leadDays: number) {
    write(mutations.setTaskLead(task.id, leadDays))
  }

  function deleteOwnTask(task: OwnTask) {
    write(mutations.deleteTask(task.id))
  }

  return {
    addComment,
    flagCommentAsTask,
    deleteComment,
    editNote,
    setNoteExcursion,
    toggleNoteTick,
    addPrepTask,
    resolvePrepTask,
    reopenPrepTask,
    addOwnTask,
    resolveOwnTask,
    reopenOwnTask,
    assignOwnTask,
    assignPrepTask,
    setTaskPhase,
    setTaskTag,
    placeTask,
    setTaskDueDate,
    setTaskDueTime,
    setTaskBody,
    setTaskLead,
    setTaskEntryLead,
    deleteOwnTask,
  }
}
