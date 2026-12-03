// @vitest-environment jsdom
/**
 * *Fällig* (FR-7.14, FR-30.11): the block read first is headed like every
 * other section of the list (D5), not one level below them.
 */
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import DueBlock from '../DueBlock.vue'

describe('DueBlock', () => {
  it('heads the block with the section head the list’s other sections carry', () => {
    const wrapper = mount(DueBlock, { props: { title: 'Fällig', count: 3, testid: 'm6-due' } })
    const head = wrapper.get('h2.jp-section-head')
    expect(head.get('.head-name').text()).toBe('Fällig')
    expect(head.get('.head-count').text()).toBe('3')
    expect(wrapper.find('ion-item-divider').exists()).toBe(false)
  })
})
