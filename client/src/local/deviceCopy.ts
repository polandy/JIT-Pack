/** The full copy of a Local Mode device (A4): every stored row and file as one JSON document, restorable only here. */

import { TABLE_PARTITION } from '@/api/tables'
import type { DeviceContents, StoredFile, StoredRow } from './persistence'

/** The format name a full copy carries, so a restore refuses any other file. */
export const DEVICE_COPY_FORMAT = 'jitpack-device'
/** The one version this build writes and reads. */
export const DEVICE_COPY_VERSION = 1
/** The media type the file is saved under. */
export const DEVICE_COPY_MEDIA_TYPE = 'application/json'
/** The largest file a restore reads: past it, decoding would freeze the tab before anything could be refused. */
export const MAX_DEVICE_COPY_BYTES = 512 * 1024 * 1024

/** A file that is not a full copy this build can restore. */
export class DeviceCopyError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DeviceCopyError'
  }
}

interface EncodedFile {
  key: string
  type: string
  data: string
}

/** encodeDeviceCopy writes the contents as JSON, file bytes in base64. */
export function encodeDeviceCopy(contents: DeviceContents, now: number): string {
  return JSON.stringify({
    format: DEVICE_COPY_FORMAT,
    version: DEVICE_COPY_VERSION,
    exportedAt: new Date(now).toISOString(),
    rows: contents.rows,
    files: contents.files.map((f): EncodedFile => ({
      key: f.key,
      type: f.type,
      data: toBase64(f.buffer),
    })),
  })
}

/** decodeDeviceCopy reads a full copy back, and throws `DeviceCopyError` on anything else. */
export function decodeDeviceCopy(text: string): DeviceContents {
  let doc: unknown
  try {
    doc = JSON.parse(text)
  } catch {
    throw new DeviceCopyError('not JSON')
  }
  if (!isRecord(doc) || doc.format !== DEVICE_COPY_FORMAT)
    throw new DeviceCopyError('not a full copy')
  if (doc.version !== DEVICE_COPY_VERSION)
    throw new DeviceCopyError(`version ${String(doc.version)}`)
  if (!Array.isArray(doc.rows) || !doc.rows.every(isStoredRow))
    throw new DeviceCopyError('bad rows')
  if (!Array.isArray(doc.files) || !doc.files.every(isEncodedFile))
    throw new DeviceCopyError('bad files')
  return {
    rows: doc.rows,
    files: doc.files.map((f): StoredFile => ({
      key: f.key,
      type: f.type,
      buffer: fromBase64(f.data),
    })),
  }
}

/** deviceCopyFilename dates the file from an injected clock (UTC, so it is stable). */
export function deviceCopyFilename(now: number): string {
  return `jitpack-device-${new Date(now).toISOString().slice(0, 10)}.json`
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function isStoredRow(v: unknown): v is StoredRow {
  return (
    isRecord(v) &&
    typeof v.table === 'string' &&
    Object.hasOwn(TABLE_PARTITION, v.table) &&
    typeof v.id === 'string' &&
    isRecord(v.row)
  )
}

function isEncodedFile(v: unknown): v is EncodedFile {
  return (
    isRecord(v) &&
    typeof v.key === 'string' &&
    typeof v.type === 'string' &&
    typeof v.data === 'string'
  )
}

/** Bytes per `fromCharCode` call: well under any engine's argument limit, few enough calls for a photo. */
const BASE64_CHUNK = 0x8000

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  const parts: string[] = []
  for (let i = 0; i < bytes.length; i += BASE64_CHUNK) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + BASE64_CHUNK)))
  }
  return btoa(parts.join(''))
}

function fromBase64(data: string): ArrayBuffer {
  let binary: string
  try {
    binary = atob(data)
  } catch {
    throw new DeviceCopyError('bad file bytes')
  }
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes.buffer
}
