// @vitest-environment jsdom
// U4: an unknown address lands on the overview, and the shell owes one explanation.
import { describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import { routes } from '../index'
import { PATH } from '../paths'
import { takeUnknownRouteNotice } from '../unknownRoute'

describe('an unknown address (U4)', () => {
  it('lands on the overview and owes one notice', async () => {
    const router = createRouter({ history: createMemoryHistory(), routes })
    takeUnknownRouteNotice()

    await router.push('/no/such/screen')

    expect(router.currentRoute.value.path).toBe(PATH.dashboard)
    expect(takeUnknownRouteNotice()).toBe(true)
    expect(takeUnknownRouteNotice()).toBe(false)
  })

  it('owes nothing for an address a route matches', async () => {
    const router = createRouter({ history: createMemoryHistory(), routes })
    takeUnknownRouteNotice()

    await router.push(PATH.trips)

    expect(router.currentRoute.value.path).toBe(PATH.trips)
    expect(takeUnknownRouteNotice()).toBe(false)
  })
})
