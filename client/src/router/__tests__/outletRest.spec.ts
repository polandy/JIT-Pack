// @vitest-environment jsdom
/** A way back to a page the running page change is about to unmount waits for that change (G-9). */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createRouter, createWebHistory } from 'vue-router'

import { installOutletRest } from '../outletRest'

const Noop = { template: '<div />' }
let uninstall: () => void

/** A router standing on `/tasks`, reached from `/list`. */
async function routerOnTasks() {
  const router = createRouter({
    history: createWebHistory(),
    routes: ['/list', '/tasks', '/notes'].map((path) => ({ path, component: Noop })),
  })
  uninstall = installOutletRest(router)
  await router.push('/list')
  await router.push('/tasks')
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

  it('holds the way back to a replaced page until that page is hidden', async () => {
    const router = await routerOnTasks()
    await router.replace('/list')
    const { outlet, pages } = outletWith('tasks', 'list')
    changing(outlet)

    const asked = router.push('/tasks')
    await nextTask()
    expect(router.currentRoute.value.path).toBe('/list')

    pages[0]!.classList.add('ion-page-hidden')
    await asked
    expect(router.currentRoute.value.path).toBe('/tasks')
  })

  it('goes on when the replaced page is taken out rather than hidden', async () => {
    const router = await routerOnTasks()
    await router.replace('/list')
    const { outlet, pages } = outletWith('tasks', 'list')
    changing(outlet)

    const asked = router.push('/tasks')
    pages[0]!.remove()
    await asked
    expect(router.currentRoute.value.path).toBe('/tasks')
  })

  it('is not held by a page an earlier change left standing', async () => {
    const router = await routerOnTasks()
    await router.replace('/list')
    const { outlet, pages } = outletWith('leaked', 'tasks', 'list')
    changing(outlet)

    const asked = router.push('/tasks')
    pages[1]!.classList.add('ion-page-hidden')
    await asked
    expect(router.currentRoute.value.path).toBe('/tasks')
  })

  it('lets a change to any other page through at once', async () => {
    const router = await routerOnTasks()
    await router.replace('/list')
    changing(outletWith('tasks', 'list').outlet)

    await router.push('/notes')
    expect(router.currentRoute.value.path).toBe('/notes')
  })

  it('does not hold the way back to a page that stays mounted under a pushed one', async () => {
    const router = await routerOnTasks()
    await router.push('/notes')
    changing(outletWith('tasks', 'notes').outlet)

    await router.replace('/tasks')
    expect(router.currentRoute.value.path).toBe('/tasks')
  })

  it('does not hold the way back once the running change has ended', async () => {
    const router = await routerOnTasks()
    await router.replace('/list')
    const { outlet, pages } = outletWith('tasks', 'list')
    changing(outlet)
    pages[0]!.classList.add('ion-page-hidden')

    await router.push('/tasks')
    expect(router.currentRoute.value.path).toBe('/tasks')
  })
})
