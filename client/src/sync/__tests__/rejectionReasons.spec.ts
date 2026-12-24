// @vitest-environment jsdom
/**
 * The refusal vocabulary the server speaks (Sync-API §5).
 *
 * `rejected` alone is one word for five situations, and a client with nothing
 * more parks the mutation with nothing to say. The reasons are a closed set on
 * the wire and are mapped here — once — to the catalogue keys that turn them
 * into a sentence in the user's language.
 */
import { describe, it, expect } from 'vitest'

import { PARK_REASON } from '../parkReasons'
import {
  isRepeatable,
  REJECTION_REASON,
  rejectionReasonKey,
  rejectionToastMessage,
} from '../rejectionReasons'
import { setLocale } from '@/i18n'
import { en } from '@/i18n/messages/en'
import { de } from '@/i18n/messages/de'

describe('rejectionReasonKey', () => {
  it('names a catalogue key for every reason the server can send', () => {
    for (const reason of Object.values(REJECTION_REASON)) {
      const key = rejectionReasonKey(reason)
      expect(key, `no key for ${reason}`).not.toBeNull()
      // The kernel's own catalogue: sync code reads no module's words.
      expect((en as Record<string, string>)[key!], `no en copy for ${reason}`).toBeTruthy()
      expect((de as Record<string, string>)[key!], `no de copy for ${reason}`).toBeTruthy()
    }
  })

  it('names a catalogue key for every reason the device parks a change for itself (C2)', () => {
    for (const reason of Object.values(PARK_REASON)) {
      const key = rejectionReasonKey(reason)
      expect(key, `no key for ${reason}`).not.toBeNull()
      expect((en as Record<string, string>)[key!], `no en copy for ${reason}`).toBeTruthy()
      expect((de as Record<string, string>)[key!], `no de copy for ${reason}`).toBeTruthy()
    }
  })

  it('answers null for anything else, so a raw server string never becomes UI copy', () => {
    expect(rejectionReasonKey('unknown column: trip_items.nope')).toBeNull()
    expect(rejectionReasonKey('')).toBeNull()
  })
})

describe('isRepeatable', () => {
  it('leaves a wrong clock refused, and lets a missing row be put right', () => {
    expect(isRepeatable(REJECTION_REASON.clockAhead)).toBe(false)
    expect(isRepeatable(REJECTION_REASON.malformedHlc)).toBe(false)
    expect(isRepeatable(REJECTION_REASON.constraintViolated)).toBe(true)
  })
})

describe('rejectionToastMessage (ADR-031)', () => {
  it('says how many changes were undone and why', () => {
    setLocale('en')
    const message = rejectionToastMessage(1, REJECTION_REASON.stillReferenced)

    expect(message).toContain('1')
    expect(message).toContain(en['sync.detail.rejected.stillReferenced'])
  })

  it('says it in the language the app is in', () => {
    setLocale('de')
    const message = rejectionToastMessage(2, REJECTION_REASON.notAuthorized)
    setLocale('en')

    expect(message).toContain(de['sync.detail.rejected.notAuthorized'])
  })

  it('says what was saved without the refused change it named', () => {
    setLocale('en')
    const message = rejectionToastMessage(1, REJECTION_REASON.constraintViolated, 1)

    expect(message).toContain('The server refused 1 change')
    expect(message).toContain('1 entry is saved, without its link')
    expect(rejectionToastMessage(1, REJECTION_REASON.constraintViolated)).not.toContain('saved')
  })

  it('speaks only of what was saved when nothing was refused in the same go', () => {
    setLocale('en')
    const message = rejectionToastMessage(0, null, 2)

    expect(message).toMatch(/^2 entries are saved, without their link/)
    expect(message).not.toContain('undone')
  })

  /**
   * A validation error names a column. It is a diagnostic, and pasting it
   * into a toast would be the app talking to itself — the count still has
   * to be said, because the change is undone either way.
   */
  it('still reports the undo when the reason is not one it has words for', () => {
    setLocale('en')
    const message = rejectionToastMessage(1, 'unknown column: trip_items.nope')

    expect(message).not.toContain('trip_items')
    expect(message).toContain('1')
  })
})
