# ADR-059: Only JIT-Pack's own refusal ends a session or parks a batch

**Status:** Accepted
**Related:** FR-19.6, FR-19.9, FR-23.3, NFR-4.1, NFR-4.4, Sync-API §2 and §5.1, `client/src/auth/refresh.ts`,
`client/src/sync/outbox.ts`, `client/src/api/status.ts`, ADR-007 (the OIDC broker), ADR-031

The client acts for good on two answers: it ends the session when the refresh is refused, and it parks a queued batch
when the push is refused. Neither can be taken back, and a 4xx is not proof that JIT-Pack said it. A reverse proxy
whose backend is stopped answers 404 with HTML; a WAF or a captive portal answers 403.

**Decision Drivers (in priority order):**
1. **No queued edit is lost to an answer the instance did not give** (NFR-4.1). A parked mutation is never sent again by itself.
2. **Offline is the normal condition, not an error** (FR-19.2/19.4): an instance that is not there logs nobody out.
3. **No state the app cannot leave** (FR-19.9): a session the server will not renew ends by itself, and a mutation the
   server will not take does not block its partition.

---

## Considered Options

### Option A — act only on what the server itself says *(recommended, accepted)*

A batch is parked only for a 4xx whose body carries the server's error envelope (`error.code`), other than 401, 408,
425 and 429. The session ends on two answers of the refresh endpoint: a 401, the broker's word for a refresh token it
will not renew, and a 403 whose envelope says `account_deactivated`. Everything else, a 403 without an envelope or with
another code included, keeps the queue and the session, and the refresh backs off.

**Pros**
- A stopped or shielded instance costs a delay, never data or a login.
- A refusal by the server still ends the session, or parks the batch, at once.

**Cons**
- A 4xx without an envelope that would repeat for ever (a proxy's body limit below the server's, answering 413) stalls
  its partition, and a stalled master partition stalls every trip, until the proxy is fixed (see Consequences).

### Option B — act on every 4xx that is not transient

The status alone decides: any 4xx except 408, 425 and 429 (and, for a push, 401) is a verdict.

**Pros**
- Nothing that answers 4xx can leave the client retrying.

**Cons**
- A proxy's error page parks up to a full push of edits and signs the device out.

### Option C — retry everything, and give up after *n* attempts

**Pros**
- No single stray answer has any effect.

**Cons**
- Needs a durable counter and a number nobody can derive, and still loses data or the session once it is spent, offline
  included.

---

## Decision Matrix

| Driver | Weight | Option A | Option B | Option C |
|---|---|---|---|---|
| No edit lost to a stranger's answer | 3 | 3 — the envelope is required | 0 — parked on status alone | 1 — lost once spent |
| Offline never logs out | 3 | 3 — only the server's own word | 1 — a proxy's 4xx logs out | 1 — a spent budget logs out |
| No state the app cannot leave | 2 | 2 — a foreign 4xx waits | 3 — everything resolves | 2 — after *n* |
| **Total** | | **22** | 9 | 10 |

---

## Decision

The client parks a batch only on a refusal carrying the server's error code. It ends the session only on a refresh
answered 401 or 403 `account_deactivated`, and on that same code from any other request. It never hands out an access
token that is already past its expiry, and it spaces the attempts of a refresh that failed (5 s, 30 s, 2 min, 10 min;
`auth/refresh.ts`), because each one replays a grant at the IdP.

A partition whose push is refused by a stranger neither pushes nor pulls. A trip waits for the master partition in both
directions: its rows may name a master row the server does not have yet, and a pulled row replaces the device's row
whole, so pulling past an unsent edit would put the server's older copy over it.

## Consequences

**Positive**
- Queued edits and the session survive whatever answers in the instance's place.

**Negative / accepted costs**
- A client bug that makes the broker answer 400 leaves the device retrying at the backoff's ceiling instead of showing
  the login page.
- A proxy that answers 401 of its own in front of `/auth/refresh` still costs a login.
- **A stalled trip partition** sends none of that trip's edits and receives none of the other members' changes to it.
  The master partition and every other trip push and pull as usual.
- **A stalled master partition** stops the whole instance on that device: no master edit and no trip edit is sent, and
  neither other people's master changes nor their changes to any trip arrive, also for a trip with no unsent edit.
  Pictures and track files of a trip are not uploaded either.
- In both, the edits stay queued and on screen, new ones queue behind them, and the next write, resume or socket event
  tries again. Once the push goes through, everything is sent once, the master partition first, and then pulled.

**Neutral**
- The server is unchanged: it answers 401 for a rejected grant and 502 for an outage (Sync-API §2).

## Revisit Trigger

A partition that stays unsynced because something in front of the instance answers its push with a 4xx for good. For a
stalled master the way out is a pull that lays the queued edits over the rows it brings, or one limited to trips that
hold none.
