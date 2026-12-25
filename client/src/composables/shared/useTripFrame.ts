import {
  inject,
  nextTick,
  onUnmounted,
  ref,
  shallowReactive,
  watch,
  watchEffect,
  type Ref,
} from 'vue'
import { useRoute } from 'vue-router'

import { setHeaderTitle, type HeadMeta } from '@/composables/shared/useHeaderTitle'
import { useHeadScroll, type ScrollContentRef } from '@/composables/useHeadScroll'
import { TRIP_VIEW_COUNTS } from '@/kernel/tripViewCounts'
import { finishAt, headStateAt, tailFor, type HeadState } from '@/lib/tripFrame'

/** An open search, as the compact row draws it in the name's place (G-12). */
export interface TripFrameSearch {
  /** The id of the bar action that opened it; its glyph gives way while the field stands. */
  action: string
  testid: string
  placeholder: string
  term: string
  update: (term: string) => void
  close: () => void
}

/** What a trip view hands the frame, and what the frame's parts read off it (ADR-116). */
export interface TripFrame {
  /** The view's one figure; null where it has none, which leaves the row its name alone. */
  figure: string | null
  /** 0–100 for the line on the bar's edge — the packing list's alone. */
  progress: number | null
  search: TripFrameSearch | null
  /** Where the page takes the head in, once it stands. */
  host: HTMLElement | null
  headHeight: number
  /** The name has left the screen, so the bar says it. */
  compact: boolean
}

export interface TripFrameOptions {
  title: () => string | null | undefined
  meta?: () => HeadMeta | null | undefined
  /** Handed the count the view's own tile carries, so the row never states a second one. */
  figure?: (tileCount: number) => string | null
  progress?: () => number | null
  search?: () => TripFrameSearch | null
}

const frames = shallowReactive(new Map<string, TripFrame>())

/** frameFor returns the frame registered for a path — null on a screen that is no trip view. */
export function frameFor(path: string): TripFrame | null {
  return frames.get(path) ?? null
}

/** setFrameFor registers a frame. Exported for tests and the composable. */
export function setFrameFor(path: string, frame: TripFrame): void {
  frames.set(path, frame)
}

/** clearFrameFor drops a path's frame, unless a newer page has taken the path since. */
export function clearFrameFor(path: string, frame: TripFrame): void {
  if (frames.get(path) === frame) frames.delete(path)
}

/** newTripFrame is a frame nothing has been said about yet. */
export function newTripFrame(): TripFrame {
  return shallowReactive({
    figure: null,
    progress: null,
    search: null,
    host: null,
    headHeight: 0,
    compact: false,
  })
}

/**
 * useTripFrame is how a trip view joins the trip frame (ADR-116): it registers
 * the page's head — in place of `setHeaderTitle` — with the figure and the
 * search its compact row shows. The view then renders its content in a
 * `TripContent` bound to the frame returned here.
 */
export function useTripFrame(options: TripFrameOptions): TripFrame {
  setHeaderTitle(options.title, options.meta)
  // Captured at setup, deliberately — see the note in useHeaderTitle.
  const { path, meta, params } = useRoute()
  const counts = inject(TRIP_VIEW_COUNTS, {})
  const countOf = meta?.tripView && counts[meta.tripView]
  const tripId = params?.tripId

  const frame = newTripFrame()
  watchEffect(() => {
    const count = countOf && typeof tripId === 'string' ? countOf(tripId) : 0
    frame.figure = options.figure?.(count) ?? null
  })
  watchEffect(() => (frame.progress = options.progress?.() ?? null))
  watchEffect(() => (frame.search = options.search?.() ?? null))
  setFrameFor(path, frame)
  onUnmounted(() => clearFrameFor(path, frame))
  return frame
}

/**
 * useTripFrameScroll is the scroll half, for `TripContent` alone: it follows
 * the page's scroller, says in the frame when the bar has to name the view,
 * and finishes a gesture that ended inside the head. In the wide frame the
 * head stands outside the page and only FR-21.17's `yielded` is left.
 */
export function useTripFrameScroll(
  content: ScrollContentRef,
  host: Ref<HTMLElement | null>,
  frame: TripFrame,
  wide: Ref<boolean>,
) {
  const headState = ref<HeadState>('whole')
  const tail = ref(0)
  let lastTop = 0
  let downwards = true

  function nameEnd(): number {
    const name = host.value?.querySelector('h1')
    if (!name) return frame.headHeight
    return name.getBoundingClientRect().bottom - host.value!.getBoundingClientRect().top
  }

  function follow(el: HTMLElement) {
    const top = el.scrollTop
    if (top !== lastTop) downwards = top > lastTop
    lastTop = top
    headState.value = headStateAt(top, frame.headHeight)
    frame.compact = headState.value !== 'whole' && top >= nameEnd()
  }

  async function finish(el: HTMLElement, asked: boolean) {
    if (wide.value) return
    follow(el)
    // Only at the top: anywhere else, taking the length back would move the page.
    if (headState.value === 'whole') tail.value = 0
    if (!asked) return
    const target = finishAt({ top: el.scrollTop, head: frame.headHeight, downwards })
    if (target === null) return
    if (target > 0) {
      const range = el.scrollHeight - el.clientHeight
      tail.value = tailFor({ range, tail: tail.value, head: frame.headHeight })
      await nextTick()
    }
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollTo({ top: target, behavior: still ? 'instant' : 'smooth' })
  }

  const { collapsed, scroller, onScroll, onScrollEnd } = useHeadScroll(content, {
    read: follow,
    rest: (el, asked) => void finish(el, asked),
  })

  // The head's height follows its text and the window; a page shown again after
  // Ionic hid it reports here too, and its offset is read afresh.
  let sizes: ResizeObserver | null = null
  watch(
    host,
    (el) => {
      sizes?.disconnect()
      frame.host = el
      if (!el || typeof ResizeObserver === 'undefined') return
      sizes = new ResizeObserver(() => {
        if (el.offsetHeight === 0) return
        frame.headHeight = el.offsetHeight
        if (scroller.value) follow(scroller.value)
      })
      sizes.observe(el)
    },
    { flush: 'post', immediate: true },
  )
  onUnmounted(() => {
    sizes?.disconnect()
    frame.host = null
  })

  return { headState, tail, collapsed, onScroll, onScrollEnd }
}
