import { useIonRouter } from '@ionic/vue'
import { useRouter } from 'vue-router'

import type { TripViewEntry, TripViewId } from '@/lib/tripViews'

/** useTripViewSwitch returns the way from one of a trip's views to another, for the tiles and the sheet alike. */
export function useTripViewSwitch(current: () => TripViewId): (view: TripViewEntry) => void {
  const router = useRouter()
  const ionRouter = useIonRouter()

  /** The packing list is the others' parent (ADR-011), so reaching it is a return, not a push (ADR-046). */
  return (view) => {
    if (view.id === current()) {
      // Staying is an answer too: it drops a view tapped just before that is still loading.
      void router.replace(router.currentRoute.value.fullPath)
      return
    }
    if (view.id === 'packing') ionRouter.navigate(view.path, 'back', 'replace')
    else router.push(view.path)
  }
}
