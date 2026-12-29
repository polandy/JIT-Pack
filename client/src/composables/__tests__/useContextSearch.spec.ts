// @vitest-environment jsdom
import { mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'

import { useContextSearch } from '../useContextSearch'

const current = vi.hoisted(() => ({ path: '/tabs/trips' }))

vi.mock('vue-router', () => ({
  useRoute: () => ({ path: current.path }),
  useRouter: () => ({
    currentRoute: {
      get value() {
        return { path: current.path }
      },
    },
  }),
}))

let page: VueWrapper
let search: ReturnType<typeof useContextSearch>

/** A field as `SearchRow` marks it, on a page of its own. */
function field(pageClass = 'ion-page'): HTMLInputElement {
  return append(`<div class="${pageClass}"><input data-search-field /></div>`).querySelector(
    'input',
  )!
}

function press(init: KeyboardEventInit = {}, target: EventTarget = document.body): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key: '/',
    bubbles: true,
    cancelable: true,
    ...init,
  })
  target.dispatchEvent(event)
  return event
}

function append(html: string): HTMLElement {
  const host = document.createElement('div')
  host.innerHTML = html
  document.body.appendChild(host)
  return host.firstElementChild as HTMLElement
}

beforeEach(() => {
  current.path = '/tabs/trips'
  // The calling page with its own field, in the document as a page is.
  page = mount(
    defineComponent({
      setup() {
        search = useContextSearch()
        return () => h('div', { class: 'ion-page' }, [h('input', { 'data-search-field': '' })])
      },
    }),
    { attachTo: document.body },
  )
})

afterEach(() => {
  page.unmount()
  document.body.innerHTML = ''
})

describe('"/" opens the search of the screen (G-12, FR-25.11k)', () => {
  it('opens the collapsed search and keeps the character out of it', () => {
    const event = press()

    expect(search.isOpen.value).toBe(true)
    expect(event.defaultPrevented).toBe(true)
  })

  it('focuses the field that is already there, without closing it', () => {
    search.toggle()

    const event = press()

    expect(search.isOpen.value).toBe(true)
    expect(document.activeElement).toBe(page.get('input').element)
    expect(event.defaultPrevented).toBe(true)
  })

  it.each([
    ['not yet hidden, while the transition runs', 'ion-page'],
    ['already hidden', 'ion-page ion-page-hidden'],
  ])('focuses its own field, not that of the page left behind (%s)', (_, leftClass) => {
    // Ionic keeps the left page earlier in the document.
    document.body.prepend(field(leftClass).parentElement!)
    search.toggle()

    press()

    expect(document.activeElement).toBe(page.get('input').element)
  })

  it('accepts Shift, which is how several layouts type "/"', () => {
    press({ shiftKey: true })

    expect(search.isOpen.value).toBe(true)
  })

  it.each([
    ['an input', '<input />'],
    ['a textarea', '<textarea></textarea>'],
    ['a select', '<select></select>'],
    ['contenteditable text', '<div contenteditable="true"><span></span></div>'],
  ])('leaves "/" alone while typing in %s', (_, html) => {
    const element = append(html)
    const event = press({}, element.querySelector('span') ?? element)

    expect(search.isOpen.value).toBe(false)
    expect(event.defaultPrevented).toBe(false)
  })

  it('leaves "/" alone on a focused ion-select, whose own parts are in a shadow root', () => {
    const inside = document.createElement('button')
    append('<ion-select></ion-select>').attachShadow({ mode: 'open' }).appendChild(inside)

    const event = press({ composed: true }, inside)

    expect(search.isOpen.value).toBe(false)
    expect(event.defaultPrevented).toBe(false)
  })

  it('names the key on its header action, for the wide head to show', () => {
    expect(search.action().keyHint).toBe('/')
  })

  it.each([
    ['Ctrl', { ctrlKey: true }],
    ['Meta', { metaKey: true }],
    ['Alt', { altKey: true }],
    ['a composition', { isComposing: true }],
    ['another key', { key: 'a' }],
  ])('leaves a press with %s to the browser', (_, init) => {
    const event = press(init)

    expect(search.isOpen.value).toBe(false)
    expect(event.defaultPrevented).toBe(false)
  })

  it('does nothing on a page Ionic keeps mounted after it was left', () => {
    current.path = '/tabs/templates'

    press()

    expect(search.isOpen.value).toBe(false)
  })

  it('does nothing under an open sheet or dialog', () => {
    append('<ion-modal></ion-modal>')

    press()

    expect(search.isOpen.value).toBe(false)
  })

  it('is not held back by an overlay that is closed', () => {
    append('<ion-modal class="overlay-hidden"></ion-modal>')

    press()

    expect(search.isOpen.value).toBe(true)
  })

  it('stops listening once the page is gone', () => {
    page.unmount()

    press()

    expect(search.isOpen.value).toBe(false)
  })
})
