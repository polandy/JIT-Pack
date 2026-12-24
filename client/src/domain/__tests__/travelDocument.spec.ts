/**
 * FR-2.5c — the expiry date of a traveller's document, held against the day a
 * trip comes home.
 */
import { describe, expect, it } from 'vitest'

import { documentStandings } from '../travelDocument'

const standing = (validUntil: string | undefined, returnDate = '2027-07-24') =>
  documentStandings(returnDate, [validUntil])[0]

describe('documentStandings (FR-2.5c)', () => {
  it('calls a document expired that ends before the return day', () => {
    expect(standing('2027-07-23')).toBe('expired')
    expect(standing('2020-01-01')).toBe('expired')
  })

  it('calls a document expiring that is valid on the return day but under six months longer', () => {
    expect(standing('2027-07-24')).toBe('expiring')
    expect(standing('2028-01-23')).toBe('expiring')
  })

  it('says nothing about six months or more', () => {
    expect(standing('2028-01-24')).toBeNull()
    expect(standing('2031-03-14')).toBeNull()
  })

  it('ends the six months on the last day of a shorter month', () => {
    expect(standing('2028-02-28', '2027-08-31')).toBe('expiring')
    expect(standing('2028-02-29', '2027-08-31')).toBeNull()
  })

  it('counts a leap day in and out of a common year', () => {
    expect(standing('2027-02-27', '2026-08-31')).toBe('expiring')
    expect(standing('2027-02-28', '2026-08-31')).toBeNull()
    expect(standing('2028-08-28', '2028-02-29')).toBe('expiring')
    expect(standing('2028-08-29', '2028-02-29')).toBeNull()
  })

  it('says nothing without a date, or with one that is not a day', () => {
    expect(standing(undefined)).toBeNull()
    expect(standing('')).toBeNull()
    expect(standing('2027-02-30')).toBeNull()
    expect(standing('2027-07-01', '')).toBeNull()
  })

  it('answers for each traveller in the order given', () => {
    expect(documentStandings('2027-07-24', ['2027-07-18', undefined, '2027-11-30'])).toEqual([
      'expired',
      null,
      'expiring',
    ])
  })
})
