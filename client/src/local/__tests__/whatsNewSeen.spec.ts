// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { dropAnonymousSeen, loadSeenVersion, storeSeenVersion } from '../whatsNewSeen'

const KEY = 'jitpack_whatsnew_seen'

describe('the version last seen (G-25)', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => vi.restoreAllMocks())

  it('keeps one version per account, and one for nobody signed in', () => {
    storeSeenVersion('alice', '0.4.0')
    storeSeenVersion(null, '0.3.0')
    expect(loadSeenVersion('alice')).toBe('0.4.0')
    expect(loadSeenVersion(null)).toBe('0.3.0')
    expect(loadSeenVersion('bob')).toBeNull()
  })

  it('forgets the signed-out entry alone', () => {
    storeSeenVersion('alice', '0.4.0')
    storeSeenVersion(null, '0.3.0')
    dropAnonymousSeen()
    expect(loadSeenVersion(null)).toBeNull()
    expect(loadSeenVersion('alice')).toBe('0.4.0')
  })

  it.each(['{', '[]', 'null', '"0.4.0"', '{"alice":4}'])('reads %s as nothing stored', (raw) => {
    localStorage.setItem(KEY, raw)
    expect(loadSeenVersion('alice')).toBeNull()
  })

  it('does not throw where the device refuses storage', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied')
    })
    storeSeenVersion('alice', '0.4.0')
    expect(loadSeenVersion('alice')).toBeNull()
  })
})
