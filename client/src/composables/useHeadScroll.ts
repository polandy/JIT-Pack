import { computed, onMounted, onUnmounted, ref, shallowRef, type Ref } from 'vue'

import {
  gestureAfter,
  nextHeadState,
  SCROLLER_INPUTS,
  type HeadScrollState,
} from '@/lib/headScroll'

/** The handler property an engine exposes when it dispatches `scrollend` — not every engine does. */
const SCROLLER_REST = 'onscrollend'

/** The `ion-content` a list scrolls in, as a template ref hands it over. */
export type ScrollContentRef = Ref<{ $el: HTMLIonContentElement } | null>

/** What a caller with a rule of its own is told, beside `collapsed` (ADR-116). */
export interface HeadScrollHooks {
  /** The scroller has moved. */
  read?: (el: HTMLElement) => void
  /** The scroller has come to rest; `asked` says whether the reader had moved it. */
  rest?: (el: HTMLElement, asked: boolean) => void
}

/** The touches an engine without `scrollend` needs heard: a still finger is no rest. */
const TOUCH_ENDS = ['touchstart', 'touchend', 'touchcancel'] as const

/**
 * Listens to a page's scroller and tells the reader's scroll from one nobody
 * made. `collapsed` is M4's header line in the wide frame, yielding on the way
 * down and back on an upward gesture (FR-21.17, and M27's, FR-31.6), a pure
 * step in `lib/headScroll.ts`; the trip frame's rule rides on the hooks. Bind
 * `onScroll`/`onScrollEnd` to the content's `ion-scroll`/`ion-scroll-end`
 * with `:scroll-events="true"`.
 */
export function useHeadScroll(content: ScrollContentRef, hooks: HeadScrollHooks = {}) {
  const head = ref<HeadScrollState>({ top: 0, collapsed: false })
  const collapsed = computed(() => head.value.collapsed)

  /**
   * The scroller behind the ion-content. Resolved at mount rather than from
   * the first event: `nextHeadState` needs its geometry to tell a list that
   * survives yielding from one that does not, and the first event of a page is
   * the one a short list's jump starts on. The event stays as the fallback.
   */
  const scroller = shallowRef<HTMLElement | null>(null)

  /**
   * Whether the reader is the one scrolling right now (FR-21.17).
   *
   * Armed by the inputs that scroll a list and disarmed when the scroller
   * comes to rest, so a flick's momentum still counts as the flick — or when
   * focus moves, which announces the browser's own scroll before it happens. Without
   * it the head answered scrolls nobody made — the browser's own, when it
   * brings a control into view for a keyboard focus or for a click aimed at
   * a row below the fold — and each answer moved every row by the head's
   * height while a finger was already on its way to one (E2E-M4-135).
   */
  let gesture = false

  /**
   * The window, and the one observable thing about it.
   *
   * It closes when the scroller says it has come to rest — the native
   * `scrollend`, which the engine dispatches once the whole sequence is over,
   * smooth scroll and momentum included. Never on a clock: Ionic's
   * `ionScrollEnd` is a watchdog that fires once no scroll event has arrived
   * for 120 ms, so a main thread stalled that long mid-flick would close the
   * window under a reader still scrolling and read the rest of their flick as
   * nobody's — a smooth wheel scroll whose head then never yields
   * (E2E-M4-135). Only an engine without `scrollend` falls back to it.
   *
   * A plain `let` is deliberate — a ref would re-render the list on every
   * wheel event — so the state is mirrored onto the host element instead, the
   * way the G-19 toast carries `data-presented`. Nothing in the app reads it;
   * it exists so a case can wait for the window rather than hope.
   */
  function armGesture(open: boolean): void {
    gesture = open
    content.value?.$el.toggleAttribute('data-scroll-gesture', open)
  }

  function onScrollerInput(event: Event) {
    const key = event instanceof KeyboardEvent ? event.key : undefined
    const armed = gestureAfter(gesture, {
      type: event.type,
      key,
      onScroller: event.target === scroller.value,
    })
    if (armed !== gesture) armGesture(armed)
  }

  /** False once the screen is gone, so a scroller resolving late is not listened to at all. */
  let listening = true

  /** Whether the scroller announces its own rest; until it is resolved, Ionic's watchdog stands in. */
  let restsNatively = false

  function read(top: number, viewport: HTMLElement | null) {
    head.value = nextHeadState(head.value, { top, viewport, gesture })
    if (viewport) hooks.read?.(viewport)
  }

  /** A finger is on the page, and whether the watchdog fired under it. */
  let touching = false
  let restHeld = false

  function onTouch(event: Event) {
    touching = (event as TouchEvent).touches.length > 0
    if (touching || !restHeld) return
    restHeld = false
    onScrollerRest()
  }

  /**
   * The scroller has come to rest, so whatever moves it next has to say who
   * asked. Its last stretch is folded in first, still as the reader's: the
   * engine dispatches `scrollend` beside the frame's scroll events, and Ionic
   * only emits the matching `ionScroll` from the animation frame after it —
   * which, read once the window has closed, would be nobody's. Taken here it
   * lands within the noise of that late reading, which then changes nothing.
   */
  function onScrollerRest() {
    const el = scroller.value
    if (el !== null) read(el.scrollTop, el)
    const asked = gesture
    armGesture(false)
    if (el !== null) hooks.rest?.(el, asked)
  }

  onMounted(() => {
    void content.value?.$el.getScrollElement?.().then((el) => {
      // A scroller that does not resolve is the state the rule already knows
      // as `viewport: null` — and there is nothing to listen on either.
      if (el == null || !listening) return
      scroller.value = el
      for (const type of SCROLLER_INPUTS)
        el.addEventListener(type, onScrollerInput, { passive: true })
      restsNatively = SCROLLER_REST in el
      if (restsNatively) el.addEventListener('scrollend', onScrollerRest, { passive: true })
      else for (const type of TOUCH_ENDS) el.addEventListener(type, onTouch, { passive: true })
    })
  })

  onUnmounted(() => {
    listening = false
    const el = scroller.value
    for (const type of SCROLLER_INPUTS) el?.removeEventListener(type, onScrollerInput)
    for (const type of TOUCH_ENDS) el?.removeEventListener(type, onTouch)
    el?.removeEventListener('scrollend', onScrollerRest)
  })

  function onScroll(event: CustomEvent<{ scrollTop: number }>) {
    restHeld = false
    if (scroller.value === null) {
      const host = event.target as { getScrollElement?: () => Promise<HTMLElement> }
      void host.getScrollElement?.().then((el) => (scroller.value = el))
    }
    read(event.detail.scrollTop, scroller.value)
  }

  /** Ionic's debounced rest — heeded only where the engine has no `scrollend` of its own. */
  function onScrollEnd() {
    if (restsNatively) return
    if (touching) restHeld = true
    else onScrollerRest()
  }

  return { collapsed, scroller, onScroll, onScrollEnd }
}
