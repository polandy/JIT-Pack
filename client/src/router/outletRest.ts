import type { Router } from 'vue-router'

/** Ionic's announcement that its outlet starts a page change; it does not bubble. */
const OUTLET_CHANGING = 'ionNavWillChange'
/** What Ionic sets on a page that has left. */
const PAGE_HIDDEN = 'ion-page-hidden'
const PAGE_ON_SCREEN = `:scope > .ion-page:not(.${PAGE_HIDDEN})`

/** Resolves once one of the pages a change started with has left: hidden, or out of the outlet. */
function onePageLeft(outlet: Element): Promise<void> {
  const pages = [...outlet.querySelectorAll(PAGE_ON_SCREEN)]
  return new Promise((resolve) => {
    const observer = new MutationObserver(() => {
      const left = pages.some(
        (page) => page.parentElement !== outlet || page.classList.contains(PAGE_HIDDEN),
      )
      if (!left) return
      observer.disconnect()
      resolve()
    })
    observer.observe(outlet, {
      attributes: true,
      attributeFilter: ['class'],
      childList: true,
      subtree: true,
    })
  })
}

/** installOutletRest makes a way back to a page wait while the running page change is about to unmount it (G-9). */
export function installOutletRest(router: Router): () => void {
  const { history } = router.options
  let running: Promise<unknown> = Promise.resolve()
  let position = Number(history.state.position ?? 0)
  // Paths whose page Ionic unmounts when the change that left them ends.
  const goingForGood = new Set<string>()

  const onChanging = ({ target }: Event) => {
    if (target instanceof Element) running = Promise.all([running, onePageLeft(target)])
  }
  // Captured, because the event does not bubble up from the outlet.
  document.addEventListener(OUTLET_CHANGING, onChanging, true)

  const removeHook = router.afterEach((to, from, failure) => {
    if (failure) return
    const before = position
    position = Number(history.state.position ?? 0)
    if (to.path === from.path) return
    goingForGood.delete(to.path)
    // Only a step forward in the history keeps the page it leaves mounted.
    if (position <= before) goingForGood.add(from.path)
  })

  // Every other change goes through at once: the frame reads the next tap's meaning off the route.
  const removeGuard = router.beforeResolve(async (to, from) => {
    if (to.path !== from.path && goingForGood.has(to.path)) await running
  })

  return () => {
    document.removeEventListener(OUTLET_CHANGING, onChanging, true)
    removeHook()
    removeGuard()
  }
}
