// @vitest-environment jsdom
/** A list section (M6, M25, M27): its rows live in a card, its head stands above it (ADR-116, "Rows live in cards"). */
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import ListSection from '../ListSection.vue'

const ROWS = '<p class="row">Milch</p><p class="row">Brot</p>'

function section(props: Record<string, unknown> = {}) {
  return mount(ListSection, {
    props: { title: 'Vor Ort', count: '2 offen', testid: 'section', ...props },
    slots: { default: ROWS },
  })
}

describe('ListSection', () => {
  it('draws every row inside one card', () => {
    const wrapper = section()
    expect(wrapper.findAll('.jp-card')).toHaveLength(1)
    expect(wrapper.get('.jp-card').findAll('.row')).toHaveLength(2)
  })

  it('stands its head above the card, not in it', () => {
    const wrapper = section()
    expect(wrapper.find('.jp-card .section-head').exists()).toBe(false)
    expect(wrapper.get('.section-head + .jp-card').findAll('.row')).toHaveLength(2)
  })

  it('keeps the card where the page draws the head itself', () => {
    const wrapper = section({ headless: true })
    expect(wrapper.find('.section-head').exists()).toBe(false)
    expect(wrapper.get('.jp-card').findAll('.row')).toHaveLength(2)
  })

  it('leaves the cards to its groups where it has any, so no card holds a card', () => {
    const wrapper = section({ grouped: true })
    expect(wrapper.find('.jp-card').exists()).toBe(false)
    expect(wrapper.findAll('.row')).toHaveLength(2)
  })
})
