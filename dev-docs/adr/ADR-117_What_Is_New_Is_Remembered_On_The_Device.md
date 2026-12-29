# ADR-117: What is new is remembered on the device — device-local vs. synced per person

**Status:** Accepted
**Related:** FR-19.13, G-25, FR-19.7, FR-21.3, ADR-009 (three run modes), `dev-docs/whatsnew.md`

**Decision Drivers (in priority order):**
1. The same behaviour in Server, Single-User and Local Mode (invariant 5) — Local Mode has no server.
2. The notice is known before the first paint, so it can stand in the flow and move nothing (G-19).
3. A person reads the same news once.
4. No schema, wire or server change for a convenience.

---

## Considered Options

### Option A — the seen version in `localStorage`, keyed by account *(recommended, accepted)*

`local/whatsNewSeen.ts` keeps one version per account subject, and one for a page nobody signed in on. A sign-in
drops that last one, so the news is never raised before a login, for nobody.

**Pros**
- One home in every mode, read synchronously at start, offline included.
- Two people sharing a device each get the news.
- Nothing to migrate and nothing to push.

**Cons**
- A person with a phone and a laptop is told on both.
- Clearing the site's data forgets it; the next start then stores the running version and that release goes untold.

### Option B — a column on `users`, synced

**Pros**
- Once per person across all their devices.

**Cons**
- Nothing in Local Mode, so a second, device-local store would be needed beside it.
- The answer arrives after the first paint: the notice either pushes in under a finger or shows and vanishes.
- A migration, a wire field and a server endpoint, and a downgrade has to live with the column.

---

## Decision Matrix

| Driver | Weight | A — device-local | B — synced |
|---|---|---|---|
| Same in every mode | 5 | 5 — one store | 1 — nothing in Local Mode |
| Known before the first paint | 4 | 5 — synchronous | 1 — after a request |
| Told once | 3 | 3 — once per device | 5 — once per person |
| No server change | 3 | 5 — none | 1 — schema, wire, endpoint |
| **Total** | | **69** | **27** |

---

## Decision

The version an account last saw is stored on the device, in `localStorage['jitpack_whatsnew_seen']`, and never synced.

## Consequences

**Positive**
- The notice's slot is decided on arrival at a screen and never changes a screen in use.

**Negative / accepted costs**
- The same news on each of a person's devices, one press each.

**Neutral**
- The text and version reach the client in a data block of `index.html`, written by the build, so nothing is fetched.

## Revisit Trigger

A synced per-person preference store exists for another reason and is readable before the first paint.
