/** FR-2.9: M2's *Add to calendar* — the trip and its dated open tasks, saved as `.ics`. */
import { useOrchestrator } from '@/composables/shared/useOrchestrator'
import { presentToast } from '@/composables/shared/toast'
import { useTripTasks } from '@/composables/useTripTasks'
import { tripCalendar } from '@/domain/tripCalendar'
import { t } from '@/i18n'
import { safeFilename, saveText } from '@/lib/download'
import { FAB_ANCHOR } from '@/lib/fabAnchors'
import { useTripStore } from '@/stores/tripStore'

const CALENDAR_MEDIA_TYPE = 'text/calendar;charset=utf-8'

export function useTripCalendar() {
  const orchestrator = useOrchestrator()
  const tripStore = useTripStore()
  const { tasksOf } = useTripTasks()

  /**
   * The tasks live in the trip's own partition (ADR-033), which M2 need not
   * hold yet. A file written without them would read as „nothing to do", so
   * none is written and the person is told.
   */
  async function saveTripCalendar(tripId: string): Promise<void> {
    if (!orchestrator.tripDataLoaded(tripId)) {
      await orchestrator.ensureTripData(tripId).catch(() => {})
    }
    if (!orchestrator.tripDataLoaded(tripId)) {
      await presentToast({ message: t('trips.calendarNotLoaded'), positionAnchor: FAB_ANCHOR.m2 })
      return
    }
    const trip = tripStore.getTrip(tripId)
    if (!trip?.start_date || !trip.end_date) return
    const ics = tripCalendar(
      { id: trip.id, name: trip.name, start_date: trip.start_date, end_date: trip.end_date },
      tasksOf(tripId),
      new Date(orchestrator.now()),
    )
    saveText(ics, `${safeFilename(trip.name)}.ics`, CALENDAR_MEDIA_TYPE)
  }

  return { saveTripCalendar }
}
