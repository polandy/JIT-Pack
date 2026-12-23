/**
 * G-2 — whether a change that was not sent can be sent again, and if not, why.
 */
import { describe, expect, it } from 'vitest'

import type { ParkedMutation } from '../outboxStore'
import { resendOutlook } from '../parkedOutlook'
import { PARK_REASON } from '../parkReasons'
import { REJECTION_REASON } from '../rejectionReasons'
import { TABLE } from '@/api/tables'

const NOW = 1_000_000_000_000
const DAY = 86_400_000

const clockAt = (millis: number) => `${String(millis).padStart(13, '0')}-0000-abcd1234`

function parked(reason: string, hlc = clockAt(NOW)): ParkedMutation {
  return {
    partition: 'trip:t1',
    mutation: { mutation_id: 'm1', op: 'upsert', table: TABLE.tripItems, id: 'i1', hlc },
    reason,
    at: NOW,
  }
}

describe('resendOutlook (G-2)', () => {
  it('offers nothing to an account that may not send it', () => {
    for (const reason of [PARK_REASON.otherAccount, REJECTION_REASON.malformedHlc, 'free text']) {
      expect(resendOutlook(parked(reason), false, NOW)).toEqual({ kind: 'otherAccount' })
    }
  })

  it('never offers a change whose clock the server cannot read', () => {
    expect(resendOutlook(parked(REJECTION_REASON.malformedHlc), true, NOW)).toEqual({
      kind: 'never',
    })
  })

  it('holds a change dated ahead until a day before its date', () => {
    const ahead = (millis: number) =>
      resendOutlook(parked(REJECTION_REASON.clockAhead, clockAt(millis)), true, NOW)

    expect(ahead(NOW + DAY + 1)).toEqual({ kind: 'notBefore', at: NOW + 1 })
    expect(ahead(NOW + DAY)).toEqual({ kind: 'ok' })
  })

  it('never offers a clock_ahead change whose clock is unreadable', () => {
    expect(resendOutlook(parked(REJECTION_REASON.clockAhead, 'broken'), true, NOW)).toEqual({
      kind: 'never',
    })
  })

  it('offers every other refusal', () => {
    for (const reason of [
      REJECTION_REASON.stillReferenced,
      REJECTION_REASON.rowDeleted,
      'free text',
    ]) {
      expect(resendOutlook(parked(reason), true, NOW)).toEqual({ kind: 'ok' })
    }
  })
})
