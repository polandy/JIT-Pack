// @vitest-environment jsdom
/**
 * The page a trip view's head stands in (ADR-116). How it scrolls is
 * `useTripFrame.spec.ts`'s; here is what the page keeps once it is left.
 */
import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, reactive } from 'vue'

import TripContent from '../TripContent.vue'
import { newTripFrame } from '@/composables/shared/useTripFrame'

const TASKS = '/trips/t1/tasks'
const NOTES = '/trips/t1/notes'
const HEAD = 182

const route = reactive({ path: TASKS })
vi.mock('vue-router', () => ({ useRoute: () => route }))

beforeEach(() => {
  route.path = TASKS
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
})

describe('TripContent — the room for the head', () => {
  it('is kept while the page is being left, and is the head’s own while it is on view', async () => {
    const frame = newTripFrame()
    const page = mount(TripContent, { props: { frame } })
    frame.headHeight = HEAD
    await nextTick()
    const host = page.get<HTMLElement>('.trip-head-host').element
    expect(host.style.minHeight).toBe('')

    route.path = NOTES
    await nextTick()
    expect(host.style.minHeight).toBe(`${HEAD}px`)

    route.path = TASKS
    await nextTick()
    expect(host.style.minHeight).toBe('')
  })
})
