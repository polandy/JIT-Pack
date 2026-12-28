// @vitest-environment jsdom
/** Page changes that overlapped end on the route's page, whatever Ionic made of them (G-9). */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { defineComponent, h, ref, watch } from 'vue'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'

import { useOutletRepair } from '../useOutletRepair'

const Noop = { template: '<div />' }
const NAMES = ['list', 'tasks', 'notes'] as const
type Name = (typeof NAMES)[number]

let router: Router
let app: VueWrapper
let outlet: HTMLElement
/** What the outlet's `v-if` went through: gone, then there again, is one repair. */
let stood: boolean[]
let endChanges: () => void

/** What Ionic leaves on screen: these pages in the outlet, the instance on each one's route record. */
function onScreen(...names: Name[]) {
  outlet.replaceChildren()
  for (const name of NAMES) {
    const page = document.createElement('div')
    page.className = names.includes(name) ? 'ion-page' : 'ion-page ion-page-hidden'
    outlet.append(page)
    router.resolve(`/${name}`).matched[0]!.instances = { default: { $el: page } as never }
  }
}

/** The same, with this page alone on screen and every element kept. */
function onScreenKeeping(shown: HTMLElement) {
  for (const page of outlet.children) page.classList.toggle('ion-page-hidden', page !== shown)
}

/** Every page change asked for so far has ended, and the frame after it has been drawn. */
async function changesEnd() {
  endChanges()
  await flushPromises()
  await new Promise(requestAnimationFrame)
  await flushPromises()
}

const REPAIRED = [false, true]

describe('useOutletRepair', () => {
  beforeEach(async () => {
    router = createRouter({
      history: createMemoryHistory(),
      routes: NAMES.map((name) => ({ path: `/${name}`, component: Noop })),
    })
    await router.push('/list')
    outlet = document.createElement('ion-router-outlet')
    const ended = ref(false)
    endChanges = () => (ended.value = true)
    // Like Ionic's: resolves once the changes before it have ended.
    const commit = () =>
      new Promise<boolean>((resolve) =>
        watch(ended, (yes) => yes && resolve(false), { immediate: true }),
      )
    Object.assign(outlet, { commit })
    document.body.replaceChildren(outlet)
    stood = []
    app = mount(
      defineComponent({
        setup() {
          const stands = useOutletRepair()
          watch(stands, (now) => stood.push(now), { flush: 'sync' })
          return () => h('div')
        },
      }),
      { global: { plugins: [router] } },
    )
  })
  afterEach(() => app.unmount())

  it('leaves the outlet alone when it shows the page of the route', async () => {
    await router.push('/tasks')
    onScreen('tasks')
    await changesEnd()
    expect(stood).toEqual([])
  })

  it.each<{ left: string; pages: Name[] }>([
    { left: 'no page at all', pages: [] },
    { left: 'the page before', pages: ['list'] },
    { left: 'two pages', pages: ['list', 'tasks'] },
  ])('takes the outlet away and builds it again when the change left $left', async ({ pages }) => {
    await router.push('/tasks')
    onScreen(...pages)
    await changesEnd()
    expect(stood).toEqual(REPAIRED)
  })

  it('builds it again when the page of the route never became visible', async () => {
    await router.push('/tasks')
    onScreen('tasks')
    outlet.children[1]!.classList.add('ion-page-invisible')
    await changesEnd()
    expect(stood).toEqual(REPAIRED)
  })

  it('shows a page a back change had left hidden, from the start of its change on', async () => {
    onScreen('list')
    const tasks = outlet.children[1] as HTMLElement
    tasks.style.setProperty('display', 'none')
    await router.push('/tasks')
    await flushPromises()
    expect(tasks.style.display).toBe('')

    // The back change was still running and ends only now.
    tasks.style.setProperty('display', 'none')
    onScreenKeeping(tasks)
    await changesEnd()
    expect(tasks.style.display).toBe('')
    expect(stood).toEqual([])
  })

  it('does not judge a change that has not ended', async () => {
    await router.push('/tasks')
    onScreen('list', 'tasks')
    await flushPromises()
    expect(stood).toEqual([])
    onScreen('tasks')
    await changesEnd()
    expect(stood).toEqual([])
  })

  it.each<{ what: string; pages: Name[]; taken: boolean; repaired: boolean[] }>([
    {
      what: 'waits for the last change while the page stands',
      pages: [],
      taken: false,
      repaired: [],
    },
    {
      what: 'repairs at once when it was taken out',
      pages: ['list'],
      taken: true,
      repaired: REPAIRED,
    },
  ])('with a change still to come: $what', async ({ pages, taken, repaired }) => {
    await router.push('/tasks')
    await flushPromises()
    // The first change ends; the one asked for next stays in the queue.
    endChanges()
    Object.assign(outlet, { commit: () => new Promise(() => {}) })
    await router.push('/notes')
    onScreen(...pages)
    if (taken) outlet.children[2]!.remove()
    await changesEnd()
    expect(stood).toEqual(repaired)
  })

  it('a Back overtaken by later taps is repaired once, for the route they ended on', async () => {
    await router.push('/tasks')
    router.back()
    await flushPromises()
    await router.push('/tasks')
    await router.push('/notes')
    onScreen('list')
    await changesEnd()
    expect(router.currentRoute.value.path).toBe('/notes')
    expect(stood).toEqual(REPAIRED)
  })

  it('looks at no change that moves no page', async () => {
    onScreen()
    await router.push('/list?item=i1')
    await changesEnd()
    expect(stood).toEqual([])
  })

  it('stops with the app', async () => {
    app.unmount()
    await router.push('/tasks')
    onScreen()
    await changesEnd()
    expect(stood).toEqual([])
  })
})
