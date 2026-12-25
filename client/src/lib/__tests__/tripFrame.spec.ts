/** The trip frame's rule: a head is whole or gone (ADR-116, design concept „The trip frame"). */
import { describe, expect, it } from 'vitest'

import { finishAt, headStateAt, tailFor } from '../tripFrame'

const HEAD = 200

describe('finishAt — a gesture that ends inside the head is finished in its direction', () => {
  it.each([
    { name: 'down, just started', top: 10, downwards: true, target: HEAD },
    { name: 'down, almost through', top: 190, downwards: true, target: HEAD },
    { name: 'up, just started', top: 190, downwards: false, target: 0 },
    { name: 'up, almost at the top', top: 10, downwards: false, target: 0 },
  ])('$name', ({ top, downwards, target }) => {
    expect(finishAt({ top, head: HEAD, downwards })).toBe(target)
  })

  it.each([
    { name: 'at the top', top: 0 },
    { name: 'overscrolled past the top', top: -30 },
    { name: 'with the head just gone', top: HEAD },
    { name: 'a fraction short of gone, as a rounded offset lands', top: HEAD - 0.4 },
    { name: 'far down the list', top: 900 },
  ])('leaves a scroll that ended $name alone, whichever way it went', ({ top }) => {
    expect(finishAt({ top, head: HEAD, downwards: true })).toBeNull()
    expect(finishAt({ top, head: HEAD, downwards: false })).toBeNull()
  })

  it('has nothing to finish for a head without a height', () => {
    expect(finishAt({ top: 5, head: 0, downwards: true })).toBeNull()
  })
})

describe('headStateAt', () => {
  it.each([
    { top: 0, state: 'whole' },
    { top: -12, state: 'whole' },
    { top: 80, state: 'between' },
    { top: HEAD, state: 'gone' },
    { top: 700, state: 'gone' },
  ])('says $state at $top px', ({ top, state }) => {
    expect(headStateAt(top, HEAD)).toBe(state)
  })
})

describe('tailFor — a page that scrolls, but by less than its head', () => {
  it('is given the missing length, so the head can leave and the last row stays reachable', () => {
    expect(tailFor({ range: 60, tail: 0, head: HEAD })).toBe(140)
  })

  it('counts the length it already gave as not the page’s own', () => {
    expect(tailFor({ range: 200, tail: 140, head: HEAD })).toBe(140)
  })

  it('gives nothing to a page too short to scroll, which keeps its head', () => {
    expect(tailFor({ range: 0, tail: 0, head: HEAD })).toBe(0)
  })

  it('gives nothing to a page long enough by itself', () => {
    expect(tailFor({ range: 900, tail: 0, head: HEAD })).toBe(0)
  })
})
