// @vitest-environment jsdom
/**
 * G-2 / FR-19.6 — the sync detail behind the status glyph.
 *
 * The glyph is one symbol standing for four different situations. What the
 * sheet must get right is
 * therefore *which* story it tells: the network states explain the queue and
 * lead to the conflict log, Local Mode explains that there is no server and
 * leads to a backup — conflicts cannot occur there, so offering the log would
 * be a lie about how the mode works.
 */
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'

import SyncDetailSheet from '../SyncDetailSheet.vue'
import type { StorageStatus } from '@/local/storageStatus'
import type { UnsentEntry } from '@/composables/useUnsentChanges'

const DAY = 86_400_000
const NOW = 1_760_000_000_000

function storage(over: Partial<StorageStatus> = {}): StorageStatus {
  return {
    available: true,
    usedBytes: 12 * 1024 * 1024,
    quotaBytes: 980 * 1024 * 1024,
    persistent: true,
    ...over,
  }
}

function mountSheet(props: Partial<InstanceType<typeof SyncDetailSheet>['$props']> = {}) {
  return mount(SyncDetailSheet, {
    props: {
      state: 'synced',
      pendingCount: 0,
      mode: 'server',
      canOpenConflicts: false,
      storage: null,
      lastExportAt: null,
      hasBackupContent: false,
      updateReady: false,
      now: NOW,
      ...props,
    },
  })
}

const text = (wrapper: ReturnType<typeof mountSheet>, testid: string) =>
  wrapper.get(`[data-testid="${testid}"]`).text()

const has = (wrapper: ReturnType<typeof mountSheet>, testid: string) =>
  wrapper.find(`[data-testid="${testid}"]`).exists()

/**
 * FR-19.6 — the line that says *why*. Without it the sheet explained the four
 * states and none of the reasons, which is what left an iPad on the family
 * instance saying *offline* against a healthy server with nothing to report.
 */
describe('SyncDetailSheet — the last failed request (FR-19.6)', () => {
  const AT = NOW - 90_000

  it('names the status, the method and the path of the last failure', () => {
    const wrapper = mountSheet({
      state: 'offline',
      lastFailure: { method: 'POST', path: '/api/v1/master/sync', status: 401, at: AT },
    })

    const line = text(wrapper, 'sync-detail-last-failure')
    expect(line).toContain('401')
    expect(line).toContain('POST')
    expect(line).toContain('/api/v1/master/sync')
  })

  it('says that nothing answered when the request never arrived', () => {
    const wrapper = mountSheet({
      state: 'offline',
      lastFailure: { method: 'GET', path: '/api/v1/me', status: null, at: AT },
    })

    const line = text(wrapper, 'sync-detail-last-failure')
    expect(line).toContain('no answer')
    expect(line).toContain('/api/v1/me')
  })

  it('still names it under a green glyph — a background drain that failed is the unwatched case', () => {
    const wrapper = mountSheet({
      state: 'synced',
      lastFailure: { method: 'POST', path: '/api/v1/trips/t1/sync', status: 403, at: AT },
    })

    expect(has(wrapper, 'sync-detail-last-failure')).toBe(true)
  })

  it('says nothing while no request has failed', () => {
    expect(has(mountSheet({ state: 'offline' }), 'sync-detail-last-failure')).toBe(false)
  })

  it('never names one in Local Mode, which sends no requests', () => {
    const wrapper = mountSheet({
      mode: 'local',
      state: 'local',
      storage: storage(),
      lastFailure: { method: 'GET', path: '/api/v1/me', status: 500, at: AT },
    })

    expect(has(wrapper, 'sync-detail-last-failure')).toBe(false)
    // The positive signal: the Local Mode half did render, so the absence
    // above is the rule and not an unmounted sheet.
    expect(has(wrapper, 'sync-detail-storage')).toBe(true)
  })
})

describe('SyncDetailSheet — network states (G-2)', () => {
  it('names the state and explains what it means for the user', () => {
    const wrapper = mountSheet({ state: 'synced' })

    expect(text(wrapper, 'sync-detail-title')).toBe('Synced')
    expect(text(wrapper, 'sync-detail-explain')).toContain('reached the server')
  })

  it('counts the queued changes while offline — the queue is the whole worry', () => {
    const wrapper = mountSheet({ state: 'offline', pendingCount: 3 })

    expect(text(wrapper, 'sync-detail-pending')).toBe('3 changes waiting to be sent')
  })

  it('says nothing about a queue when there is none', () => {
    expect(has(mountSheet({ state: 'synced', pendingCount: 0 }), 'sync-detail-pending')).toBe(false)
  })

  it('offers the conflict log inside a trip (NFR-4.2a)', async () => {
    const wrapper = mountSheet({ state: 'synced', canOpenConflicts: true })

    await wrapper.get('[data-testid="sync-detail-conflicts"]').trigger('click')

    expect(wrapper.emitted('conflicts')).toHaveLength(1)
  })

  it('offers the master log with no trip open, and only then hides the trip one', async () => {
    const wrapper = mountSheet({ state: 'synced', canOpenConflicts: false })

    // The trip-scoped log genuinely has no subject here. The master
    // partition's has one either way — inventory, groups and a trip's own
    // fields merge there — and this sheet is its way in.
    expect(has(wrapper, 'sync-detail-conflicts')).toBe(false)
    await wrapper.get('[data-testid="sync-detail-master-conflicts"]').trigger('click')

    expect(wrapper.emitted('masterConflicts')).toHaveLength(1)
  })

  it('states how many of this device’s fields the server merged away (NFR-4.2a)', () => {
    const wrapper = mountSheet({ state: 'synced', conflictCount: 3 })

    expect(text(wrapper, 'sync-detail-conflicted')).toContain('3')
  })

  it('says nothing about merges when nothing of this device’s was merged', () => {
    const wrapper = mountSheet({ state: 'synced', conflictCount: 0 })

    expect(has(wrapper, 'sync-detail-conflicted')).toBe(false)
    // The positive signal that the server half rendered at all.
    expect(has(wrapper, 'sync-detail-master-conflicts')).toBe(true)
  })

  it('offers both logs while a trip is open, because they are two logs', () => {
    const wrapper = mountSheet({ state: 'synced', canOpenConflicts: true })

    expect(has(wrapper, 'sync-detail-conflicts')).toBe(true)
    expect(has(wrapper, 'sync-detail-master-conflicts')).toBe(true)
  })

  it('offers neither in Local Mode, where one writer produces no conflicts', () => {
    const wrapper = mountSheet({ state: 'local', mode: 'local', canOpenConflicts: false })

    expect(has(wrapper, 'sync-detail-conflicts')).toBe(false)
    expect(has(wrapper, 'sync-detail-master-conflicts')).toBe(false)
  })

  it('shows no storage section in Server Mode — the server holds the copy', () => {
    expect(has(mountSheet({ storage: storage() }), 'sync-detail-storage')).toBe(false)
  })
})

describe('SyncDetailSheet — Local Mode (FR-19.6, NFR-4.11)', () => {
  const local = { state: 'local' as const, mode: 'local' as const }

  it('explains that no server is involved', () => {
    const wrapper = mountSheet({ ...local, storage: storage() })

    expect(text(wrapper, 'sync-detail-title')).toBe('On this device')
    expect(text(wrapper, 'sync-detail-explain')).toContain('no server')
  })

  it('never offers either conflict log, nor counts merges — one writer cannot conflict', () => {
    const wrapper = mountSheet({
      ...local,
      canOpenConflicts: true,
      conflictCount: 4,
      storage: storage(),
    })

    expect(has(wrapper, 'sync-detail-conflicts')).toBe(false)
    expect(has(wrapper, 'sync-detail-master-conflicts')).toBe(false)
    // A count passed in Local Mode is a caller's mistake, not a state to
    // render: there is no server to have merged anything away.
    expect(has(wrapper, 'sync-detail-conflicted')).toBe(false)
    // The positive signal that the sheet rendered its Local Mode half at
    // all, so the two absences above are a choice rather than a blank.
    expect(has(wrapper, 'sync-detail-storage')).toBe(true)
  })

  it('reports how much of the device quota the data uses', () => {
    const wrapper = mountSheet({ ...local, storage: storage() })

    expect(text(wrapper, 'sync-detail-storage-usage')).toBe('12.0 MB of 980.0 MB used')
  })

  it('warns while the browser may evict the only copy (NFR-4.11)', () => {
    const wrapper = mountSheet({ ...local, storage: storage({ persistent: false }) })

    expect(text(wrapper, 'sync-detail-eviction')).toContain('may clear')
  })

  it('stays quiet once the browser promised to keep it', () => {
    const wrapper = mountSheet({ ...local, storage: storage({ persistent: true }) })

    expect(has(wrapper, 'sync-detail-eviction')).toBe(false)
    expect(text(wrapper, 'sync-detail-persistent')).toContain('not clear it')
  })

  it('admits an unreported quota instead of showing zeroes', () => {
    const wrapper = mountSheet({ ...local, storage: storage({ available: false }) })

    expect(has(wrapper, 'sync-detail-storage-usage')).toBe(false)
    expect(has(wrapper, 'sync-detail-eviction')).toBe(false)
    expect(text(wrapper, 'sync-detail-storage-unknown')).toContain('does not report')
  })

  it('says a backup never happened rather than leaving the line empty', () => {
    const wrapper = mountSheet({ ...local, storage: storage(), lastExportAt: null })

    expect(text(wrapper, 'sync-detail-backup-age')).toBe('Never backed up')
  })

  it('ages the last backup against the injected clock, not the wall clock', () => {
    const wrapper = mountSheet({ ...local, storage: storage(), lastExportAt: NOW - 34 * DAY })

    expect(text(wrapper, 'sync-detail-backup-age')).toBe('Last backup 34 days ago')
  })

  it('reads a backup from today as today', () => {
    const wrapper = mountSheet({ ...local, storage: storage(), lastExportAt: NOW - 60_000 })

    expect(text(wrapper, 'sync-detail-backup-age')).toBe('Last backup today')
  })

  it('offers the one-tap backup (NFR-4.11)', async () => {
    const wrapper = mountSheet({ ...local, storage: storage(), hasBackupContent: true })

    await wrapper.get('[data-testid="sync-detail-backup"]').trigger('click')

    expect(wrapper.emitted('backup')).toHaveLength(1)
  })

  it('does not offer to back up an empty device', () => {
    const wrapper = mountSheet({ ...local, storage: storage(), hasBackupContent: false })

    expect(has(wrapper, 'sync-detail-backup')).toBe(false)
    expect(text(wrapper, 'sync-detail-backup-empty')).toContain('Nothing to back up')
  })
})

describe('SyncDetailSheet — a new version waiting (NFR-4.13, ADR-019/044)', () => {
  it('announces the waiting version and when it takes over — never a forced reload', () => {
    const wrapper = mountSheet({ updateReady: true })

    expect(text(wrapper, 'sync-detail-update')).toContain('new version')
    expect(text(wrapper, 'sync-detail-update')).toContain('next time you open')
  })

  it('shows it in Local Mode too — the bundle updates in every mode', () => {
    const wrapper = mountSheet({ mode: 'local', updateReady: true })

    expect(has(wrapper, 'sync-detail-update')).toBe(true)
  })

  it('says nothing while no update is waiting', () => {
    const wrapper = mountSheet({ updateReady: false })

    // The positive signal the absence leans on: the same sheet rendered.
    expect(text(wrapper, 'sync-detail-title')).toBe('Synced')
    expect(has(wrapper, 'sync-detail-update')).toBe(false)
    // FR-19.7: and the action goes with the sentence, never on its own.
    expect(has(wrapper, 'sync-detail-update-apply')).toBe(false)
  })

  it('FR-19.7: offers the action beside the sentence and emits on the press', async () => {
    const wrapper = mountSheet({ updateReady: true })

    expect(text(wrapper, 'sync-detail-update-apply')).toBe('Update now')
    await wrapper.get('[data-testid="sync-detail-update-apply"]').trigger('click')

    expect(wrapper.emitted('applyUpdate')).toHaveLength(1)
  })

  it('FR-19.7: a press in flight refuses a second one and says so', async () => {
    const wrapper = mountSheet({ updateReady: true, updateApplying: true })
    const button = wrapper.get('[data-testid="sync-detail-update-apply"]')

    expect(text(wrapper, 'sync-detail-update-apply')).toBe('Updating…')
    expect(button.attributes('disabled')).toBeDefined()
    await button.trigger('click')

    expect(wrapper.emitted('applyUpdate')).toBeUndefined()
  })
})

describe('SyncDetailSheet — chrome', () => {
  it('closes on the close button', async () => {
    const wrapper = mountSheet()

    await wrapper.get('[data-testid="sync-detail-close"]').trigger('click')

    expect(wrapper.emitted('close')).toHaveLength(1)
  })
})

/**
 * The durable queue (B2, NFR-4.1). Two facts the sheet is the only place for:
 * whether closing the app would lose the queue, and what became of a change
 * the server refused outright.
 */
describe('SyncDetailSheet — the durable queue', () => {
  it('says the queue is kept on the device, so a reload is safe', () => {
    const wrapper = mountSheet({ state: 'offline', pendingCount: 2, queueDurable: true })

    expect(text(wrapper, 'sync-detail-pending')).toBe('2 changes waiting to be sent')
    expect(text(wrapper, 'sync-detail-pending-durable')).toContain('saved on this device')
    expect(has(wrapper, 'sync-detail-pending-fragile')).toBe(false)
  })

  it('warns instead when the browser refused to keep the queue', () => {
    const wrapper = mountSheet({ state: 'offline', pendingCount: 2, queueDurable: false })

    expect(text(wrapper, 'sync-detail-pending-fragile')).toContain('could not save')
    expect(has(wrapper, 'sync-detail-pending-durable')).toBe(false)
  })

  it('makes no promise about a queue that does not exist', () => {
    const wrapper = mountSheet({ state: 'synced', pendingCount: 0, queueDurable: true })

    expect(has(wrapper, 'sync-detail-pending-durable')).toBe(false)
    expect(has(wrapper, 'sync-detail-pending-fragile')).toBe(false)
  })

  // NFR-4.11: the browser may refuse to keep the storage the queue is saved in.
  const evictable = 'sync-detail-pending-evictable'

  it('Server mode with a refused request and pending changes shows the fragile line', () => {
    const wrapper = mountSheet({ state: 'offline', pendingCount: 2, storageDurable: false })

    expect(text(wrapper, evictable)).toContain('only as long as the browser allows')
    expect(has(wrapper, 'sync-detail-pending-durable')).toBe(true)
  })

  it('shows no fragile line when nothing is pending', () => {
    const wrapper = mountSheet({ state: 'synced', pendingCount: 0, storageDurable: false })

    expect(has(wrapper, evictable)).toBe(false)
  })

  it('shows no fragile line when the request was granted, or not yet answered', () => {
    for (const storageDurable of [true, null]) {
      const wrapper = mountSheet({ state: 'offline', pendingCount: 2, storageDurable })

      expect(has(wrapper, 'sync-detail-pending')).toBe(true)
      expect(has(wrapper, evictable)).toBe(false)
    }
  })

  it('says only that nothing was saved when the queue could not be written at all', () => {
    const wrapper = mountSheet({
      state: 'offline',
      pendingCount: 2,
      queueDurable: false,
      storageDurable: false,
    })

    expect(has(wrapper, 'sync-detail-pending-fragile')).toBe(true)
    expect(has(wrapper, evictable)).toBe(false)
  })

  const unsent = (key: string): UnsentEntry => ({
    key,
    mutationId: key,
    subject: 'Item',
    what: 'Item changed',
    where: 'Summer',
    tripKnown: true,
    madeAt: NOW,
    reason: 'You are not allowed to make that change.',
    rawReason: 'not_authorized',
    outlook: { kind: 'ok' },
    sending: false,
    refusedAgainAt: null,
  })

  it('opens with the unsent changes and says so in its head', () => {
    const wrapper = mountSheet({
      state: 'synced',
      pendingCount: 1,
      unsent: [unsent('a'), unsent('b')],
    })

    expect(text(wrapper, 'sync-detail-title')).toBe('Not everything was sent')
    expect(text(wrapper, 'sync-detail-explain')).toBe('These changes are only on this device.')
    expect(text(wrapper, 'sync-detail-parked')).toContain('2')
    const html = wrapper.html()
    expect(html.indexOf('unsent-list')).toBeGreaterThan(-1)
    expect(html.indexOf('unsent-list')).toBeLessThan(html.indexOf('sync-detail-pending'))
  })

  it('adds no pending line for a change that is being sent again', () => {
    const sending = { ...unsent('a'), sending: true }

    expect(has(mountSheet({ pendingCount: 1, unsent: [sending] }), 'sync-detail-pending')).toBe(
      false,
    )
    expect(
      text(mountSheet({ pendingCount: 3, unsent: [sending] }), 'sync-detail-pending'),
    ).toContain('2')
  })

  it('does not let the pending line come and go with a send that runs', async () => {
    const wrapper = mountSheet({ pendingCount: 0, lastSyncedAt: 1 })

    await wrapper.setProps({ pendingCount: 1, state: 'syncing' })
    expect(has(wrapper, 'sync-detail-pending')).toBe(false)

    await wrapper.setProps({ pendingCount: 1, state: 'offline' })
    expect(text(wrapper, 'sync-detail-pending')).toContain('1')

    await wrapper.setProps({ pendingCount: 0, state: 'syncing' })
    expect(text(wrapper, 'sync-detail-pending')).toContain('1')

    await wrapper.setProps({ state: 'synced' })
    expect(has(wrapper, 'sync-detail-pending')).toBe(false)
  })

  it('names what waits when it is opened during a send', () => {
    expect(
      text(mountSheet({ pendingCount: 2, state: 'syncing' }), 'sync-detail-pending'),
    ).toContain('2')
  })

  it('follows the queue while the first cycle runs: no send has left a number yet (G-2)', async () => {
    const wrapper = mountSheet({ pendingCount: 0, state: 'syncing' })

    await wrapper.setProps({ pendingCount: 3 })

    expect(text(wrapper, 'sync-detail-pending')).toContain('3')
  })

  it('passes a resend on', async () => {
    const wrapper = mountSheet({ unsent: [unsent('a')] })

    await wrapper.get('[data-testid="unsent-resend"]').trigger('click')

    expect(wrapper.emitted('resendUnsent')).toEqual([['a']])
  })

  it('passes a discard on', async () => {
    const wrapper = mountSheet({ unsent: [unsent('a')] })

    await wrapper.get('[data-testid="unsent-discard"]').trigger('click')

    expect(wrapper.emitted('discardUnsent')).toEqual([['a']])
  })

  const copyAll = '[data-testid="unsent-copy-all"]'

  it('offers copy all whenever something is listed', async () => {
    expect(mountSheet().find(copyAll).exists()).toBe(false)

    const wrapper = mountSheet({ unsent: [unsent('a')] })
    await wrapper.get(copyAll).trigger('click')

    expect(wrapper.emitted('copyUnsent')).toHaveLength(1)
  })

  it('passes send all on', async () => {
    const wrapper = mountSheet({ unsent: [unsent('a'), unsent('b')] })

    await wrapper.get('[data-testid="unsent-resend-all"]').trigger('click')

    expect(wrapper.emitted('resendAllUnsent')).toHaveLength(1)
  })

  it('says that nothing was left behind when nothing is parked', () => {
    const wrapper = mountSheet({ state: 'synced' })

    expect(text(wrapper, 'unsent-empty')).toBe('Nothing was left behind.')
    expect(has(wrapper, 'unsent-list')).toBe(false)
    expect(has(wrapper, 'sync-detail-parked')).toBe(false)
    expect(text(wrapper, 'sync-detail-title')).toBe('Synced')
  })

  it('says after a failed read that it is unknown whether everything was sent', () => {
    const wrapper = mountSheet({ state: 'synced', unsentReading: 'failed' })

    expect(text(wrapper, 'unsent-unknown')).toBe('This device could not read its unsent changes.')
    expect(has(wrapper, 'unsent-empty')).toBe(false)
    expect(has(wrapper, 'unsent-list')).toBe(false)
    expect(text(wrapper, 'sync-detail-title')).toBe('Maybe not everything was sent')
    expect(text(wrapper, 'sync-detail-explain')).toBe(
      'It is unknown whether every change made on this device was sent.',
    )
    expect(wrapper.get('[data-testid="sync-detail-glyph"]').classes()).toContain('unsent')
  })

  it.each([
    ['offline', 'Offline'],
    ['syncing', 'Syncing…'],
  ] as const)('keeps the %s head after a failed read', (state, title) => {
    const wrapper = mountSheet({ state, unsentReading: 'failed' })

    expect(text(wrapper, 'sync-detail-title')).toBe(title)
  })

  it('claims nothing while it is still reading', () => {
    const wrapper = mountSheet({ state: 'synced', unsentReading: 'reading' })

    expect(text(wrapper, 'unsent-reading')).toBe('Looking for unsent changes…')
    expect(has(wrapper, 'unsent-empty')).toBe(false)
    expect(text(wrapper, 'sync-detail-title')).toBe('Checking…')
  })

  it('heads with what the app counted before the list is there', () => {
    const wrapper = mountSheet({ state: 'synced', unsentReading: 'reading', parkedCount: 2 })

    expect(text(wrapper, 'sync-detail-title')).toBe('Not everything was sent')
    expect(text(wrapper, 'sync-detail-parked')).toContain('2')
    expect(has(wrapper, 'unsent-reading')).toBe(true)
  })

  it.each([
    ['no entry', []],
    ['an older entry', [unsent('a')]],
  ])('says that the list is incomplete with %s to show', (_case, entries) => {
    const wrapper = mountSheet({
      state: 'synced',
      unsent: entries,
      parkedCount: entries.length + 1,
      unsentReading: 'incomplete',
    })

    expect(text(wrapper, 'unsent-incomplete')).toBe(
      'Some unsent changes are missing from this list.',
    )
    expect(text(wrapper, 'sync-detail-title')).toBe('Not everything was sent')
    expect(text(wrapper, 'sync-detail-parked')).toContain(String(entries.length + 1))
    expect(has(wrapper, 'unsent-empty')).toBe(false)
  })

  it('shows no unsent block in Local Mode', () => {
    const wrapper = mountSheet({ mode: 'local', state: 'local', unsent: [unsent('a')] })

    expect(has(wrapper, 'unsent-list')).toBe(false)
    expect(has(wrapper, 'unsent-empty')).toBe(false)
    // The positive companion: this really is the Local Mode half.
    expect(has(wrapper, 'sync-detail-storage')).toBe(true)
  })

  it('stays quiet when the server has refused nothing', () => {
    expect(has(mountSheet({ state: 'synced' }), 'sync-detail-parked')).toBe(false)
  })

  it('never tells the Local Mode half about a queue it cannot have', () => {
    const wrapper = mountSheet({ mode: 'local', state: 'local', pendingCount: 4 })

    expect(has(wrapper, 'sync-detail-pending')).toBe(false)
    expect(has(wrapper, 'sync-detail-pending-durable')).toBe(false)
    expect(has(wrapper, 'sync-detail-parked')).toBe(false)
    // The positive companion: this really is the Local Mode half.
    expect(has(wrapper, 'sync-detail-storage')).toBe(true)
  })
})

/**
 * Sync-API §7/§9 — whether other devices' changes are reaching this one. The
 * glyph's four states are about this device's own changes reaching the
 * server and say nothing about the socket; a dead one under a green glyph
 * is a device that looks synced and hears nobody. Both outcomes render a
 * line, so the gap can be asserted
 * against the connected line's absence rather than against nothing.
 */
describe('SyncDetailSheet — live updates (Sync-API §7/§9)', () => {
  it('says live updates are connected while the socket is open', () => {
    const wrapper = mountSheet({ mode: 'server', live: true })

    expect(text(wrapper, 'sync-detail-live')).toContain('Live updates are connected')
    expect(has(wrapper, 'sync-detail-live-gap')).toBe(false)
  })

  it('says they are not, and that a reconnect is under way, while it is closed', () => {
    const wrapper = mountSheet({ mode: 'server', live: false })

    expect(text(wrapper, 'sync-detail-live-gap')).toContain('not connected')
    expect(text(wrapper, 'sync-detail-live-gap')).toContain('Reconnecting')
    expect(has(wrapper, 'sync-detail-live')).toBe(false)
  })

  it('says nothing about a socket in Local Mode, which has none', () => {
    const wrapper = mountSheet({ mode: 'local', state: 'local', live: false })

    expect(has(wrapper, 'sync-detail-live')).toBe(false)
    expect(has(wrapper, 'sync-detail-live-gap')).toBe(false)
  })
})

/**
 * FR-19.6 — since when "synced" is true. The glyph says *synced* and not how
 * long ago, so without this line a device left in a drawer reads like one
 * that has just pulled.
 */
describe('SyncDetailSheet — the last completed sync (FR-19.6)', () => {
  it('says when the last cycle completed, as a time of day on the same day', () => {
    const wrapper = mountSheet({ lastSyncedAt: NOW - 60_000 })

    expect(text(wrapper, 'sync-detail-last-synced')).toContain(
      new Date(NOW - 60_000).toLocaleTimeString('en-CH', { timeStyle: 'short' }),
    )
  })

  it('carries the date once the last sync was on another day', () => {
    const at = NOW - 3 * DAY
    const wrapper = mountSheet({ lastSyncedAt: at })

    // The device's region: day before month (the specs run in Zurich).
    expect(text(wrapper, 'sync-detail-last-synced')).toContain(
      new Date(at).toLocaleDateString('en-CH', { dateStyle: 'medium' }),
    )
  })

  it('is absent until a cycle has completed this session', () => {
    expect(has(mountSheet({ lastSyncedAt: null }), 'sync-detail-last-synced')).toBe(false)
  })

  it('is absent in Local Mode, which never syncs', () => {
    const wrapper = mountSheet({ mode: 'local', state: 'local', lastSyncedAt: NOW - 1000 })
    expect(has(wrapper, 'sync-detail-last-synced')).toBe(false)
  })
})

/**
 * FR-4.9 — who else is packing. `null` and an empty list are different
 * answers: the first is a mode with nobody to name, the second is a session
 * in which nobody is on a shared trip right now.
 */
describe('SyncDetailSheet — who is packing right now (FR-4.9)', () => {
  const bob = { key: 'u-bob:t1', name: 'Bob', tripId: 't1', tripName: 'Vercors' }

  it('lists each person over their trip, and opens the trip on a tap', async () => {
    const wrapper = mountSheet({ online: [bob] })
    expect(text(wrapper, 'sync-detail-online-Bob')).toContain('Bob')
    expect(text(wrapper, 'sync-detail-online-Bob')).toContain('Vercors')
    expect(has(wrapper, 'sync-detail-online-nobody')).toBe(false)

    await wrapper.get('[data-testid="sync-detail-online-Bob"]').trigger('click')
    expect(wrapper.emitted('openTrip')).toEqual([['t1']])
  })

  it('says so when nobody else is, rather than leaving the section out', () => {
    const wrapper = mountSheet({ online: [] })
    expect(has(wrapper, 'sync-detail-online-nobody')).toBe(true)
  })

  it('has no section where there is nobody to name (Local and Single-User Mode)', () => {
    expect(has(mountSheet({ online: null }), 'sync-detail-online')).toBe(false)
    expect(has(mountSheet({ mode: 'local', online: [bob] }), 'sync-detail-online')).toBe(false)
  })
})
