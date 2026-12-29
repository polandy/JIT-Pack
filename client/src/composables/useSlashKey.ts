import { getCurrentInstance, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'

/** The key that opens a screen's search (G-12). */
export const SEARCH_KEY = '/'

/** What `SearchRow` marks its input with. */
const SEARCH_FIELD = '[data-search-field]'

/** Where a typed "/" is text. */
const TEXT_ENTRY =
  'input, textarea, select, ion-select, [contenteditable]:not([contenteditable="false"])'

/** Ionic keeps a closed overlay in the DOM and marks it `overlay-hidden`. */
const OPEN_OVERLAY = ['ion-modal', 'ion-popover', 'ion-alert', 'ion-action-sheet', 'ion-loading']
  .map((tag) => `${tag}:not(.overlay-hidden)`)
  .join(', ')

/**
 * Focuses the search field inside `page`, and says whether there was one.
 * Looked up rather than handed over as a ref: `SearchRow` marks its input,
 * so a page needs no wiring of its own.
 *
 * Within the calling page only, never the document: during a transition the
 * page being left is not yet marked hidden and stands first, and its field
 * would take the focus only to lose it as the page goes. The app bar is the
 * one other place, where a trip view's field stands (ADR-116): it is always
 * the current route's.
 */
export function focusSearchField(page: ParentNode): boolean {
  const field =
    page.querySelector<HTMLInputElement>(SEARCH_FIELD) ??
    document.querySelector<HTMLInputElement>(`ion-header ${SEARCH_FIELD}`)
  field?.focus()
  return field !== null
}

/** Whether a pressed key is the screen's to act on: not taken already, not typed as text, not under an open overlay. */
export function isUnclaimedKey(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || event.isComposing) return false
  // Shift stays allowed: several layouts, the Swiss one among them, need it for "/".
  if (event.ctrlKey || event.metaKey || event.altKey) return false
  // The whole path: `closest` would stop at a shadow root and miss the host.
  if (event.composedPath().some((node) => node instanceof Element && node.matches(TEXT_ENTRY)))
    return false
  return document.querySelector(OPEN_OVERLAY) === null
}

function isMeantForSearch(event: KeyboardEvent): boolean {
  return event.key === SEARCH_KEY && isUnclaimedKey(event)
}

/**
 * Calls `open`, with the calling page's element, for a "/" pressed outside a text field, while the calling
 * page is the current route (G-12) — Ionic keeps left pages mounted, so
 * being mounted says nothing about being on screen. `open` answers whether
 * it had a search to open; only then is the key taken from the browser.
 */
export function useSlashKey(open: (page: ParentNode) => boolean): void {
  // The page component calling: its root is the `IonPage` element.
  const instance = getCurrentInstance()!
  // Captured at setup, deliberately — see the note in useHeaderTitle.
  const path = useRoute().path
  const router = useRouter()

  function onKeydown(event: KeyboardEvent): void {
    if (router.currentRoute.value.path !== path || !isMeantForSearch(event)) return
    if (open(instance.proxy!.$el as ParentNode)) event.preventDefault()
  }

  onMounted(() => window.addEventListener('keydown', onKeydown))
  onUnmounted(() => window.removeEventListener('keydown', onKeydown))
}
