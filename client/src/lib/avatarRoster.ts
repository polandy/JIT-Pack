/**
 * D9: each person of a trip gets a seat in its listing order, the avatar's palette index — a traveller and the
 * account linked to it share one, so the same person is one colour on the trip's every screen.
 */
export function rosterOrder(
  travelers: readonly { id: string; linked_user_id: string | null }[],
): ReadonlyMap<string, number> {
  const order = new Map<string, number>()
  travelers.forEach((traveler, seat) => {
    order.set(traveler.id, seat)
    if (traveler.linked_user_id) order.set(traveler.linked_user_id, seat)
  })
  return order
}
