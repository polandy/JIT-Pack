// @vitest-environment jsdom
/**
 * C4: a link another member's device synced is rendered as an href, so the
 * card and the connection's app link render only an http(s) address.
 */
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import ConnectionLegs from '../ConnectionLegs.vue'
import IdeaLinkCards from '../IdeaLinkCards.vue'
import { LINK_ROW, type IdeaLinkEntry } from '../domain/links'

function entry(id: string, url: string): IdeaLinkEntry {
  return { kind: LINK_ROW, id, url, label: null, position: 0 }
}

describe('link hrefs (C4)', () => {
  it('drops an idea link card whose address is not http(s)', () => {
    const wrapper = mount(IdeaLinkCards, {
      props: { links: [entry('l1', 'https://gorropu.info'), entry('l2', 'javascript:alert(1)')] },
    })

    const hrefs = wrapper
      .findAll('[data-testid="idea-detail-link"]')
      .map((a) => a.attributes('href'))
    expect(hrefs).toEqual(['https://gorropu.info'])
  })

  it('offers no app link for a connection whose address is not http(s)', () => {
    const wrapper = mount(ConnectionLegs, { props: { legs: [], link: 'javascript:alert(1)' } })

    expect(wrapper.find('[data-testid="connection-open-link"]').exists()).toBe(false)
  })

  it('still offers the app link for an http(s) address', () => {
    const wrapper = mount(ConnectionLegs, { props: { legs: [], link: 'https://www.sbb.ch/x' } })

    expect(wrapper.get('[data-testid="connection-open-link"]').attributes('href')).toBe(
      'https://www.sbb.ch/x',
    )
  })
})
