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

/** installOutletRest makes a page change wait for the running one, whose end hides its leaving page even if asked back (G-9). */
export function installOutletRest(router: Router): () => void {
  let running: Promise<void> = Promise.resolve()

  const onChanging = ({ target }: Event) => {
    if (target instanceof Element) running = onePageLeft(target)
  }
  // Captured, because the event does not bubble up from the outlet.
  document.addEventListener(OUTLET_CHANGING, onChanging, true)

  // `beforeResolve`, so the page's chunk loads during the wait.
  const removeGuard = router.beforeResolve(async (to, from) => {
    if (to.path !== from.path) await running
  })

  return () => {
    document.removeEventListener(OUTLET_CHANGING, onChanging, true)
    removeGuard()
  }
}
