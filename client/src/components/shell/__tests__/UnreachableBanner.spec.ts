// @vitest-environment jsdom
// U1: the bar names the problem, promises nothing is lost and keeps its presses apart.
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'

import UnreachableBanner from '../UnreachableBanner.vue'

function mountBanner(retrying = false) {
  return mount(UnreachableBanner, { props: { retrying } })
}

describe('UnreachableBanner (U1)', () => {
  it('names the problem and that changes stay on the device', () => {
    const text = mountBanner().get('[data-testid="unreachable-banner"]').text()

    expect(text).toContain('Server not reachable')
    expect(text).toContain('Changes stay on this device')
  })

  it('emits a retry and nothing else on the retry press', async () => {
    const wrapper = mountBanner()

    await wrapper.get('[data-testid="unreachable-retry"]').trigger('click')

    expect(wrapper.emitted('retry')).toHaveLength(1)
    expect(wrapper.emitted('change')).toBeUndefined()
  })

  it('emits a change of connection on the other press', async () => {
    const wrapper = mountBanner()

    await wrapper.get('[data-testid="unreachable-change"]').trigger('click')

    expect(wrapper.emitted('change')).toHaveLength(1)
    expect(wrapper.emitted('retry')).toBeUndefined()
  })

  it('refuses a second retry while one is under way, but never traps the device behind it', () => {
    const wrapper = mountBanner(true)

    expect(wrapper.get('[data-testid="unreachable-retry"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-testid="unreachable-retry"]').text()).toBe('Trying …')
    expect(wrapper.get('[data-testid="unreachable-change"]').attributes('disabled')).toBeUndefined()
  })
})
