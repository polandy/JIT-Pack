/** A4: the full copy of a Local Mode device — every row and every stored file in one file, and back. */
import { describe, expect, it } from 'vitest'

import {
  DeviceCopyError,
  decodeDeviceCopy,
  deviceCopyFilename,
  encodeDeviceCopy,
} from '../deviceCopy'
import type { DeviceContents } from '../persistence'

const NOW = Date.UTC(2026, 11, 3, 9)

function contents(): DeviceContents {
  return {
    rows: [
      { table: 'items', id: 'i1', row: { name: 'Helm' } },
      { table: 'shopping_entries', id: 's1', row: { name: 'Brot' } },
    ],
    files: [
      { key: 'track-1', type: 'application/gpx+xml', buffer: new Uint8Array([0, 7, 255]).buffer },
    ],
  }
}

describe('the full copy (FR-19.10)', () => {
  it('comes back as it went in, file bytes included', () => {
    const back = decodeDeviceCopy(encodeDeviceCopy(contents(), NOW))

    expect(back.rows).toEqual(contents().rows)
    expect(back.files.map((f) => [f.key, f.type, [...new Uint8Array(f.buffer)]])).toEqual([
      ['track-1', 'application/gpx+xml', [0, 7, 255]],
    ])
  })

  it('carries a photo-sized file whole, across many encoding chunks', () => {
    const bytes = Uint8Array.from({ length: 200_003 }, (_, i) => (i * 31) % 256)
    const copy = { rows: [], files: [{ key: 'item-1', type: 'image/jpeg', buffer: bytes.buffer }] }

    const back = decodeDeviceCopy(encodeDeviceCopy(copy, NOW))

    expect(new Uint8Array(back.files[0]!.buffer)).toEqual(bytes)
  })

  it('names itself, so a restore can refuse anything else', () => {
    expect(JSON.parse(encodeDeviceCopy(contents(), NOW))).toMatchObject({
      format: 'jitpack-device',
      version: 1,
      exportedAt: '2026-12-03T09:00:00.000Z',
    })
  })

  it.each([
    ['not JSON', 'templates:\n  - name: Velo'],
    [
      'another format',
      JSON.stringify({ format: 'jitpack-portable', version: 1, rows: [], files: [] }),
    ],
    [
      'a newer version',
      JSON.stringify({ format: 'jitpack-device', version: 2, rows: [], files: [] }),
    ],
    [
      'rows without a table',
      JSON.stringify({
        format: 'jitpack-device',
        version: 1,
        rows: [{ id: 'x', row: {} }],
        files: [],
      }),
    ],
    [
      'a table this build does not know',
      JSON.stringify({
        format: 'jitpack-device',
        version: 1,
        rows: [{ table: 'nope', id: 'x', row: {} }],
        files: [],
      }),
    ],
    [
      'a file without bytes',
      JSON.stringify({
        format: 'jitpack-device',
        version: 1,
        rows: [],
        files: [{ key: 'k', type: 't' }],
      }),
    ],
    [
      'file bytes that are not base64',
      JSON.stringify({
        format: 'jitpack-device',
        version: 1,
        rows: [],
        files: [{ key: 'k', type: 't', data: '%%' }],
      }),
    ],
  ])('refuses %s', (_case, text) => {
    expect(() => decodeDeviceCopy(text)).toThrow(DeviceCopyError)
  })

  it('dates its file name from the injected clock', () => {
    expect(deviceCopyFilename(NOW)).toBe('jitpack-device-2026-12-03.json')
  })
})
