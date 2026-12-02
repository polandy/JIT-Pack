// @vitest-environment jsdom
/** U3 — a trip the device does not have says so and leads back to the trips. */
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'

import TripMissing from '../TripMissing.vue'

describe('TripMissing (U3)', () => {
  it('names the absence and offers the way back to the trips', () => {
    const wrapper = mount(TripMissing)

    expect(wrapper.get('[data-testid="trip-missing"]').text()).toContain(
      'This trip does not exist (anymore)',
    )
    expect(wrapper.get('[data-testid="trip-missing-to-list"]').text()).toBe('To the trips')
  })
})
