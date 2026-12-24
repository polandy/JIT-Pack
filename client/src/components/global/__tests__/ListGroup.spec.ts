// @vitest-environment jsdom
/** A group of a list (M6's tags, M25's tasks): its heading stands on the page, its rows in a card (ADR-116). */
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import ListGroup from '../ListGroup.vue'

function group(props: Record<string, unknown> = {}) {
  return mount(ListGroup, {
    props: { title: 'Apotheke', dropTarget: 'tag:Apotheke', ...props },
    slots: { default: '<p class="row">Salbe</p>' },
  })
}

describe('ListGroup', () => {
  it('puts a carded group’s rows in one card under its heading', () => {
    const wrapper = group({ card: true })
    expect(wrapper.findAll('.jp-card')).toHaveLength(1)
    expect(wrapper.get('.jp-card').find('.row').exists()).toBe(true)
    expect(wrapper.get('.jp-card').text()).not.toContain('Apotheke')
  })

  it('takes a drop on the heading and on the card alike', () => {
    const target = group({ card: true }).get('[data-drop-target="tag:Apotheke"]')
    expect(target.text()).toContain('Apotheke')
    expect(target.find('.jp-card .row').exists()).toBe(true)
  })

  it('draws no card unless asked, as on the inventory', () => {
    const wrapper = group()
    expect(wrapper.find('.jp-card').exists()).toBe(false)
    expect(wrapper.find('.row').exists()).toBe(true)
  })
})
