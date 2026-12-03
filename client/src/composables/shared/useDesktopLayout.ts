import { onUnmounted, ref, type Ref } from 'vue'

/** G-9's breakpoint, the width at which a detail stands beside its list. */
const DESKTOP_QUERY = '(min-width: 900px)'

/** G-9's wide frame: the labelled sidebar and the head that carries the page's actions. */
const WIDE_QUERY = '(min-width: 1200px)'

/** Whether the window matches a media query, following it as the window is resized. */
function useMediaQuery(query: string): Ref<boolean> {
  const breakpoint = window.matchMedia(query)
  const matches = ref(breakpoint.matches)
  const onBreakpoint = (event: MediaQueryListEvent) => (matches.value = event.matches)
  breakpoint.addEventListener('change', onBreakpoint)
  onUnmounted(() => breakpoint.removeEventListener('change', onBreakpoint))
  return matches
}

/**
 * G-9: below the breakpoint a list's detail is a bottom sheet; at or above it
 * a persistent side panel beside the list, so selecting another row swaps the
 * panel's content instead of covering the list. Follows the window as it is
 * resized; call in a component's setup.
 */
export function useDesktopLayout(): Ref<boolean> {
  return useMediaQuery(DESKTOP_QUERY)
}

/** G-9's wide frame (ADR-114): sidebar and in-head actions from 1200px; call in setup. */
export function useWideLayout(): Ref<boolean> {
  return useMediaQuery(WIDE_QUERY)
}
