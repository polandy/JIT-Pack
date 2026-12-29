/**
 * Toasts, presented in one place (FR-9.4).
 *
 * A bottom toast and the tab bar want the same forty pixels: Ionic anchors
 * `position: 'bottom'` to the bottom of the viewport, and the navigation bar
 * is already there. Measured at 430×932 the toast occupied 876–924 against a
 * bar at 875–932 — the confirmation written across the four tab labels, cut
 * off at the right.
 *
 * Ionic's own answer is `positionAnchor`, which with `position: 'bottom'`
 * puts the toast *above* the named element. Five call sites had found that
 * and passed their screen's FAB; four had not, and those were the defect.
 * Choosing an anchor per screen is what made it possible to forget one, so
 * the choice lives here instead and every call site goes through this module.
 */
import { toastController } from '@ionic/vue'
import type { ToastOptions } from '@ionic/core'

import { PRESENTED_ATTRIBUTE } from '@/lib/presented'

/**
 * The id `TabBar.vue` puts on its `<nav>`, so a toast can be positioned above
 * it. Named once rather than written at both ends (CODING_PRINCIPLES §4a).
 */
export const TAB_BAR_ANCHOR_ID = 'jp-tab-bar'

/**
 * How long a confirmation stays, named once so the number is one decision
 * rather than a literal per call site. A caller that needs longer — the sync
 * failures in `App.vue`, which carry an action — still names its own.
 */
export const TOAST_DURATION_MS = 3000

/**
 * The bottom navigation, but only while it is actually laid out.
 *
 * Two states have to read as "no bar": inside a trip and on the wizard it is not
 * rendered at all (ADR-116), and above 900 px it is `display: none` because G-9 hands the job
 * to the rail. The second is the dangerous one — Ionic measures a hidden
 * anchor as a zeroed box and subtracts a whole viewport height from the
 * offset, which throws the toast off screen entirely. A zero-height bar is
 * therefore no bar, not a bar of height zero.
 */
function laidOutTabBar(): HTMLElement | undefined {
  const nav = document.getElementById(TAB_BAR_ANCHOR_ID)
  return nav && nav.getBoundingClientRect().height > 0 ? nav : undefined
}

/**
 * G-23: the bottom of the screen holds one toast at a time — a newer one
 * dismisses the standing one before it appears, so none can cover a standing
 * Undo (FR-9.4). The chain runs calls that come in quick succession one after
 * the other; a toast that failed to appear or is already gone leaves the next
 * call a null to dismiss, never a wait.
 */
let standingBottom: Promise<HTMLIonToastElement | null> = Promise.resolve(null)

/** Dismisses the standing toast; a failure is logged and never costs the next toast. */
async function dismissStanding(standing: HTMLIonToastElement | null): Promise<void> {
  try {
    await standing?.dismiss()
  } catch (err) {
    console.warn('standing toast not dismissed', err)
  }
}

/**
 * Presents a bottom toast in its turn: turns run in call order, and the standing
 * toast goes first. A toast no longer wanted is not presented.
 */
function inTurn(
  created: Promise<HTMLIonToastElement>,
  wanted: () => boolean,
): Promise<HTMLIonToastElement | null> {
  // Awaited only when the turn comes; this keeps an earlier failure from counting as unhandled.
  created.catch(() => {})
  const previous = standingBottom
  const turn = previous.then(async (standing) => {
    const toast = await created
    if (!wanted()) return standing
    await dismissStanding(standing)
    if (!wanted()) return null
    await toast.present()
    return toast
  })
  // A toast that never appeared leaves the standing one for the next to dismiss.
  standingBottom = turn.catch(() => previous)
  return turn
}

async function createToast(
  options: ToastOptions,
  position: NonNullable<ToastOptions['position']>,
  beforePresent?: (toast: HTMLIonToastElement) => void,
): Promise<HTMLIonToastElement> {
  const positionAnchor =
    position === 'bottom' ? (options.positionAnchor ?? laidOutTabBar()) : options.positionAnchor

  const toast = await toastController.create({
    duration: TOAST_DURATION_MS,
    ...options,
    position,
    positionAnchor,
  })
  beforePresent?.(toast)
  return toast
}

/**
 * presentToast creates a toast and presents it, clear of the tab bar.
 *
 * `position` defaults to `'bottom'`, which is what every in-page confirmation
 * uses; a caller that names its own `positionAnchor` keeps it, because a FAB
 * sits higher than the bar and some screens deliberately clear that instead.
 * `duration` defaults the same way, to `TOAST_DURATION_MS`.
 *
 * A bottom toast takes the screen's one bottom place (G-23): the standing
 * bottom toast is dismissed before it appears, and it becomes the standing
 * one. A top toast stands outside that rule — the top has its own queue
 * (`useTopToasts`) — so it neither dismisses nor waits for a bottom one.
 *
 * The toast marks itself presented once `present()` resolves, which Ionic does
 * after the enter animation has played — the first moment its box is the box a
 * reader sees. Nothing clears the flag: a controller-created overlay is removed
 * from the document when it dismisses, so the flag leaves with the element, and
 * a clear that no reader could ever observe would be a claim rather than a
 * signal. Two toasts are still created straight off `toastController` — the
 * device backup's, which stands at the top, and M4's snackbar, whose order of
 * creating, checking and arming is load-bearing and which presents through
 * `presentBottomToast` — and those carry no flag; a case that needs to settle
 * one has to route it through this helper first.
 *
 * `beforePresent` sees the toast between creation and presentation, the one
 * moment a caller can subscribe to its dismissal without missing a dismissal
 * that lands during the enter animation.
 */
export async function presentToast(
  options: ToastOptions,
  beforePresent?: (toast: HTMLIonToastElement) => void,
): Promise<HTMLIonToastElement> {
  const position = options.position ?? 'bottom'
  // Created at the call, not in turn: Ionic hands Escape to the overlay last in the DOM.
  const created = createToast(options, position, beforePresent)
  const turn = position === 'top' ? null : inTurn(created, () => true)
  const toast = await created
  if (turn) await turn
  else await toast.present()
  toast.setAttribute(PRESENTED_ATTRIBUTE, 'true')
  return toast
}

/**
 * G-23 for a bottom toast created outside `presentToast` — M4's snackbar, whose
 * order (created, checked against `live`, armed, only then presented) is
 * load-bearing. The standing bottom toast is dismissed first and this one
 * takes its place, so the next bottom toast dismisses it in turn. `wanted` is
 * asked again when its turn comes: a toast no longer wanted is not presented.
 * Like the other toasts created straight off `toastController`, it carries no
 * presented flag.
 */
export function presentBottomToast(
  toast: HTMLIonToastElement,
  wanted: () => boolean = () => true,
): Promise<void> {
  return inTurn(Promise.resolve(toast), wanted).then(() => {})
}
