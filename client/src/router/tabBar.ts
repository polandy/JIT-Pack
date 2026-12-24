import type { RouteMeta } from 'vue-router'

/**
 * Whether a screen stands without the tab bar below the G-9 breakpoint (G-1,
 * ADR-116): every screen inside a trip, and the trip wizard. A trip view says
 * so by being one (`meta.tripView`); a screen under a trip that is not one, and
 * the wizard, carry `meta.noTabBar`.
 */
export function hidesTabBar(meta: RouteMeta): boolean {
  return meta.tripView !== undefined || meta.noTabBar === true
}
