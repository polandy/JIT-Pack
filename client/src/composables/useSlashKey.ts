import { onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'

/** The key that opens a screen's search (G-12). */
const SEARCH_KEY = '/'

/** Where a typed "/" is text. */
const TEXT_ENTRY = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])'

/** Ionic keeps a closed overlay in the DOM and marks it `overlay-hidden`. */
const OPEN_OVERLAY = ['ion-modal', 'ion-popover', 'ion-alert', 'ion-action-sheet', 'ion-loading']
  .map((tag) => `${tag}:not(.overlay-hidden)`)
  .join(', ')

/**
 * Focuses the search field of the page on view, and says whether there was
 * one. Looked up rather than handed over as a ref: `SearchRow` marks its
 * input, so a page needs no wiring of its own.
 */
export function focusSearchField(): boolean {
  const fields = document.querySelectorAll<HTMLInputElement>('[data-search-field]')
  const field = [...fields].find((input) => !input.closest('.ion-page-hidden'))
  field?.focus()
  return field !== undefined
}

function isMeantForSearch(event: KeyboardEvent): boolean {
  if (event.key !== SEARCH_KEY || event.defaultPrevented || event.isComposing) return false
  // Shift stays allowed: several layouts, the Swiss one among them, need it for "/".
  if (event.ctrlKey || event.metaKey || event.altKey) return false
  // The path's first entry is the real target, also out of a shadow root.
  const target = event.composedPath()[0]
  if (target instanceof Element && target.closest(TEXT_ENTRY)) return false
  return document.querySelector(OPEN_OVERLAY) === null
}

/**
 * Calls `open` for a "/" pressed outside a text field, while the calling
 * page is the current route (G-12) — Ionic keeps left pages mounted, so
 * being mounted says nothing about being on screen. `open` answers whether
 * it had a search to open; only then is the key taken from the browser.
 */
export function useSlashKey(open: () => boolean): void {
  // Captured at setup, deliberately — see the note in useHeaderTitle.
  const path = useRoute().path
  const router = useRouter()

  function onKeydown(event: KeyboardEvent): void {
    if (router.currentRoute.value.path !== path || !isMeantForSearch(event)) return
    if (open()) event.preventDefault()
  }

  onMounted(() => window.addEventListener('keydown', onKeydown))
  onUnmounted(() => window.removeEventListener('keydown', onKeydown))
}
