# ADR-115: A migration is preceded by a snapshot — refuse the start vs. migrate anyway

**Status:** Accepted
**Related:** ADR-067, NFR-4.5, `internal/store/migrate_snapshot.go`

**Decision Drivers (in priority order):**
1. A rollback must not depend on the operator having taken a backup.
2. An unattended upgrade stays unattended.
3. The data volume does not fill up with copies.

---

## Considered Options

### Option A — Write it, refuse the start if that fails, keep two *(recommended, accepted)*

A start with pending migrations copies the database beside itself before the first change. A failed copy stops the
start; `JITPACK_SKIP_MIGRATION_SNAPSHOT=true` overrides. A file already there counts only if it is identical to a copy
taken now; otherwise it is kept and the new copy takes the next number. What the server writes it
lists with a checksum in `<database>.snapshots`, and only such a file is ever deleted: a name alone cannot tell a
hand-made copy apart. After a successful migration, snapshots beyond two are deleted; the one from before this
upgrade stays (for the one exception see Consequences).

**Pros**
- A server that migrated has its way back, unless the operator said otherwise.
- The disk holds at most two copies after a successful upgrade.

**Cons**
- A full disk now stops an upgrade the migration itself might have survived, also where an identical snapshot is
  already there: the data is copied before the two can be compared.
- The server deletes files on start-up, which it did not before.

### Option B — Write it where possible, migrate anyway, delete nothing

**Pros**
- No start is ever refused for it, and nothing is removed.

**Cons**
- The snapshot is missing exactly where the machine is already in trouble, and only a log line says so.
- Every upgrade leaves a copy of the whole instance behind until somebody looks.

---

## Decision Matrix

| Driver | Weight | Option A | Option B |
|---|---|---|---|
| Rollback without operator action | 3 | 5 — guaranteed or refused | 2 — usually |
| Unattended upgrade | 2 | 3 — stops when the copy fails | 5 |
| Disk use | 1 | 4 — two copies | 1 — unbounded |
| **Total** | | **25** | 17 |

---

## Decision

The server refuses to migrate without its snapshot unless told to, and keeps two snapshots per database.

## Consequences

**Positive**
- Rolling back is restoring a file that is already there.

**Negative / accepted costs**
- A second upgrade after a rollback adds a numbered file, and the operator has to pick the newest.
- A migration that fails halfway leaves, on the next start, a second snapshot at a level no release has.
- A second file beside the database, the list of snapshots. What it does not list is never deleted, so copies pile up
  where it is lost. One that cannot be read is logged and the upgrade goes on without deleting anything.
- A first step that fails on a v0.15 or v0.16 database leaves it stamped, so the next start adds one copy that those
  releases refuse; the unnumbered file is the one they open. If the upgrade fails there a second time, at a later step,
  and is then completed, the unnumbered file is deleted: the numbered copy holds the same rows, but those releases
  refuse it.

**Neutral**
- Local Mode has no server and no file; nothing changes there.

## Revisit Trigger

An upgrade refused for want of disk space on the family's instance, or the list of snapshots going
missing.
