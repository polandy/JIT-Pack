import type { RouteLocationNormalized, Router } from 'vue-router'

const OUTLET = 'ion-router-outlet'
const PAGE = '.ion-page'
/** What Ionic sets on a page that has left. */
const PAGE_HIDDEN = 'ion-page-hidden'

/** The page a tap has asked for while the route still names the one before: loading, or waiting to be free. */
let pending: RouteLocationNormalized | null = null

/** The page a route is shown on; Ionic keeps the instance on the route record. */
function pageOf(route: RouteLocationNormalized): Element | null {
  const el: unknown = route.matched[route.matched.length - 1]?.instances?.default?.$el
  return el instanceof Element ? el.closest(PAGE) : null
}

const hasLeft = (page: Element) =>
  !page.parentElement?.matches(OUTLET) || page.classList.contains(PAGE_HIDDEN)

/** Resolves once this very page is hidden, or out of the outlet. */
function leaves(page: Element): Promise<void> {
  return new Promise((resolve) => {
    const observer = new MutationObserver(() => {
      if (!hasLeft(page)) return
      observer.disconnect()
      resolve()
    })
    observer.observe(page.parentElement!, { childList: true })
    observer.observe(page, { attributes: true, attributeFilter: ['class'] })
  })
}

/** pendingRoute is where the last tap leads if the route does not say so yet: the next tap counts from there. */
export function pendingRoute(): RouteLocationNormalized | null {
  return pending
}

/** cancelPendingChange stays on the current route: asking for it again makes the router drop the pending one. */
export async function cancelPendingChange(router: Router): Promise<void> {
  pending = null
  await router.replace(router.currentRoute.value.fullPath)
}

/** installOutletRest makes the way back to a page wait while Ionic is still taking that page away (G-9). */
export function installOutletRest(router: Router): () => void {
  // By path, the page the last change away from it left behind.
  const leaving = new Map<string, Element>()

  const hooks = [
    router.beforeEach((to, from) => {
      pending = to.path === from.path ? null : to
    }),
    router.beforeResolve(async (to, from) => {
      if (to.path === from.path) return
      // Asked again after each wait, as a change queued meanwhile may be taking the page away once more.
      for (let page = leaving.get(to.path); page && !hasLeft(page); page = leaving.get(to.path)) {
        await leaves(page)
      }
    }),
    router.afterEach((to, from, failure) => {
      if (to === pending) pending = null
      if (failure || to.path === from.path) return
      leaving.delete(to.path)
      const page = pageOf(from)
      if (page) leaving.set(from.path, page)
    }),
  ]

  // A page that fails to load reaches no `afterEach`; Ionic logs the error only while nobody else listens.
  const removeErrorHook = router.onError((error, to) => {
    if (to === pending) pending = null
    console.error(error)
  })

  return () => {
    pending = null
    removeErrorHook()
    for (const remove of hooks) remove()
  }
}
