// @vitest-environment jsdom
/**
 * M4's header line (G-12): when it stands and when it gives its room away.
 */
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import type { TripKPIs } from '@/types/domain'

import PackingHeadline from '../PackingHeadline.vue'

const KPIS: TripKPIs = {
  totalItems: 3,
  packedItems: 1,
  totalWeight: 0,
  packedWeight: 0,
  totalValue: 0,
  packedValue: 0,
  totalPrepTasks: 0,
  resolvedPrepTasks: 0,
}

function mountHeadline(opts: { collapsed?: boolean; loaded?: boolean } = {}) {
  return mount(PackingHeadline, {
    props: {
      tripId: 't1',
      kpis: KPIS,
      loaded: opts.loaded ?? true,
      collapsed: opts.collapsed ?? false,
      tasks: [],
      taskState: 'open',
      taskLine: null,
      presenceUsers: [],
      memberProfiles: [],
      isDesktop: false,
    },
    global: {
      stubs: { ProgressFigure: true, TripTaskFigure: true, PresenceFacepile: true },
    },
  })
}

describe('PackingHeadline — the trip’s standing (G-12)', () => {
  it('shows the progress card', () => {
    const wrapper = mountHeadline()

    expect(wrapper.find('[data-testid="m4-progress-card"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="m4-header"]').classes()).not.toContain('collapsed')
  })

  it('yields to the list when the wide frame asks it to (FR-21.17)', () => {
    const wrapper = mountHeadline({ collapsed: true })

    expect(wrapper.get('[data-testid="m4-header"]').classes()).toContain('collapsed')
  })

  it('takes no room before the partition has arrived (ADR-033)', () => {
    const wrapper = mountHeadline({ loaded: false })

    expect(wrapper.get('[data-testid="m4-header"]').classes()).toContain('collapsed')
  })
})
