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
    outlook: { kind: 'ok' },
    sending: false,
    refusedAgainAt: null,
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
  const cards = (entries: UnsentEntry[]) => mount(UnsentChanges, { props: { entries, now: NOW } })

  it('has send again on every entry and disables it where it cannot work', () => {
    const wrapper = cards([
      entry(),
      entry({ key: 'k2', outlook: { kind: 'otherAccount' } }),
      entry({ key: 'k3', outlook: { kind: 'never' } }),
      entry({ key: 'k4', outlook: { kind: 'notBefore', at: at(24, 8, 15) } }),
    ])

    const buttons = wrapper.findAll('[data-testid="unsent-resend"]')
    expect(buttons.map((b) => (b.element as HTMLIonButtonElement).disabled)).toEqual([
      false,
      true,
      true,
      true,
    ])
    const blocked = wrapper.findAll('[data-testid="unsent-blocked"]').map((n) => n.text())
    expect(blocked).toHaveLength(3)
    expect(blocked[0]).toBe('Only that account can send it.')
    expect(blocked[1]).toMatch(/timestamp is unusable/)
    expect(blocked[2]).toMatch(/before .*24.*8:15.*more than a day ahead/)
  })

  it('shows the dots and blocks a second press while sending', () => {
    const idle = cards([entry()]).get('[data-testid="unsent-resend"]')
    const busy = cards([entry({ sending: true })]).get('[data-testid="unsent-resend"]')

    expect(idle.attributes('aria-busy')).toBe('false')
    expect(idle.get('.dots').classes()).not.toContain('on')
    expect(busy.attributes('aria-busy')).toBe('true')
    expect((busy.element as HTMLIonButtonElement).disabled).toBe(true)
    expect(busy.get('.dots').classes()).toContain('on')
  })

  it('emits resend with the entry key', async () => {
    const wrapper = cards([entry(), entry({ key: 'k2' })])

    await wrapper.findAll('[data-testid="unsent-resend"]')[1]!.trigger('click')

    expect(wrapper.emitted('resend')).toEqual([['k2']])
  })

  it('says when a resend was refused again', () => {
    const wrapper = cards([entry(), entry({ key: 'k2', refusedAgainAt: at(23, 11, 45) })])

    const lines = wrapper.findAll('[data-testid="unsent-refused-again"]')
    expect(lines).toHaveLength(1)
    expect(lines[0]!.attributes('role')).toBe('alert')
    expect(lines[0]!.text()).toMatch(/^Refused again: 11:45/)
  })

  it('names the day of a refusal that was not today', () => {
    const wrapper = cards([entry({ refusedAgainAt: at(22, 23, 45) })])

    expect(wrapper.get('[data-testid="unsent-refused-again"]').text()).toMatch(
      /^Refused again: yesterday, .*:45/,
    )
  })

  const discards = (entries: UnsentEntry[]) =>
    cards(entries)
      .findAll('[data-testid="unsent-discard"]')
      .map((b) => (b.element as HTMLIonButtonElement).disabled)

  it('offers discard on every entry, also one that cannot be sent', () => {
    expect(
      discards([
        entry(),
        entry({ key: 'k2', outlook: { kind: 'otherAccount' } }),
        entry({ key: 'k3', outlook: { kind: 'never' } }),
        entry({ key: 'k4', outlook: { kind: 'notBefore', at: at(24, 8, 15) } }),
      ]),
    ).toEqual([false, false, false, false])
  })

  it('blocks discard while the entry is sending', () => {
    expect(discards([entry({ sending: true })])).toEqual([true])
  })

  it('emits discard with the entry key', async () => {
    const wrapper = cards([entry(), entry({ key: 'k2' })])

    await wrapper.findAll('[data-testid="unsent-discard"]')[1]!.trigger('click')

    expect(wrapper.emitted('discard')).toEqual([['k2']])
  })

  const resendAll = '[data-testid="unsent-resend-all"]'

  it('offers send all again only with two or more sendable entries', () => {
    const one = cards([entry(), entry({ key: 'k2', outlook: { kind: 'never' } })])
    const two = cards([entry(), entry({ key: 'k2' })])

    expect(one.find(resendAll).exists()).toBe(false)
    expect(two.find(resendAll).exists()).toBe(true)
  })

  it('keeps send all while they are sending, disabled', () => {
    const wrapper = cards([entry({ sending: true }), entry({ key: 'k2', sending: true })])

    expect((wrapper.get(resendAll).element as HTMLIonButtonElement).disabled).toBe(true)
  })

  it('emits resendAll', async () => {
    const wrapper = cards([entry(), entry({ key: 'k2' })])

    await wrapper.get(resendAll).trigger('click')

    expect(wrapper.emitted('resendAll')).toHaveLength(1)
  })

  it('ties a disabled button to its reason', () => {
    const wrapper = cards([entry(), entry({ key: 'k2', outlook: { kind: 'otherAccount' } })])

    const described = wrapper
      .findAll('[data-testid="unsent-resend"]')
      .map((button) => button.attributes('aria-description'))
    expect(described).toEqual(['', 'Only that account can send it.'])
  })
})
