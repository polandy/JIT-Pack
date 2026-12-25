// @vitest-environment jsdom
/**
 * How a trip view joins the trip frame (ADR-116): what it registers, and what
 * its scroller makes of the head. The rule's arithmetic is `lib/tripFrame.spec.ts`'s.
 */
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'

import { headFor } from '../useHeaderTitle'
import {
  frameFor,
  newTripFrame,
  setFrameFor,
  useTripFrame,
  useTripFrameScroll,
  type TripFrameOptions,
} from '../useTripFrame'
import { TRIP_VIEW_COUNTS } from '@/kernel/tripViewCounts'

const PATH = '/trips/t1/tasks'
const HEAD = 200
const NAME = 50

vi.mock('vue-router', () => ({
  useRoute: () => ({ path: PATH, meta: { tripView: 'tasks' }, params: { tripId: 't1' } }),
}))

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
})

function register(options: TripFrameOptions, counts = {}) {
  return mount(
    defineComponent({
      setup: () => {
        useTripFrame(options)
        return () => null
      },
    }),
    { global: { provide: { [TRIP_VIEW_COUNTS as symbol]: counts } } },
  )
}

describe('useTripFrame — a trip view registers its head, its name and its one figure', () => {
  it('puts the name into the page head and the figure into the frame, and follows both', async () => {
    const open = ref(3)
    register({ title: () => 'Tasks', meta: () => 'Samedan', figure: () => `${open.value} open` })

    expect(headFor(PATH)).toEqual({ title: 'Tasks', meta: 'Samedan' })
    expect(frameFor(PATH)?.figure).toBe('3 open')

    open.value = 2
    await nextTick()
    expect(frameFor(PATH)?.figure).toBe('2 open')
  })

  it('hands the figure the count the view’s own tile carries, never another one', () => {
    register(
      { title: () => 'Tasks', figure: (n) => `${n} open` },
      { tasks: (tripId: string) => (tripId === 't1' ? 7 : 0) },
    )

    expect(frameFor(PATH)?.figure).toBe('7 open')
  })

  it('has no figure and no progress for a view that names none', () => {
    register({ title: () => 'Luggage' })

    expect(frameFor(PATH)).toMatchObject({ figure: null, progress: null, search: null })
  })

  it('leaves with its page', () => {
    register({ title: () => 'Tasks' }).unmount()

    expect(frameFor(PATH)).toBeNull()
  })

  it('leaves the path to a newer copy of the page that has taken it since', () => {
    const page = register({ title: () => 'Tasks' })
    const newer = newTripFrame()
    setFrameFor(PATH, newer)

    page.unmount()

    expect(frameFor(PATH)).toBe(newer)
  })
})

/** A scroller of `range` scrollable pixels; `scrollTo` is recorded, not played. */
function stubScroller(range: number, natively = true) {
  const el = new EventTarget() as EventTarget & Record<string, unknown>
  const scrolls: ScrollToOptions[] = []
  Object.assign(el, {
    scrollTop: 0,
    clientHeight: 700,
    scrollHeight: 700 + range,
    scrollTo: (to: ScrollToOptions) => scrolls.push(to),
  })
  if (natively) el.onscrollend = null
  return { el: el as unknown as HTMLElement, scrolls }
}

function mountScroll(scrollElement: Promise<HTMLElement | null>, wide = false) {
  const frame = newTripFrame()
  frame.headHeight = HEAD
  let api!: ReturnType<typeof useTripFrameScroll>
  const wrapper = mount(
    defineComponent({
      setup: () => {
        const host = ref<HTMLElement | null>(null)
        const content = ref({
          $el: { getScrollElement: () => scrollElement, toggleAttribute: vi.fn() },
        } as unknown as { $el: HTMLIonContentElement })
        api = useTripFrameScroll(content, host, frame, ref(wide))
        return () => h('div', { ref: host }, [h('h1', 'Tasks')])
      },
    }),
  )
  const box = (bottom: number) => () => ({ top: 0, bottom }) as DOMRect
  wrapper.element.getBoundingClientRect = box(HEAD)
  wrapper.get('h1').element.getBoundingClientRect = box(NAME)
  return { frame, wrapper, api }
}

function scrolledTo(api: ReturnType<typeof useTripFrameScroll>, el: HTMLElement, top: number) {
  el.scrollTop = top
  api.onScroll({ detail: { scrollTop: top }, target: el } as never)
}

const swipe = (el: HTMLElement) => el.dispatchEvent(new Event('touchmove'))
const rest = async (el: HTMLElement) => {
  el.dispatchEvent(new Event('scrollend'))
  await flushPromises()
}

describe('useTripFrameScroll — the head scrolls away, and the bar takes the name over', () => {
  async function standing(range = 2000, wide = false) {
    const { el, scrolls } = stubScroller(range)
    const page = mountScroll(Promise.resolve(el), wide)
    await flushPromises()
    return { ...page, el, scrolls }
  }

  it('gives the frame the place the head is taken in at', async () => {
    const { frame, wrapper } = await standing()

    expect(frame.host).toBe(wrapper.element)
    wrapper.unmount()
    expect(frame.host).toBeNull()
  })

  it('goes compact once the name is under the bar, and back as it returns', async () => {
    const { api, el, frame } = await standing()

    scrolledTo(api, el, NAME - 10)
    expect(frame.compact).toBe(false)
    scrolledTo(api, el, NAME)
    expect(frame.compact).toBe(true)
    scrolledTo(api, el, 0)
    expect(frame.compact).toBe(false)
  })

  it('says where the head stands', async () => {
    const { api, el } = await standing()

    expect(api.headState.value).toBe('whole')
    scrolledTo(api, el, 90)
    expect(api.headState.value).toBe('between')
    scrolledTo(api, el, HEAD)
    expect(api.headState.value).toBe('gone')
  })

  it('finishes a swipe that ended inside the head in the direction it went', async () => {
    const { api, el, scrolls } = await standing()

    swipe(el)
    scrolledTo(api, el, 60)
    await rest(el)
    expect(scrolls).toEqual([{ top: HEAD, behavior: 'smooth' }])

    scrolledTo(api, el, 600)
    swipe(el)
    scrolledTo(api, el, 150)
    await rest(el)
    expect(scrolls.at(-1)).toEqual({ top: 0, behavior: 'smooth' })
  })

  it('finishes nothing for a scroll nobody made — a focus, a control brought into view', async () => {
    const { api, el, scrolls } = await standing()

    scrolledTo(api, el, 60)
    await rest(el)

    expect(scrolls).toEqual([])
  })

  it('jumps rather than glides where motion is reduced', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const { api, el, scrolls } = await standing()

    swipe(el)
    scrolledTo(api, el, 60)
    await rest(el)

    expect(scrolls).toEqual([{ top: HEAD, behavior: 'instant' }])
  })

  it('lends a page that scrolls by less than its head the length to finish on, until it is back at the top', async () => {
    const { api, el, scrolls } = await standing(80)

    swipe(el)
    scrolledTo(api, el, 80)
    await rest(el)
    expect(api.tail.value).toBe(HEAD - 80)
    expect(scrolls).toEqual([{ top: HEAD, behavior: 'smooth' }])

    scrolledTo(api, el, 0)
    await rest(el)
    expect(api.tail.value).toBe(0)
  })

  it('finishes nothing in the wide frame, whose head stands outside the page', async () => {
    const { api, el, scrolls } = await standing(2000, true)

    swipe(el)
    scrolledTo(api, el, 60)
    await rest(el)

    expect(scrolls).toEqual([])
  })

  it('keeps the whole head for a scroller that does not resolve', async () => {
    const { api, frame } = mountScroll(Promise.resolve(null))
    await flushPromises()

    expect(api.headState.value).toBe('whole')
    expect(frame.compact).toBe(false)
  })

  it('listens to nothing when the page has gone before its scroller resolves', async () => {
    const { el } = stubScroller(2000)
    const heard = vi.spyOn(el, 'addEventListener')
    let resolve!: (el: HTMLElement) => void
    const { wrapper, frame } = mountScroll(new Promise((r) => (resolve = r)))

    wrapper.unmount()
    resolve(el)
    await flushPromises()

    expect(heard).not.toHaveBeenCalled()
    expect(frame.host).toBeNull()
  })

  it('waits for the finger to lift where the engine has no scrollend of its own', async () => {
    const { el, scrolls } = stubScroller(2000, false)
    const { api } = mountScroll(Promise.resolve(el))
    await flushPromises()
    const touch = (type: string, touches: number) =>
      el.dispatchEvent(Object.assign(new Event(type), { touches: Array(touches) }))

    touch('touchstart', 1)
    swipe(el)
    scrolledTo(api, el, 60)
    api.onScrollEnd()
    await flushPromises()
    expect(scrolls, 'a finger held still is no rest').toEqual([])

    touch('touchend', 0)
    await flushPromises()
    expect(scrolls).toEqual([{ top: HEAD, behavior: 'smooth' }])
  })
})
