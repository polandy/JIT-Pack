/**
 * The shopping module's public face (FR-30.3, ADR-066) — what the composition
 * root wires, and the only file outside code may reach into this directory
 * through (the router's lazy page import aside). The dev seed uses it too, to
 * write its entries through the module's own actions.
 */
import { IDEA_RESULT_SHOPPING, type IdeaResultSource } from '@/domain/shared/ideaBridge'
import { tripSubPath } from '@/router/paths'
import type { FeatureModule } from '@/kernel/moduleContribution'
import type { ShoppingSource } from '@/kernel/shoppingSources'
import type { DuePurchases } from '@/kernel/tripCards'
import { createShoppingActions, ownEntriesSource, shoppingCloseCrossing } from './actions'
import { shoppingActivityReaders } from './activity'
import { shoppingTally } from './list'
import ShoppingDashboardCard from './ShoppingDashboardCard.vue'
import { shoppingFeatureStore, useShoppingStore } from './store'

export { createShoppingActions, useShoppingStore }

/** The module's registration (ADR-066), folded by the composition root. */
export const shoppingModule: FeatureModule = {
  featureStore: shoppingFeatureStore,
  contribute(host) {
    const shoppingStore = useShoppingStore()
    const actions = createShoppingActions(host.module, shoppingStore)
    const own = ownEntriesSource(shoppingStore, actions)
    // U6: the own entries are one source among the others for every count.
    const sources = () => [own, ...host.shoppingSources()]
    return {
      activityReaders: shoppingActivityReaders,
      // FR-30.7: the trip's shopping card on the dashboard.
      tripCards: [ShoppingDashboardCard],
      ideaResults: [shoppingIdeaResults()],
      viewCounts: { shopping: shoppingCount(sources, () => host.today()) },
      duePurchases: duePurchases(sources),
      // FR-7.12: closing the packing ends *before departure* on the shopping list too.
      closeCrossings: [shoppingCloseCrossing(shoppingStore, actions)],
    }
  },
}

/**
 * The trip switcher's shopping count: every open line on both lists, the own
 * entries among them (FR-21.21) — {@link shoppingTally}'s `open`.
 */
export function shoppingCount(
  sources: () => readonly ShoppingSource[],
  today: () => string,
): (tripId: string) => number {
  return (tripId) => shoppingTally(tripId, sources(), today()).open
}

/**
 * FR-30.10: the trip's lines still to buy, on either list, that M6 lifts into
 * its *Fällig* block — the overdue ones counted apart — for M1's due line, by
 * the same {@link shoppingTally} as the block's own count (U6).
 */
export function duePurchases(sources: () => readonly ShoppingSource[]): DuePurchases {
  return (tripId, today) => {
    const { due, overdue } = shoppingTally(tripId, sources(), today)
    return { due, overdue }
  }
}

/**
 * FR-29.13: the list's own entries made from an idea, for the idea's *Daraus
 * gemacht* — the shopping module's half of `domain/shared/ideaBridge.ts`.
 */
export function shoppingIdeaResults(): IdeaResultSource {
  const shoppingStore = useShoppingStore()
  return {
    results: (tripId, ideaId) =>
      shoppingStore
        .getEntries(tripId)
        .filter((entry) => entry.idea_id === ideaId)
        .map((entry) => ({
          key: `shopping:${entry.id}`,
          kind: IDEA_RESULT_SHOPPING,
          title: entry.name,
          done: entry.bought,
          path: tripSubPath(tripId, 'shopping'),
        })),
  }
}

/** The module's rows and their vocabulary, for the composition root and the dev seed. */
export * from './types'
