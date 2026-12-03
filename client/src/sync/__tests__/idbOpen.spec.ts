// C7: one open for every store — it settles on success, and the connection yields to a newer version.
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { describe, it, expect, beforeEach } from 'vitest'

import { openDatabase } from '../idbOpen'

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
})

describe('openDatabase (FR-19.12, C7)', () => {
  it('creates what the version needs on first open', async () => {
    const db = await openDatabase({
      name: 'one',
      version: 1,
      upgrade: (d) => d.createObjectStore('rows'),
    })
    expect([...db.objectStoreNames]).toEqual(['rows'])
  })

  it('closes itself and tells its owner when a newer version asks, so that open is not blocked', async () => {
    let closed = 0
    await openDatabase({
      name: 'two',
      version: 1,
      upgrade: (d) => d.createObjectStore('rows'),
      onClosed: () => (closed += 1),
    })

    const newer = await openDatabase({
      name: 'two',
      version: 2,
      upgrade: (d) => d.createObjectStore('images'),
    })

    expect(closed).toBe(1)
    expect([...newer.objectStoreNames].sort()).toEqual(['images', 'rows'])
  })
})
