import { onUnmounted, reactive, watchEffect } from 'vue'
import { useRoute } from 'vue-router'

/** A flow's step-back for the app bar's back, keyed by route path like `useHeaderActions` (D10b). */
const handlers = reactive(new Map<string, () => void>())

/** backHandlerFor returns the step-back a path has registered, if one is on. */
export function backHandlerFor(path: string): (() => void) | null {
  return handlers.get(path) ?? null
}

/** setHeaderBack registers the page's step-back; the getter returns `null` where back leaves as usual. */
export function setHeaderBack(getter: () => (() => void) | null): void {
  // Captured at setup, deliberately — see the note in useHeaderTitle.
  const path = useRoute().path
  watchEffect(() => {
    const handler = getter()
    if (handler) handlers.set(path, handler)
    else handlers.delete(path)
  })
  onUnmounted(() => handlers.delete(path))
}
