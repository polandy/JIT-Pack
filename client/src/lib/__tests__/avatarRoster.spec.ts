/**
 * D9: a trip's people take the palette in the order the trip lists them, so a family of three never shares a colour.
 */
import { describe, expect, it } from 'vitest'

import { rosterOrder } from '../avatarRoster'

const traveler = (id: string, linked: string | null = null) => ({ id, linked_user_id: linked })

describe('rosterOrder — a seat per traveller, in the trip’s order', () => {
  it('numbers the travellers in the order the trip lists them', () => {
    const order = rosterOrder([traveler('t-b'), traveler('t-a'), traveler('t-c')])
    expect([order.get('t-b'), order.get('t-a'), order.get('t-c')]).toEqual([0, 1, 2])
  })

  it('gives a linked account the seat of its traveller, so a note’s author matches the row', () => {
    const order = rosterOrder([traveler('t-1', 'u-anna'), traveler('t-2', 'u-leo')])
    expect(order.get('u-leo')).toBe(order.get('t-2'))
    expect(order.get('u-anna')).toBe(0)
  })

  it('knows nobody outside the trip', () => {
    expect(rosterOrder([traveler('t-1')]).has('u-stranger')).toBe(false)
  })
})
