import { nextTick, onUnmounted, readonly, ref, type Ref } from 'vue'
import { useRouter, type RouteLocationNormalized } from 'vue-router'

const OUTLET = 'ion-router-outlet'
const PAGE_ON_SCREEN = ':scope > .ion-page:not(.ion-page-hidden)'
/** What Ionic sets on a page until its change starts. */
const NOT_SHOWN_YET = 'ion-page-invisible'

/** The route's page, as long as it stands; Ionic keeps its instance on the route record. */
function pageOf(route: RouteLocationNormalized): Element | null {
  const el: unknown = route.matched[route.matched.length - 1]?.instances?.default?.$el
  return el instanceof Element && el.isConnected ? el : null
}

/** Whether the outlet shows the route's page and nothing else. */
function shows(outlet: Element, route: RouteLocationNormalized): boolean {
  const pages = outlet.querySelectorAll(PAGE_ON_SCREEN)
  const page = pageOf(route)
  return pages.length === 1 && pages[0] === page && !page.classList.contains(NOT_SHOWN_YET)
}

/** Takes off the `display: none` Ionic's back animation leaves on a page the outlet then keeps (@ionic/vue 9.1.2). */
function unhide(route: RouteLocationNormalized): void {
  const page = pageOf(route)
  if (page instanceof HTMLElement) page.style.removeProperty('display')
}

/** Resolves once the outlet has ended every page change asked of it so far, however each ended. */
async function atRest(outlet: HTMLIonRouterOutletElement): Promise<void> {
  // A change from a thing to itself does nothing, but waits its turn behind the ones before it.
  await outlet.commit(outlet, outlet)
  // Ionic takes the page that was left away right after its change, before the next frame.
  await new Promise(requestAnimationFrame)
}

/** useOutletRepair says whether the outlet stands: it is built again when overlapping page changes left another screen than the route's (G-9). */
export function useOutletRepair(): Readonly<Ref<boolean>> {
  const router = useRouter()
  const stands = ref(true)
  let latest = 0

  const stop = router.afterEach(async (to, from, failure) => {
    if (failure || to.path === from.path) return
    const change = ++latest
    // By then the outlet has been asked for this change.
    await nextTick()
    const outlet = document.querySelector<HTMLIonRouterOutletElement>(OUTLET)
    if (!outlet) return
    unhide(router.currentRoute.value)
    await atRest(outlet)
    if (!outlet.isConnected) return
    const route = router.currentRoute.value
    // A back change still running at the first call has put it on since.
    unhide(route)
    // With a change still to come only a page taken out is sure to be wrong: nothing brings it back.
    if (change === latest ? shows(outlet, route) : pageOf(route)) return
    stands.value = false
    // The old pages have to be gone, or they sign off the head and actions the new ones sign on under the same path.
    await nextTick()
    stands.value = true
  })
  onUnmounted(stop)

  return readonly(stands)
}
