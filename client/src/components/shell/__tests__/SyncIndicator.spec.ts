// @vitest-environment jsdom
/**
 * G-2 — the status glyph in the app bar.
 *
 * The outbox is durable (B2, NFR-4.1), so the queue outlives the
 * connection state that produced it: a reload leaves a queue behind, and a
 * master partition can drain while a trip's queue is still waiting for the
 * trip to be opened. The badge therefore counts the queue, not the state —
 * hidden the moment `state` stops being `offline`, it would say "everything
 * is sent" over a queue that is not.
 */
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'

import SyncIndicator from '../SyncIndicator.vue'

function mountIndicator(props: Partial<InstanceType<typeof SyncIndicator>['$props']> = {}) {
  return mount(SyncIndicator, {
    props: { state: 'synced', pendingCount: 0, label: 'Synced', ...props },
    global: { stubs: { IonIcon: true, IonBadge: { template: '<span><slot /></span>' } } },
  })
}

const badge = (w: ReturnType<typeof mountIndicator>) => w.find('[data-testid="sync-queue-count"]')

describe('SyncIndicator', () => {
  it('counts the queue while offline', () => {
    expect(badge(mountIndicator({ state: 'offline', pendingCount: 3 })).text()).toBe('3')
  })

  it('keeps counting a queue that has not gone out yet, whatever the glyph says', () => {
    expect(badge(mountIndicator({ state: 'synced', pendingCount: 2 })).text()).toBe('2')
  })

  it('shows nothing once the queue is empty', () => {
    expect(badge(mountIndicator({ state: 'offline', pendingCount: 0 })).exists()).toBe(false)
  })

  const unsentBadge = (w: ReturnType<typeof mountIndicator>) =>
    w.find('[data-testid="sync-unsent-count"]')

  it('warns with the number of unsent changes', () => {
    const wrapper = mountIndicator({ parkedCount: 2 })

    expect(unsentBadge(wrapper).text()).toBe('2')
    const button = wrapper.get('button')
    expect(button.attributes('aria-label')).toBe('Sync: 2 not sent')
    expect(button.attributes('title')).toBe('Sync: 2 not sent')
    expect(button.classes()).toContain('parked')
  })

  it('gives the corner to the unsent count while something is queued too', () => {
    const wrapper = mountIndicator({ pendingCount: 1, parkedCount: 2 })

    expect(unsentBadge(wrapper).exists()).toBe(true)
    expect(badge(wrapper).exists()).toBe(false)
  })

  it('shows the queue as before when nothing is parked', () => {
    const wrapper = mountIndicator({ pendingCount: 1, parkedCount: 0 })

    expect(badge(wrapper).exists()).toBe(true)
    expect(unsentBadge(wrapper).exists()).toBe(false)
  })

  it('leaves data-state alone', () => {
    const wrapper = mountIndicator({ parkedCount: 2 })

    expect(wrapper.get('button').attributes('data-state')).toBe('synced')
  })

  it('names itself with the label, not only a tooltip (UX-13)', () => {
    const button = mountIndicator({ label: 'Auf diesem Gerät' }).find('button')
    expect(button.attributes('aria-label')).toBe('Auf diesem Gerät')
  })
})
