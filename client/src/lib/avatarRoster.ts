/** D9: a seat per person in the trip's order, a traveller and its linked account sharing one colour. */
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
