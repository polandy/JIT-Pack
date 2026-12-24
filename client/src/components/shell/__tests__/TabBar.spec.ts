// @vitest-environment jsdom
/**
 * G-1 / ADR-116 — the tab bar stands on every screen outside a trip and on none inside one.
 * Asked of the real route table, so a route added later is judged without being listed here.
 */
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, type RouteRecordRaw } from 'vue-router'

import TabBar from '../TabBar.vue'
import { routes } from '@/router'
import { PATH, TRIP_ID_PARAM, tripPath } from '@/router/paths'
import { TRIP_OPEN_ROUTE } from '@/router/tripOpening'
import { UNKNOWN_ROUTE_PATH } from '@/router/unknownRoute'

const resolver = createRouter({ history: createMemoryHistory(), routes })
let current = resolver.resolve(PATH.dashboard)

vi.mock('vue-router', async (original) => ({
  ...(await original<typeof import('vue-router')>()),
  useRoute: () => current,
}))
vi.mock('@ionic/vue', () => ({
  IonIcon: { template: '<i />' },
  IonLabel: { template: '<span><slot /></span>' },
  useIonRouter: () => ({ navigate: () => {} }),
}))

function showsBar(path: string): boolean {
  current = resolver.resolve(path.replace(/:[A-Za-z]+/g, 'x1'))
  return mount(TabBar).find('nav').exists()
}

// A redirect renders no page, and the trip-opening route is redirected before it matches one.
const screens = routes.filter(
  (route: RouteRecordRaw) =>
    route.component && route.name !== TRIP_OPEN_ROUTE && route.path !== UNKNOWN_ROUTE_PATH,
)
const tripViews = screens.filter((route) => route.meta?.tripView)
const inTrip = (route: RouteRecordRaw) => route.path.startsWith(tripPath(TRIP_ID_PARAM))
const tripChildren = screens.filter((route) => inTrip(route) && !route.meta?.tripView)
const outside = screens.filter((route) => !inTrip(route) && route.path !== PATH.newTrip)

describe('TabBar (G-1, ADR-116)', () => {
  it.each(tripViews.map((route) => route.path))('hides on the trip view %s', (path) => {
    expect(showsBar(path)).toBe(false)
  })

  it.each(tripChildren.map((route) => route.path))('hides inside a trip on %s', (path) => {
    expect(showsBar(path)).toBe(false)
  })

  it('hides on the trip wizard, a flow left by its back', () => {
    expect(showsBar(PATH.newTrip)).toBe(false)
  })

  it.each(outside.map((route) => route.path))('stands outside a trip on %s', (path) => {
    expect(showsBar(path)).toBe(true)
  })

  it('judges every kind of screen, the four anchors among them', () => {
    expect(tripViews.length).toBeGreaterThan(0)
    expect(tripChildren.length).toBeGreaterThan(0)
    expect(outside.map((route) => route.path)).toEqual(
      expect.arrayContaining([PATH.dashboard, PATH.trips, PATH.templates, PATH.items]),
    )
  })
})
