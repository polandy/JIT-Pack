// @vitest-environment jsdom
/** A page change asked for while another is still running waits for it (G-9). */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import { installOutletRest } from '../outletRest'

const Noop = { template: '<div />' }
let uninstall: () => void

function makeRouter() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: ['/list', '/tasks', '/notes'].map((path) => ({ path, component: Noop })),
  })
  uninstall = installOutletRest(router)
  return router
}

/** An outlet holding one page per name; Ionic's own classes say which are on screen. */
function outletWith(...names: string[]) {
  const outlet = document.createElement('ion-router-outlet')
  const pages = names.map((name) => {
    const page = document.createElement('div')
    page.className = 'ion-page'
    page.id = name
    outlet.append(page)
    return page
  })
  document.body.append(outlet)
  return { outlet, pages }
}

/** Ionic's announcement, which does not bubble. */
const changing = (outlet: Element) => outlet.dispatchEvent(new CustomEvent('ionNavWillChange'))

/** Every navigation that was not held has confirmed by the next task. */
const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

describe('outletRest', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => uninstall())

  it('lets a page change through while the outlet rests', async () => {
    const router = makeRouter()
    outletWith('list')
    await router.push('/tasks')
    expect(router.currentRoute.value.path).toBe('/tasks')
  })

  it('holds a page change until the leaving page of the running one is hidden', async () => {
    const router = makeRouter()
    await router.push('/list')
    const { outlet, pages } = outletWith('tasks', 'list')
    changing(outlet)

    const asked = router.push('/tasks')
    await nextTask()
    expect(router.currentRoute.value.path).toBe('/list')

    pages[0]!.classList.add('ion-page-hidden')
    await asked
    expect(router.currentRoute.value.path).toBe('/tasks')
  })

  it('goes on when the leaving page is taken out rather than hidden', async () => {
    const router = makeRouter()
    await router.push('/list')
    const { outlet, pages } = outletWith('tasks', 'list')
    changing(outlet)

    const asked = router.push('/tasks')
    pages[0]!.remove()
    await asked
    expect(router.currentRoute.value.path).toBe('/tasks')
  })

  it('the last of several held page changes is the one that lands', async () => {
    const router = makeRouter()
    await router.push('/list')
    const { outlet, pages } = outletWith('tasks', 'list')
    changing(outlet)

    const first = router.push('/tasks')
    const second = router.push('/notes')
    pages[0]!.classList.add('ion-page-hidden')
    await Promise.all([first, second])
    expect(router.currentRoute.value.path).toBe('/notes')
  })

  it('does not hold a change of the query, which moves no page', async () => {
    const router = makeRouter()
    await router.push('/list')
    const { outlet } = outletWith('tasks', 'list')
    changing(outlet)

    await router.push('/list?item=i1')
    expect(router.currentRoute.value.query.item).toBe('i1')
  })

  it('is not held by a page an earlier change left standing', async () => {
    const router = makeRouter()
    await router.push('/list')
    const { outlet, pages } = outletWith('leaked', 'tasks', 'list')
    changing(outlet)

    const asked = router.push('/tasks')
    pages[1]!.classList.add('ion-page-hidden')
    await asked
    expect(router.currentRoute.value.path).toBe('/tasks')
  })
})
