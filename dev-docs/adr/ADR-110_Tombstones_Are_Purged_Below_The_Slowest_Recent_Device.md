# ADR-110: Change-Feed Retention — Tombstones Purged Below the Slowest Recent Device vs. Kept For Ever

**Status:** Accepted
**Related:** ADR-067 (additive migrations — `035_change_log_retention.sql`), Sync-API §4 (pull, retention), §5 (a
late write merged against the tombstone), A2 (bounded storage), `pull_positions`, `feed_horizons`

**Decision Drivers (in priority order):**
1. No silent divergence: a device must never hold a row the server deleted while believing itself synced.
2. `change_log` stays bounded on a long-lived instance. Every edit appends a full snapshot, so a household that packs
   for years grows the log by the edit, not by the row, and every backup copies it.
3. No new operator task and no configuration: the sweep runs on its own, beside the session sweep.
4. A device that comes back after a long time still recovers on its own, without an operator.

---

## Considered Options

### Option A — Drop superseded entries at once, purge tombstones below the lowest recent device cursor *(recommended, accepted)*

Every pull names its device (the HLC device id); the server keeps the page's `next_cursor` per device and feed in
`pull_positions`. A daily sweep forgets positions older than 90 days, drops every live entry a later entry of the same
entity supersedes, and per feed purges the tombstones at or below the lowest remaining cursor, raising the feed's
`purged_through` in `feed_horizons`. A pull below `purged_through` answers 410 `cursor_expired`; the client pulls from 0
and deletes every row it held that the replay does not carry. A feed with no recent position keeps its tombstones.

**Pros**
- The log shrinks to one entry per live row plus the tombstones some recent device has not yet passed.
- A device behind the purge is told so instead of being served a feed that silently lacks deletes.
- Nothing to configure; a device id is already in every HLC, so the position costs no new identity.

**Cons**
- A device away for longer than 90 days that then *pushes* a write to a row deleted meanwhile recreates it: the
  tombstone that would have refused the write is gone. Its *pull* is safe — the 410 replay drops the row.
- Each pull with a device is one more write (an upsert into `pull_positions`).
- A positions row per device the instance ever saw, until it ages out.
- The device id is the client's claim, checked only for its shape: a member naming another device, or two tabs of one
  device, can move a position backwards, and invented ids add positions rows until they age out. Either only delays
  a purge; it never makes one early.

### Option B — Keep every entry for ever (the status quo)

**Pros**
- No resurrection case at all; every late write is merged against its tombstone.
- No bookkeeping and no new error.

**Cons**
- The log grows with every edit, without bound, and every backup carries it.

### Option C — Purge tombstones by age alone (e.g. older than 90 days)

**Pros**
- No per-device bookkeeping.

**Cons**
- A device that pulled last week but sits on an old cursor for a trip it rarely opens is served a feed without the
  delete and never learns — the silent divergence driver 1 rules out — unless every pull below the cut answers 410,
  which then replays whole feeds far more often than Option A.

---

## Decision Matrix

| Driver | Weight | Option A | Option B | Option C |
|---|---|---|---|---|
| No silent divergence | 4 | 4 — refused below the purge, replay repairs | 4 — nothing purged | 2 — needs a blunt cut |
| Bounded log | 3 | 4 — one entry per live row | 0 — unbounded | 4 |
| No operator task | 2 | 4 | 4 | 4 |
| Long absence recovers | 1 | 3 — replay; a pushed write may resurrect | 4 | 3 |
| **Total** | | **39** | 32 | 34 |

---

## Decision

The server drops superseded live entries daily and purges each feed's tombstones up to the lowest cursor among the
devices that pulled it within 90 days (`store.DeviceRetention`); a pull below the purge answers 410 `cursor_expired`,
and the client replays the feed from 0, deleting the rows the replay no longer carries. The first page of that replay
reaches past the purge, whatever its `limit`, so that the replay's own cursor is not refused. A pull beyond the feed's
head — the greater of its highest `seq` and its `purged_through` — gets the same answer: the device is ahead of a
database that went back, such as a restored backup.

## Consequences

**Positive**
- `change_log` is bounded by the live rows and the recent devices' lag; backups stay small.
- An instance where no device pulls (a fresh install, a CLI-only use) loses nothing: no position, no purge.

**Negative / accepted costs**
- The resurrection case above, limited to a device away for longer than 90 days that pushes before it pulls.
- The client's held-row set lives in memory with the rows (§4). Server Mode keeps no rows across sessions
  (`IndexedDBPersistence` is Local Mode's alone), so a new session pulls from 0 with nothing a purged delete could
  leave behind. A client that persists rows and cursors (a Server-mode row cache) has to persist the held set beside
  them, or a purged delete stays on the device.

- A restored database reuses sequence numbers, so the head check sees a device only while the server has not written as
  far as that device's cursor again.

**Neutral**
- The `mutations` idempotency memo is not swept; it is small per push and keeps replays safe.
- Local Mode has no server and no feed; nothing changes there.

## Revisit Trigger

A device is reported holding or recreating a deleted row after a long absence, or `change_log` still exceeds 100 MB on
an instance after the sweep has run.
