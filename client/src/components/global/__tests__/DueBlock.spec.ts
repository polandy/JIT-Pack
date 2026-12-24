// @vitest-environment jsdom
/** *Fällig* (FR-7.14, FR-30.11): headed like every other section of the list (D5), not one level below. */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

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

  it('holds its rows in one card, under the head', () => {
    const wrapper = mount(DueBlock, {
      props: { title: 'Fällig', count: 1, testid: 'm6-due' },
      slots: { default: '<p class="row">Pasta</p>' },
    })
    expect(wrapper.findAll('.jp-card')).toHaveLength(1)
    expect(wrapper.get('.section-head + .jp-card').find('.row').text()).toBe('Pasta')
  })

  it('tints the card with the due plane and edges it in ember', () => {
    // The style, not the render: jsdom resolves no custom property, E2E-M25-25 reads the painted card.
    const source = readFileSync(
      resolve(process.cwd(), 'src/components/global/DueBlock.vue'),
      'utf8',
    )
    const card = /\.due-block :deep\(\.jp-card\)\s*\{([^}]*)\}/.exec(source)?.[1]
    expect(card).toContain('background: var(--jp-surface-due);')
    expect(card).toMatch(/border-color: color-mix\(in srgb, var\(--ct-ember\) 40%/)
  })
})
