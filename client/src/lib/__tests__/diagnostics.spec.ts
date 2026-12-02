// U5: uncaught errors are kept on the device, bounded, and copied as one text.
import { describe, expect, it } from 'vitest'

import {
  DIAGNOSTICS_KEY,
  DIAGNOSTICS_LIMIT,
  diagnosticOf,
  formatDiagnostics,
  readDiagnostics,
  recordDiagnostic,
} from '../diagnostics'

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  }
}

describe('the diagnostics ring (U5)', () => {
  it('starts empty, and reads a corrupt value as empty rather than throwing', () => {
    expect(readDiagnostics(memoryStorage())).toEqual([])
    expect(readDiagnostics(memoryStorage({ [DIAGNOSTICS_KEY]: '{not json' }))).toEqual([])
    expect(readDiagnostics(memoryStorage({ [DIAGNOSTICS_KEY]: '{"a":1}' }))).toEqual([])
  })

  it('drops an entry that is not one, keeping the rest', () => {
    const kept = { at: 1, message: 'Error: kept', stack: null }
    const stored = JSON.stringify([null, 'text', { message: 'no time' }, kept])

    expect(readDiagnostics(memoryStorage({ [DIAGNOSTICS_KEY]: stored }))).toEqual([kept])
  })

  it('keeps the newest entries up to its limit, dropping the oldest', () => {
    const storage = memoryStorage()
    for (let i = 0; i < DIAGNOSTICS_LIMIT + 3; i++) {
      recordDiagnostic(storage, { at: i, message: `e${i}`, stack: null })
    }

    const ring = readDiagnostics(storage)
    expect(ring).toHaveLength(DIAGNOSTICS_LIMIT)
    expect(ring[0]!.message).toBe('e3')
    expect(ring.at(-1)!.message).toBe(`e${DIAGNOSTICS_LIMIT + 2}`)
  })

  it('loses the entry rather than throwing when the storage refuses', () => {
    const storage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
    }

    expect(() => recordDiagnostic(storage, { at: 1, message: 'x', stack: null })).not.toThrow()
  })

  it('names an Error by its name and message, and anything else by its text', () => {
    const err = new TypeError('cannot read x')
    expect(diagnosticOf(err, 5)).toMatchObject({ at: 5, message: 'TypeError: cannot read x' })
    expect(diagnosticOf('plain', 6)).toEqual({ at: 6, message: 'plain', stack: null })
  })

  it('copies the build, the mode and the entries, newest first', () => {
    const text = formatDiagnostics(
      [
        { at: Date.UTC(2026, 0, 1), message: 'old', stack: null },
        { at: Date.UTC(2026, 0, 2), message: 'new', stack: 'at f (a.ts:1)' },
      ],
      { version: '1.2.3', commit: 'abc', mode: 'server', userAgent: 'UA' },
    )

    expect(text.split('\n').slice(0, 3)).toEqual([
      'JIT-Pack 1.2.3 (abc)',
      'mode: server',
      'agent: UA',
    ])
    expect(text.indexOf('new')).toBeLessThan(text.indexOf('old'))
    expect(text).toContain('2026-01-02T00:00:00.000Z\nnew\nat f (a.ts:1)')
  })
})
