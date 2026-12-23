// @vitest-environment jsdom
/** A way back to a page that is still leaving waits until that page has left (G-9). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRouter, createWebHistory, type Router } from 'vue-router'

import { cancelPendingChange, pendingRoute, installOutletRest } from '../outletRest'

const Noop = { template: '<div />' }
const HIDDEN = 'ion-page-hidden'
let uninstall: () => void
let router: Router
let pages: Record<'list' | 'tasks' | 'notes', HTMLElement>

const path = () => router.currentRoute.value.path

/** Every navigation that was not held has confirmed by the next task. */
const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

/** The path while `page` is still leaving, and the one once it has left. */
async function pathsAround(page: HTMLElement, asked: Promise<unknown>) {
  await nextTask()
  const before = path()
  page.classList.add(HIDDEN)
  await asked
  return [before, path()]
}

describe('outletRest', () => {
  beforeEach(async () => {
    document.body.innerHTML = '<ion-router-outlet></ion-router-outlet>'
    router = createRouter({
      history: createWebHistory(),
      routes: ['/list', '/tasks', '/notes'].map((path) => ({ path, component: Noop })),
    })
    uninstall = installOutletRest(router)
    pages = {} as typeof pages
    for (const name of ['list', 'tasks', 'notes'] as const) {
      const page = document.createElement('div')
      page.className = 'ion-page'
      document.querySelector('ion-router-outlet')!.append(page)
      pages[name] = page
      // Ionic writes the page's instance onto its route record.
      router.resolve(`/${name}`).matched[0]!.instances = { default: { $el: page } as never }
    }
    await router.push('/tasks')
  })
  afterEach(() => uninstall())

  it('holds the way back to a leaving page until that page is hidden', async () => {
    await router.replace('/list')
    expect(await pathsAround(pages.tasks, router.push('/tasks'))).toEqual(['/list', '/tasks'])
  })

  it('holds it for a page a pushed one covers too', async () => {
    await router.push('/notes')
    expect(await pathsAround(pages.tasks, router.replace('/tasks'))).toEqual(['/notes', '/tasks'])
  })

  it('goes on when the leaving page is taken out rather than hidden', async () => {
    await router.replace('/list')
    const asked = router.push('/tasks')
    pages.tasks.remove()
    await asked
    expect(path()).toBe('/tasks')
  })

  it('is not let go by another page leaving, whichever change that belongs to', async () => {
    await router.push('/notes')
    await router.replace('/list')
    const asked = router.push('/notes')
    pages.tasks.classList.add(HIDDEN)
    expect(await pathsAround(pages.notes, asked)).toEqual(['/list', '/notes'])
  })

  it('three taps, there and back and there: each way back waits for its own page', async () => {
    await router.push('/list')
    expect(await pathsAround(pages.tasks, router.push('/tasks'))).toEqual(['/list', '/tasks'])
    pages.tasks.classList.remove(HIDDEN)
    expect(await pathsAround(pages.list, router.push('/list'))).toEqual(['/tasks', '/list'])
  })

  it('waits again when the page came back and is leaving once more', async () => {
    await router.replace('/list')
    const asked = router.push('/tasks')
    pages.tasks.classList.add(HIDDEN)
    pages.tasks.classList.remove(HIDDEN)
    expect(await pathsAround(pages.tasks, asked)).toEqual(['/list', '/tasks'])
  })

  it('lets a change to any other page through at once', async () => {
    await router.replace('/list')
    await router.push('/notes')
    expect(path()).toBe('/notes')
  })

  it('does not hold a change of the query, which moves no page', async () => {
    await router.push('/tasks?item=i1')
    expect(router.currentRoute.value.query.item).toBe('i1')
  })

  it('names the pending route while it waits, and none afterwards', async () => {
    await router.replace('/list')
    expect(pendingRoute()).toBeNull()
    const asked = router.push('/tasks')
    await nextTask()
    expect(pendingRoute()?.path).toBe('/tasks')
    pages.tasks.classList.add(HIDDEN)
    await asked
    expect(pendingRoute()).toBeNull()
  })

  it('names the pending route while its page still loads', async () => {
    let load: (page: typeof Noop) => void
    router.addRoute({ path: '/slow', component: () => new Promise((resolve) => (load = resolve)) })
    const asked = router.push('/slow')
    await nextTask()
    expect(path()).toBe('/tasks')
    expect(pendingRoute()?.path).toBe('/slow')
    load!(Noop)
    await asked
    expect(pendingRoute()).toBeNull()
  })

  it('forgets a pending route whose page fails to load, and says so', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const lost = new Error('chunk lost')
    router.addRoute({ path: '/lost', component: () => Promise.reject(lost) })
    await expect(router.push('/lost')).rejects.toBe(lost)
    expect(pendingRoute()).toBeNull()
    expect(logged).toHaveBeenCalledWith(lost)
    logged.mockRestore()
  })

  it('a cancelled change stays away when its page has left', async () => {
    await router.replace('/list?item=i1')
    const asked = router.push('/tasks')
    await nextTask()
    await cancelPendingChange(router)
    expect(pendingRoute()).toBeNull()
    pages.tasks.classList.add(HIDDEN)
    await asked
    expect(router.currentRoute.value.fullPath).toBe('/list?item=i1')
  })

  it('a change to another page takes the place of the held one', async () => {
    await router.replace('/list')
    const asked = router.push('/tasks')
    await nextTask()
    await router.push('/notes')
    expect(pendingRoute()).toBeNull()
    pages.tasks.classList.add(HIDDEN)
    await asked
    expect(path()).toBe('/notes')
  })
})
