import { onUnmounted, ref, type Ref } from 'vue'
import { toastController } from '@ionic/vue'

import { t } from '@/i18n'
import { FAB_ANCHOR } from '@/lib/fabAnchors'
import { TOAST_DURATION_MS, presentBottomToast } from '@/composables/shared/toast'

import { useRowUndo, type RowUndo } from './useRowUndo'

/** FR-25.33: the row a pack snackbar can write a note on, and its note now. */
export interface PackNoteTarget {
  id: string
  current: string | null
}

/** FR-25.33: the open note bar — the snackbar's row, its sentence and the note as it stood. */
export interface PackNoteBar extends PackNoteTarget {
  message: string
}

export interface PackAnnouncer {
  /**
   * The undo the snackbar offers. Exposed rather than wrapped: what a pack
   * and a skip write back differs, so each caller still passes its own
   * `restore` — see `useRowUndo`.
   */
  rowUndo: RowUndo
  /**
   * How many packs have been announced on this screen. Rendered onto the
   * content element as `data-pack-announcements`.
   *
   * It exists for the rules that are an *absence* — a snackbar that must not
   * appear (the screen was left while it was being created; until FR-25.31, an
   * un-pack). Checking for "no toast" straight after the act proves nothing —
   * the toast is created asynchronously, so the assertion simply arrives first
   * and passes on a page that was about to show one. It did exactly that, on
   * the build with the guard removed.
   *
   * A counter that only ever goes up turns the absence into a comparison
   * against a number, which is the same reasoning that gave the G-2 indicator
   * its in-flight signal.
   */
  packAnnouncements: Ref<number>
  /**
   * FR-25.2: a pack registers, and the snackbar is where it can be taken
   * back. Given the row, it also offers *Notiz* (FR-25.33), which hands over
   * to {@link noteBar}; a list without notes (an excursion's) passes none.
   */
  announcePacked: (name: string, note?: PackNoteTarget) => Promise<void>
  /**
   * FR-25.33: the note bar the screen renders in the snackbar's place, null
   * while there is none. It inherits the snackbar's undo, which stays armed
   * until the bar closes.
   */
  noteBar: Ref<PackNoteBar | null>
  /** Close the note bar, disarming the undo it inherited. */
  closeNoteBar: () => void
  /**
   * FR-5.5 with FR-20.2: the companions that went along are named, because a
   * list that shortened itself by three rows on one tap owes an explanation.
   */
  announceSkipped: (name: string, companions: string[]) => Promise<void>
  /**
   * FR-5.8: an untouched row went off the list. The same snackbar and the
   * same undo as a pack, because it is the same kind of mistap to recover —
   * the row is gone from under the finger that removed it. `leavesItem` says
   * the inventory item goes too once the snackbar does (ADR-065): the undo
   * covers that as well, so the snackbar is where it has to be said.
   */
  announceRemoved: (name: string, leavesItem?: boolean) => Promise<void>
  /**
   * FR-27.16: names taken over from the inventory. The same snackbar, because
   * several rows changing name at once is exactly what a mistap on „Alle"
   * would do, and the undo is how it is taken back.
   */
  announceRenamed: (count: number) => Promise<void>
  /**
   * FR-7.3/FR-7.4: a task was ticked off. It leaves M4's open list the way a
   * packed row leaves the packing list, so the mistap costs the same and is
   * taken back the same way.
   */
  announceTaskDone: (body: string) => Promise<void>
  /**
   * FR-25.31: every other act on the list — the caller has already said, in
   * `message`, what happened. The same snackbar and the same one undo, so a
   * mistap is taken back the same way whichever control it landed on.
   */
  announceAct: (message: string) => Promise<void>
  /**
   * FR-7.8: a sentence about no act — a batch that changed nothing. It takes
   * the snackbar's place without an undo and disarms the record, which still
   * belongs to the act before: an undo here would take back an act this
   * snackbar is not about.
   */
  announceNotice: (message: string) => Promise<void>
}

/**
 * M4's pack snackbar: one at a time, each armed with the undo for the action
 * that raised it, and none at all once the screen is gone.
 *
 * A composable rather than a block in the screen because the two rules worth
 * testing here are both invisible from the outside — the ordering that keeps a
 * second pack's undo armed, and the guard that drops a snackbar whose screen
 * has been left. From here the second is one unmount away.
 */
export function usePackAnnouncer(anchor: string | null = FAB_ANCHOR.m4): PackAnnouncer {
  const rowUndo = useRowUndo()
  const packAnnouncements = ref(0)
  const noteBar = ref<PackNoteBar | null>(null)

  /** The snackbar currently on screen, so a second action replaces it. */
  let packToast: HTMLIonToastElement | null = null

  /** Every snackbar not yet gone: the one being replaced still stands while the next is created. */
  const undismissed = new Set<HTMLIonToastElement>()

  /**
   * False once the screen is gone. `toastController.create` is awaited, and
   * tapping back inside that window would otherwise present the snackbar over
   * whatever screen came next — with an undo for a trip the user has left.
   */
  let live = true

  async function announcePacked(name: string, note?: PackNoteTarget): Promise<void> {
    const message = t('packing.packedToast', { name })
    await announce(message, note && { ...note, message })
  }

  /**
   * The snackbar's *Notiz*: the toast goes, the bar comes, and the undo
   * stays. Forgetting the toast *before* Ionic dismisses it is what keeps the
   * undo — its dismiss handler disarms only the toast it still holds.
   */
  function openNoteBar(bar: PackNoteBar): void {
    packToast = null
    noteBar.value = bar
  }

  function closeNoteBar(): void {
    noteBar.value = null
    rowUndo.clear()
  }

  async function announceSkipped(name: string, companions: string[]): Promise<void> {
    await announce(
      companions.length > 0
        ? t('packing.skippedToastWith', { name, companions: companions.join(', ') })
        : t('packing.skippedToast', { name }),
    )
  }

  async function announceRemoved(name: string, leavesItem = false): Promise<void> {
    await announce(
      t(leavesItem ? 'packing.removedToastInventory' : 'packing.removedToast', { name }),
    )
  }

  async function announceRenamed(count: number): Promise<void> {
    await announce(t('inventoryNames.adopted', { n: count }))
  }

  async function announceTaskDone(body: string): Promise<void> {
    await announce(t('packing.taskDoneToast', { body }))
  }

  async function announceNotice(message: string): Promise<void> {
    rowUndo.clear()
    await announce(message, undefined, false)
  }

  async function announce(message: string, note?: PackNoteBar, undoable = true): Promise<void> {
    // A new act replaces an open note bar as it replaces a snackbar; the
    // bar's undo belonged to the act before, and the caller has already
    // armed this one's.
    noteBar.value = null
    // Nulled as soon as the new act starts, not when its snackbar presents:
    // the outgoing snackbar's dismiss handler disarms the undo, and its
    // dismissal can land at any moment — with the reference still on it,
    // packing two rows in a row left the second with no undo at all.
    packToast = null

    // The one place that does not go through `presentToast`: the order below is
    // load-bearing — created, checked against `live`, armed with its dismiss
    // handler, and only then presented. A helper that presents on creation would
    // put the snackbar on screen before the check that decides it must not be.
    const toast = await toastController.create({
      message,
      // Named rather than defaulted: this is the one toast that does not go
      // through `presentToast`, so nothing else would give it a lifetime —
      // and a snackbar with none sits over the row menu until the page moves.
      duration: TOAST_DURATION_MS,
      position: 'bottom',
      // Above the FAB rather than behind it — see the anchor's own note. The
      // screen names its own: the dashboard has no FAB, and an anchor that is
      // not on the page leaves Ionic positioning the snackbar off the
      // viewport, where its *Rückgängig* cannot be reached (E2E-M25-02).
      positionAnchor: anchor ?? undefined,
      cssClass: 'pack-toast',
      buttons: [
        // A replaced snackbar stands until its successor's turn: its buttons act only until then.
        ...(note
          ? [
              {
                text: t('packing.packNoteAction'),
                handler: () => ifStanding(() => openNoteBar(note)),
              },
            ]
          : []),
        ...(undoable
          ? [{ text: t('packing.undo'), handler: () => ifStanding(() => rowUndo.undo()) }]
          : []),
      ],
    })
    function ifStanding(press: () => void): void {
      if (packToast === toast) press()
    }
    if (!live) {
      void toast.dismiss()
      return
    }
    packToast = toast
    undismissed.add(toast)
    packAnnouncements.value += 1
    // The undo outlives the snackbar only by its dismiss animation; disarming
    // on dismiss is what keeps a stale record from being applied later.
    void toast.onDidDismiss().then(() => {
      undismissed.delete(toast)
      if (packToast === toast) {
        packToast = null
        rowUndo.clear()
      }
    })
    // G-23: presented under the one-bottom-toast rule — the standing toast
    // goes first, and this snackbar is the standing one from here.
    await presentBottomToast(toast, () => live)
  }

  onUnmounted(() => {
    live = false
    noteBar.value = null
    rowUndo.clear()
    for (const toast of undismissed) void toast.dismiss()
  })

  return {
    rowUndo,
    packAnnouncements,
    announcePacked,
    announceSkipped,
    announceRemoved,
    announceRenamed,
    announceTaskDone,
    announceAct: (message: string) => announce(message),
    announceNotice,
    noteBar,
    closeNoteBar,
  }
}
