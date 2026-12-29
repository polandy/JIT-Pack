/**
 * Local Mode persistence (Addendum 3.19, FR-19.2): IndexedDB adapter
 * storing rows as `table/id → row` in the exact shape the sync
 * protocol delivers, so startup loads through the identical
 * applyChanges path as a server pull. The client-side mutation layer
 * is the sole write authority here — no server completes rows later.
 */

import type { PullChange } from '@/api/types'
import { openDatabase, type StartTimer } from '@/sync/idbOpen'

const DB_NAME = 'jitpack-local'
const STORE = 'rows'
// FR-22: item reference photos live here as blobs, keyed by item id.
// They are deliberately outside the row store (which mirrors the sync
// envelope) — the same separation the server makes with item_images.
const IMAGES = 'images'
/** Named values beside the rows: the row cache's owner and cursors (ADR-112). */
const META = 'meta'
const DB_VERSION = 3
/** Why a write after a committed restore is refused. */
const STORE_REPLACED = 'the device store was replaced by a restore'
/** Why a restore the browser stopped part way failed. */
const STORE_REPLACE_ABORTED = 'the restore was aborted'

/** Why a guarded write was refused. */
const GUARD_REFUSED = 'the guarded value no longer holds'

/** A write that lands only while a named value still holds what its writer claimed (C2). */
export interface MetaGuard {
  key: string
  holds: (value: unknown) => boolean
}

/** Runs `work` in `tx` once `guard` holds, and aborts `tx` where it does not: the check and the write are one transaction. */
function guarded(tx: IDBTransaction, guard: MetaGuard | undefined, work: () => void): void {
  if (!guard) {
    try {
      return work()
    } catch (err) {
      // A put that throws leaves the transaction open; without the abort the earlier puts would commit.
      tx.abort()
      throw err
    }
  }
  const req = tx.objectStore(META).get(guard.key)
  req.onsuccess = () => (guard.holds(req.result) ? work() : tx.abort())
}

/** Settles with the transaction; an abort without an error is a refused guard. */
function settle(tx: IDBTransaction, resolve: () => void, reject: (err: unknown) => void): void {
  tx.oncomplete = () => resolve()
  tx.onerror = () => reject(tx.error)
  tx.onabort = () => reject(tx.error ?? new Error(GUARD_REFUSED))
}

/** One stored row, as the row store keeps it. */
export interface StoredRow {
  table: string
  id: string
  row: Record<string, unknown>
}

/** One stored file — an item photo, an idea picture or a GPX track — under its key. */
export interface StoredFile {
  key: string
  type: string
  buffer: ArrayBuffer
}

/** Everything the device holds (A4): every row of every table and every stored file. */
export interface DeviceContents {
  rows: StoredRow[]
  files: StoredFile[]
}

/** Test seams for the open's deadline; production passes nothing. */
export interface IndexedDBPersistenceOptions {
  /** The database's name; Local Mode's by default. */
  name?: string
  openTimeoutMs?: number
  startTimer?: StartTimer
}

export class IndexedDBPersistence {
  private db: Promise<IDBDatabase> | null = null

  constructor(private readonly options: IndexedDBPersistenceOptions = {}) {}

  /**
   * Writes run one after another, and `settled` is the tail of that
   * chain. FR-19.2 calls every applied change durable, but the caller
   * cannot await a fire-and-forget save: a row added and followed
   * immediately by a reload would be written into a transaction the
   * navigation cancels, and come back gone. Chaining also removes the
   * interleaving two overlapping saves of the same key would allow.
   */
  private settled: Promise<void> = Promise.resolve()

  /** The transaction the running code is still filling, null once that code has returned. */
  private run: { changes: PullChange[]; done: Promise<void> } | null = null

  /** Set once a restore has committed: the page reloads next, and a write from the old state is refused, not landed. */
  private replaced = false

  /**
   * Resolves once every save issued so far has finished. It reports that
   * the queue has drained, not that every write succeeded — a failed
   * write is reported to its own caller (see `save`), and never here,
   * because G-2 must be able to leave the syncing state either way.
   */
  whenSettled(): Promise<void> {
    return this.settled
  }

  /** Opens through the shared helper (C7); a failure is not cached, so the next call tries again. */
  private open(): Promise<IDBDatabase> {
    this.db ??= openDatabase({
      version: DB_VERSION,
      upgrade: (db) => {
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE)
        if (!db.objectStoreNames.contains(IMAGES)) db.createObjectStore(IMAGES)
        if (!db.objectStoreNames.contains(META)) db.createObjectStore(META)
      },
      onClosed: () => (this.db = null),
      ...this.options,
      name: this.options.name ?? DB_NAME,
    }).catch((err: unknown) => {
      this.db = null
      throw err
    })
    return this.db
  }

  /**
   * save applies changes: upserts rows, tombstones delete them.
   *
   * The stored tail is deliberately the *caught* promise. Chaining onto
   * a rejected one skips its callback, so a single failed write — a
   * quota error, a transaction the browser aborted — would mean every
   * later save silently never ran: permanent data loss in the one mode
   * that has nowhere else to keep the data. The caller still learns
   * about its own failure through the returned promise.
   *
   * What one run of code saves is one transaction, so a restore cut off
   * midway leaves all of itself or nothing (FR-18.4). A guarded save stands alone.
   */
  save(changes: PullChange[], guard?: MetaGuard): Promise<void> {
    if (changes.length === 0) return this.settled
    if (guard) return this.queue(() => this.write(changes, guard))
    if (this.run) {
      for (const change of changes) this.run.changes.push(change)
      return this.run.done
    }
    const run = [...changes]
    // Closed before the queue can start the write, which is a microtask behind this one.
    void Promise.resolve().then(() => (this.run = null))
    const done = this.queue(() => this.write(run))
    this.run = { changes: run, done }
    return done
  }

  /** Runs `work` after every earlier write, and refuses it once a restore has replaced the store. */
  private queue(work: () => Promise<void>): Promise<void> {
    // A save after this work must not join a transaction before it.
    this.run = null
    const done = this.settled.then(() => {
      if (this.replaced) throw new Error(STORE_REPLACED)
      return work()
    })
    this.settled = done.catch(() => {})
    return done
  }

  private async write(changes: PullChange[], guard?: MetaGuard): Promise<void> {
    const db = await this.open()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(guard ? [STORE, META] : STORE, 'readwrite')
      const store = tx.objectStore(STORE)
      guarded(tx, guard, () => {
        for (const c of changes) {
          const key = `${c.table}/${c.id}`
          if (c.deleted) {
            store.delete(key)
          } else if (c.row) {
            const stored: StoredRow = { table: c.table, id: c.id, row: c.row }
            store.put(stored, key)
          }
        }
      })
      settle(tx, resolve, reject)
    })
  }

  /** load returns every stored row as a pull change (seq 0). */
  async load(): Promise<PullChange[]> {
    const db = await this.open()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly')
      const req = tx.objectStore(STORE).getAll()
      req.onsuccess = () => {
        resolve(
          (req.result as StoredRow[]).map((s) => ({
            seq: 0,
            table: s.table,
            id: s.id,
            deleted: false,
            row: s.row,
          })),
        )
      }
      req.onerror = () => reject(req.error)
    })
  }

  /** putMeta stores a named value, behind every write queued before it. */
  putMeta(key: string, value: unknown): Promise<void> {
    return this.queue(async () => {
      const db = await this.open()
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(META, 'readwrite')
        tx.objectStore(META).put(value, key)
        settle(tx, resolve, reject)
      })
    })
  }

  /**
   * updateMeta stores what `next` makes of the value stored so far, in one transaction, behind every
   * write queued before it and only while `guard` holds; it is refused where `next` gives `undefined`.
   */
  updateMeta(key: string, next: (stored: unknown) => unknown, guard: MetaGuard): Promise<void> {
    return this.queue(async () => {
      const db = await this.open()
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(META, 'readwrite')
        const store = tx.objectStore(META)
        guarded(tx, guard, () => {
          const req = store.get(key)
          req.onsuccess = () => {
            const value = next(req.result)
            if (value === undefined) tx.abort()
            else store.put(value, key)
          }
        })
        settle(tx, resolve, reject)
      })
    })
  }

  /** getMeta reads a named value, `undefined` when none was written. */
  async getMeta(key: string): Promise<unknown> {
    const db = await this.open()
    return new Promise((resolve, reject) => {
      const req = db.transaction(META, 'readonly').objectStore(META).get(key)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  }

  /** getMetaPrefixed reads every named value whose key starts with `prefix`, in key order. */
  async getMetaPrefixed(prefix: string): Promise<[string, unknown][]> {
    const db = await this.open()
    return new Promise((resolve, reject) => {
      const found: [string, unknown][] = []
      // U+FFFF sorts after every character a key holds, so the range is exactly the prefix's keys.
      const range = IDBKeyRange.bound(prefix, `${prefix}\uffff`)
      const req = db.transaction(META, 'readonly').objectStore(META).openCursor(range)
      req.onsuccess = () => {
        const c = req.result
        if (!c) return resolve(found)
        found.push([String(c.key), c.value])
        c.continue()
      }
      req.onerror = () => reject(req.error)
    })
  }

  /** clear empties the rows and the named values, behind every write queued before it. */
  clear(): Promise<void> {
    return this.queue(async () => {
      const db = await this.open()
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([STORE, META], 'readwrite')
        tx.objectStore(STORE).clear()
        tx.objectStore(META).clear()
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
        tx.onabort = () => reject(tx.error)
      })
    })
  }

  /** putImage stores (or replaces) an item's reference photo (FR-22.5).
   * The bytes are kept as a plain ArrayBuffer, not a Blob: ArrayBuffers
   * structured-clone identically across every runtime, whereas a Blob's
   * cloneability varies by engine. */
  async putImage(itemId: string, blob: Blob): Promise<void> {
    const buffer = await blob.arrayBuffer()
    return this.queue(async () => {
      const db = await this.open()
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IMAGES, 'readwrite')
        tx.objectStore(IMAGES).put({ buffer, type: blob.type || 'image/jpeg' }, itemId)
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
        tx.onabort = () => reject(tx.error)
      })
    })
  }

  /** getImage returns an item's stored photo, or null when it has none. */
  async getImage(itemId: string): Promise<Blob | null> {
    const db = await this.open()
    return new Promise((resolve, reject) => {
      const req = db.transaction(IMAGES, 'readonly').objectStore(IMAGES).get(itemId)
      req.onsuccess = () => {
        const stored = req.result as { buffer: ArrayBuffer; type: string } | undefined
        resolve(stored ? new Blob([stored.buffer], { type: stored.type }) : null)
      }
      req.onerror = () => reject(req.error)
    })
  }

  /** deleteImage removes an item's stored photo (FR-22.5). */
  deleteImage(itemId: string): Promise<void> {
    return this.queue(async () => {
      const db = await this.open()
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IMAGES, 'readwrite')
        tx.objectStore(IMAGES).delete(itemId)
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
        tx.onabort = () => reject(tx.error)
      })
    })
  }

  /** dump reads every stored row and file (A4), in one transaction so the copy is consistent. */
  async dump(): Promise<DeviceContents> {
    await this.settled
    const db = await this.open()
    return new Promise((resolve, reject) => {
      const tx = db.transaction([STORE, IMAGES], 'readonly')
      const rows = tx.objectStore(STORE).getAll()
      const files: StoredFile[] = []
      const cursor = tx.objectStore(IMAGES).openCursor()
      cursor.onsuccess = () => {
        const c = cursor.result
        if (!c) return
        const stored = c.value as { buffer: ArrayBuffer; type: string }
        files.push({ key: String(c.key), type: stored.type, buffer: stored.buffer })
        c.continue()
      }
      tx.oncomplete = () => resolve({ rows: rows.result as StoredRow[], files })
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
  }

  /** replaceAll swaps the device's contents for a full copy (A4), all or nothing, after pending saves. */
  replaceAll(contents: DeviceContents): Promise<void> {
    return this.queue(async () => {
      const db = await this.open()
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([STORE, IMAGES], 'readwrite')
        const rows = tx.objectStore(STORE)
        const images = tx.objectStore(IMAGES)
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
        // An explicit abort leaves `tx.error` null; the caller still needs an error to name.
        tx.onabort = () => reject(tx.error ?? new DOMException(STORE_REPLACE_ABORTED, 'AbortError'))
        try {
          rows.clear()
          images.clear()
          for (const r of contents.rows) rows.put(r, `${r.table}/${r.id}`)
          for (const f of contents.files) images.put({ buffer: f.buffer, type: f.type }, f.key)
        } catch (err) {
          // A put that throws leaves the transaction open; without the abort the clears and earlier puts would commit.
          reject(err)
          try {
            tx.abort()
          } catch {
            // The transaction had already ended, so nothing of it commits.
          }
        }
      })
      this.replaced = true
    })
  }

  /**
   * requestDurability asks the browser to protect the origin's storage
   * from eviction (NFR-4.11). Returns whether persistence is granted;
   * callers surface a warning when it is not.
   */
  async requestDurability(): Promise<boolean> {
    if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false
    if (await navigator.storage.persisted()) return true
    return navigator.storage.persist()
  }
}
