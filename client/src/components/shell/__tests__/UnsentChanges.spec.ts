// @vitest-environment jsdom
/**
 * G-2 — the cards of the changes that were not sent.
 */
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import UnsentChanges from '../UnsentChanges.vue'
import type { UnsentEntry } from '@/composables/useUnsentChanges'

const at = (day: number, hour: number, minute: number) =>
  new Date(2026, 11, day, hour, minute).getTime()
const NOW = at(23, 12, 0)

function entry(overrides: Partial<UnsentEntry> = {}): UnsentEntry {
  return {
    key: 'k1',
    mutationId: 'm1',
    subject: '“Tent”',
    what: '“Tent” removed',
    where: 'Summer',
    tripKnown: true,
    madeAt: at(23, 9, 5),
    reason: 'You are not allowed to make that change.',
    rawReason: 'not_authorized',
    ...overrides,
  }
}

const texts = (entries: UnsentEntry[], testid: string) =>
  mount(UnsentChanges, { props: { entries, now: NOW } })
    .findAll(`[data-testid="${testid}"]`)
    .map((node) => node.text())

describe('UnsentChanges (G-2)', () => {
  it('lists what, where, when and why for each entry', () => {
    const entries = [
      entry(),
      entry({
        key: 'k2',
        what: '“Map” added',
        where: 'Not part of one trip',
        madeAt: at(23, 10, 30),
        reason: 'Made while another account was logged in.',
      }),
    ]

    expect(texts(entries, 'unsent-entry')).toHaveLength(2)
    expect(texts(entries, 'unsent-what')).toEqual(['“Tent” removed', '“Map” added'])
    expect(texts(entries, 'unsent-where')).toEqual(['Summer', 'Not part of one trip'])
    expect(texts(entries, 'unsent-when')).toEqual([
      expect.stringMatching(/9:05/),
      expect.stringMatching(/10:30/),
    ])
    expect(texts(entries, 'unsent-reason')).toEqual([
      'You are not allowed to make that change.',
      'Made while another account was logged in.',
    ])
  })

  it('reads the day against the injected now', () => {
    const [today, yesterday, earlier] = texts(
      [
        entry(),
        entry({ key: 'k2', madeAt: at(22, 21, 40) }),
        entry({ key: 'k3', madeAt: at(20, 18, 5) }),
      ],
      'unsent-when',
    )

    expect(today).toMatch(/^\d{1,2}:05(\s[AP]M)?$/)
    expect(yesterday).toMatch(/^yesterday, .*:40/)
    expect(earlier).toMatch(/^Sun.*20.*:05/)
  })
})
