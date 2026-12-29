# ADR-112: Server Mode Offline Start — A Row Cache On the Device vs. Rows In the Tab Only

**Status:** Accepted
**Related:** ADR-019 (service worker carries the bundle), ADR-033 (settled signals), ADR-110 (410 replay and the held
rows), FR-19.2 (Local Mode's row store), C2 (the outbox stamped with origin and subject), G-24, Sync-API §4, A1, U2

**Decision Drivers (in priority order):**
1. Offline-first (A1, U2): a server-mode device that synced once opens its trips and packing lists on a cold start
   without network — the shell already loads offline (ADR-019), the rows did not.
2. No second persistence layer: Local Mode already stores rows in the exact shape the sync protocol delivers and loads
   them through the same `apply` path as a pull; a cache must be that adapter, not a copy of it.
3. One account's rows are never shown to another account, nor carried from one instance to another (C2).
4. No silent divergence (ADR-110): a cached cursor must never claim rows the device does not hold.

---

## Considered Options

### Option A — Write-through row cache with per-partition cursors *(recommended, accepted)*

The server backend keeps every change the stores take in its own IndexedDB database, `jitpack-server-cache`, through
`IndexedDBPersistence` — the class Local Mode uses, opened under another name. After each pulled page the outbox hands
over the partition's cursor and its held row keys, saved on the same write queue behind that page's rows, so a stored
cursor never runs ahead of the stored rows. A replay (ADR-110) hands them over once, after its missed deletes are
dropped, so one cut off by an app kill starts again from the old cursor. The database is stamped with the owner
(instance origin and token subject). On `connect` a matching stamp loads the rows through `apply`, seeds each partition's cursor and held set into
the outbox and counts master and every cached trip as loaded; a different origin or a different subject clears it and
stamps the new owner; no subject while the cache belongs to one (signed out) leaves it untouched and unused. Then the
queue is replayed and the pulls continue from the cached cursors.

Several tabs share the database, so two rules keep a stored cursor from claiming rows it lacks.

- **One tab writes what is pulled.** The first to open the cache holds the Web Lock `jitpack-server-cache` until it
  closes. Any other tab stores only its own changes (they wait unsent in the shared queue) and does not take over when
  the first closes, because the pages it skipped would be missing under its cursor. What the server made of its change
  may never pass through the writing tab, so the change also resets the partition's stored cursor to 0. A partition of
  which only such rows are cached does not count as cached.
- **A cursor replaces only the state its tab last read or wrote**, compared in the transaction that writes it. A reset
  to 0, by such a change or by a discard, has the next start read the partition again. It replaces any state and carries
  an id of its own, so another tab's later cursor never covers it up.

A reread drops only held rows the server no longer sends (ADR-110), so every cached row has to be among them. A reset
keeps the rows held before it and adds those the change or the discard names; a state that refuses a cursor takes over
the held rows that came with it.

**Pros**
- A cold start offline shows the trip list and every trip opened before, from the last sync.
- Later starts pull only what changed since the cursor instead of every partition from 0.
- One adapter, one load path: the rows pass the same routing and `applyChanges` as a pull.

**Cons**
- A second copy of the account's rows on the device, until the next account signs in on it.
- Optimistic rows are cached too (they pass the same funnel); a write the server later refuses is repaired by the pull
  that follows, as in the tab, but stays wrong in the cache until that pull lands.
- Rows of a trip the person lost access to stay cached; the master partition's tombstones hide the trip itself.
- Every page writes its partition's held set again: a few thousand short keys per page.

### Option B — Rows in the tab only (the status quo)

**Pros**
- Nothing to clear, no cross-account risk on a shared device.

**Cons**
- A cold start without network shows the shell and no trips — the offline-first claim does not hold in server mode.
- Every start pulls every partition from 0.

### Option C — Cache the rows, but pull every partition from 0 on each start

**Pros**
- No cursor bookkeeping; a cursor can never claim rows the cache lacks.

**Cons**
- A full replay on every start, and rows deleted while away would stay cached unless the replay's held-row diff
  (ADR-110) ran on every start — the same bookkeeping as Option A without its gain.

---

## Decision Matrix

| Driver | Weight | Option A | Option B | Option C |
|---|---|---|---|---|
| Offline cold start | 4 | 3 — trips and opened lists | 0 — shell only | 3 — same |
| One persistence layer | 3 | 3 — Local Mode's adapter | 3 — none | 3 — same adapter |
| Account separation | 3 | 2 — clear on switch | 3 — nothing kept | 2 — same |
| No divergence | 2 | 2 — cursor behind rows | 3 — nothing kept | 2 — replay diff |
| **Total** | | **31** | 24 | 31, at a full replay per start |

---

## Decision

The server backend keeps a write-through row cache in `jitpack-server-cache`, with each partition's cursor and held
set saved behind its page's rows, stamped with origin and subject and cleared when another owner connects. One tab at a
time writes pulled rows, and a cursor only replaces the one its tab knew.

## Consequences

**Positive**
- The offline-first claim holds in server mode; the G-24 banner stays down when master rows are cached, and G-2 says
  offline.
- Incremental pulls from the cached cursors on every start.

**Negative / accepted costs**
- Signing out does not clear the cache; it is unused until the same account returns, and cleared when another does.
- A row first received in a replay that is cut off, then deleted and purged on the server before the next start, can
  stay on that device.
- What a second tab pulls is not cached until a tab opened alone, or first, pulls it again.
- A partition edited in a second tab is read from 0 once at the next start, and the first tab stores no further cursor
  for it.
- Without Web Locks (an instance opened over plain HTTP) every tab writes: the cursors are still compared, but a slower
  tab's older row can replace a newer one, and once two tabs pulled a partition its stored cursor stays where it was.
- A trip whose rows were never pulled on the device is not cached; offline its screens stay on the loading notice.

**Neutral**
- Item photos, idea pictures and GPX tracks stay outside the cache (ADR-002).

## Revisit Trigger

A shared device whose users need their rows gone at sign-out, or a cache that outgrows the browser's quota on a real
instance.
