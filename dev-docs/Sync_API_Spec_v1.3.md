# Sync Protocol & API Specification — „JIT-Pack" (v1.3)

**Document Status:** Proposed for Review **Basis:** ADR-001 v2 (Go + embedded SQLite), Schema v0.3 (`change_log`,
`updated_hlc`), NFR-4.1/4.2/4.2a, UI-Spec G-2/G-4/G-5/G-10.

**Base URL:** `/api/v1` — JSON only, UTF-8. All timestamps ISO-8601 UTC. Every path names its **scope** first and its
resource second — `/trips/{id}/…`, `/master/…`, `/me/…` (NFR-4.14, ADR-027). Every envelope below is prose about a shape
declared once in `internal/api/wire*.go` and generated into the client (ADR-026); where the two disagree, `wire*.go`
is what runs.

---

## 1. Design Principles

* **P-1 (One read path):** Clients receive data exclusively via the **pull endpoint**. WebSocket events are thin
  "something changed" pings that trigger a pull — never data carriers. One code path serves initial load, reconnect,
  offline catch-up, and realtime.
* **P-2 (One write path):** Clients write exclusively via the **push endpoint** from a local outbox — also while online.
  "Online mode" is just "outbox drains fast" (UI-Spec G-5).
* **P-3 (Partitioned sync):** Two partition types: one per **trip** (trip_items, travelers, containers, comments,
  trip_generated_positions, shopping_entries, excursions, excursion_travelers, excursion_items, excursion_tracks, ideas,
  idea_votes, idea_comments, idea_images, idea_tracks, day_entries, day_entry_travelers, meals, meal_ingredients) and
  one **master partition per user** (items, tags, item_tags, task_tags, templates, template_items, template_includes,
  template_item_tasks, template_tasks, item_dependencies, trip_series, destination_*, trips metadata, trip_members,
  trip_template_sources, trip_applied_changes). Three of those are trip-scoped yet travel the master partition —
  trip_members, the FR-27.4 registry and its applied-changes log. **Partition membership follows who reads a table, not
  what it is about:** M2 renders its applied-changes chip and M8 its blast-radius note with no trip partition loaded,
  while the FR-27.4 ledger is only ever read beside the rows it describes and belongs with them. Visibility on the
  master-partition trip-scoped tables is trip membership (as for trip_members); writes are allowed to any member, since
  registering a source and logging an applied change are consequences of ordinary editing rather than administration.
  **A partition is a boundary in both directions:** membership is checked for the trip an endpoint names, so a mutation
  that reaches past it is refused rather than applied — see §5. **That includes a reference:** a trip row may only
  point at rows of its own trip. Each trip table declares the columns that reference another trip table
  (`tableSpec.tripRefs`, held to the schema's foreign keys by
  `TestTripRefs_AreExactlyTheForeignKeysIntoTripTables`), and a mutation naming a row of another trip there is refused
  `constraint_violated` — the answer the foreign key gives a row that does not exist, and the one
  `validDayEntryTraveler` and `validIngredientMeal` already gave; a reference to a missing row is left to the foreign
  key. The foreign key checks the id alone, so without this a member removed from a trip, who keeps its ids, could read
  that trip's text through an activity label of a trip of their own, or keep its travellers and containers from being
  deleted. A reference stored before the check is not rewritten — no migration touches the rows: an activity label
  read through a reference on a trip feed, and the traveller and container names of the trip's CSV export, are read
  from that trip's rows only, so such a reference names nothing, while the delete it may still block waits until its
  row is removed. A `trip_id` field that is present must be the
  endpoint's trip id as a string — any other value, `null`, `true` or a number, is out of scope on an update too,
  since it would be bound as it came and SQLite's TEXT affinity could move the row. `conflict_log` belongs to neither
  partition: it carries no HLC columns, is in no partition whitelist, and §8 says in as many words that conflict rows
  never flow through pull.
  It is *scoped* by `trip_id` exactly as `change_log` is, and read over its own endpoint.
* **P-4 (Server is merge authority):** Conflict resolution per NFR-4.2a happens on the server during push. Clients never
  merge; they apply pulled state verbatim.
* **P-5 (Idempotency everywhere):** Every mutation carries a client-generated `mutation_id` (UUID). Replays return the
  recorded result. The memo is kept per pushing user: another account's `mutation_id` never answers a push as a
  replay.

## 2. Authentication

* **Flow:** OIDC Authorization Code + PKCE against the configured IdP (Authelia). Native apps use a secure in-app
  browser (Section 2 of the PRD).
* **Token exchange (ADR-007):** `POST /api/v1/auth/token` — body `{ "code": "...", "code_verifier": "...",
  "redirect_uri": "...", "nonce": "..." }` → `{ "access_token": <JWT>, "refresh_token": "...", "expires_in": 900 }`.
  The server brokers the exchange as a **confidential client** (`client_secret_basic`; env: `JITPACK_OIDC_ISSUER`,
  `JITPACK_OIDC_CLIENT_ID`, `JITPACK_OIDC_CLIENT_SECRET` — all other endpoints via
  `{issuer}/.well-known/openid-configuration` at startup). It validates the **ID token** (signature via discovered JWKS,
  `iss`, `aud` = client id, `nonce` = the body's, NFR-4.15), reads identity from the **UserInfo** endpoint (whose `sub`
  must match the ID token's, OIDC
  Core §5.3.2), JIT-provisions the user row, and issues **JIT-Pack's own session tokens**: a 15-minute HS256 access
  token signed with `JITPACK_SESSION_SECRET` (`sub` = `users.id`) plus a single-use rotating refresh token (only its
  SHA-256 hash is stored). The IdP token set never reaches the client; the IdP refresh token is retained server-side,
  sealed with AES-GCM under a key derived (HKDF-SHA256) from the session secret. A seal that will not open — a changed
  secret, a damaged row — ends the session at the next refresh; a row from before sealing is read as is and sealed on
  its next rotation.
* **Refresh:** `POST /api/v1/auth/refresh` with the refresh token. The server replays the stored IdP refresh token
  against the IdP once per refresh — an IdP **rejection** deletes the session and answers 401 — and a rejection is only
  an RFC 6749 §5.2 error response (400/401 with a JSON `error` object) whose code is `invalid_grant`; **everything else
  is an outage** (network error, 5xx, a proxy's error page while the IdP's route is down, or a non-`invalid_grant` OAuth
  error such as `invalid_client`, which is a broker-side deployment fault) — it answers 502 and leaves the chain
  untouched — then re-reads UserInfo (re-stamping FR-23.1, best-effort), rotates its own refresh token (a replayed one
  answers 401), and slides the chain's 90-day absolute expiry (NFR-4.4). Client behavior: the access token is refreshed
  proactively when it expires within 30 s, and reactively after a 401 (the failed request is retried once with the fresh
  token); concurrent refreshes coalesce into a single call, and across the tabs of one origin they run one at a time
  under the Web Lock `jitpack-auth-refresh`: a tab that waited and finds the stored refresh token changed takes the
  other tab's tokens instead of presenting the rotated one, and a refusal of a token another tab has since replaced
  does not end the session (C1). A refresh answered **401**, or **403 with the error code `account_deactivated`**, ends
  the session: the client clears its tokens and returns to the login page. Every other answer, and no answer at all,
  keeps the current token — offline is normal, not a logout: a network error, a 5xx, and every other 4xx, which a proxy,
  a WAF or a captive portal in front of the instance can send (ADR-059). And a
  kept token is only handed out while it is **still inside its own expiry**: a token past `expires_at` is null, because
  sending it can produce nothing but the next 401 (`sessionAccessTTL` is 15 minutes, so a device with a broken refresh
  path would reach that state a quarter of an hour after login and stay in it across restarts).
  A refresh that got no answer, an error status that keeps the session, or JSON without an access token also **arms a
  backoff** (a 2xx whose body is not JSON arms none) — 5 s, 30 s, 2 min, then 10 min per consecutive failure — during
  which no request reaches this endpoint at all and every caller is answered from the rule above without one. This is the same requirement seen from the other side: the endpoint replays a grant at the *IdP*, whose
  rate limit is shared by every client of that IdP **and by the authorization-code exchange behind the login screen**,
  so an unbounded retry from one device is an outage for everyone — including the 429 that rate limit answers with,
  which is transient and therefore retried.
* **Client discovery:** `GET /api/v1/auth/config` (unauthenticated) → `{ "authorize_url", "client_id" }` (from the
  discovery document) so the client needs only the server URL; servers without OIDC answer 501. A server whose issuer
  has not been resolved since it started answers 503 `idp_unreachable` here and on `/auth/token` and `/auth/refresh`
  until it has (ADR-109) — transient, so the client keeps its session through it.
* **Session claims:** `sub` **is** `users.id` — identity is established once, by the broker at login/refresh, never per
  request. `users.email` and the display name are stamped from UserInfo at login and refresh; the verified email
  (`email_verified`, OIDC Core §5.7), matched case-insensitively against `JITPACK_ADMIN_EMAILS`, drives the declarative
  instance-admin role (FR-23.1) — both directions, so list removal or lost verification revokes at the next
  login/refresh. All endpoints below require `Authorization: Bearer <JWT>`; per-request validation is stateless (no IdP
  round-trip).
* **Deactivated accounts (FR-23.3):** after the subject resolves to a `users` row, a deactivated account is rejected
  with 403 and the distinct error code `account_deactivated` — on every endpoint including the WebSocket dial. JIT
  provisioning never resurrects a deactivated account.

## 3. Hybrid Logical Clock (HLC)

* **Format:** `"{physical_ms:013d}-{counter:04x}-{device_id:8}"`, e.g. `1783862400123-0003-a1b2c3d4`. Lexicographic
  order == causal order.
* **Rules:** On every local mutation the client sets `hlc = max(wall_clock, last_seen_hlc)+tick`. On every pull/push
  response the client advances `last_seen_hlc` to the maximum observed. `device_id` is random per installation and only
  breaks ties.
* **Comparison** is plain string comparison; the server never trusts client wall clocks beyond HLC semantics.
* **The format is validated on push.** Because comparison is lexicographic, a value outside the
  format does not fail to sort — it sorts wherever its bytes fall, and one above `f` (`"~"`, say) outranks every clock
  the protocol can produce, so the field it lands on can never be written again by any device. A clock is a client
  value that decides a correctness question, which invariant 3 says is never trusted: the server refuses a mutation
  whose `hlc` is not exactly what the generator would have written for its own parts, with `malformed_hlc` (§5), and
  the rest of the batch still applies.
* **A clock more than 24 h past the server's now is refused** with `clock_ahead` (§5, C3). A well-formed clock from a
  device whose date is set ahead would otherwise outrank every honest write to that field until the date arrives. The
  client applies the same horizon to what it observes: a remote clock beyond its own now + 24 h is not adopted, so one
  misdated device cannot drag the others' clocks along. After such a refusal the device resets its own generator once
  per drain, so the next change is stamped from the wall clock again without a reload; queued changes keep their stamps,
  and if the date is still wrong nothing changes. The cost: the generator also forgets a remote clock it had observed up
  to 24 h ahead, until it observes it again.
* **A restored queue is observed too.** The generator starts from nothing on each load, so a boot folds in the clock of
  every queued mutation it takes up (§5.1). Otherwise a device whose clock was set back meanwhile would stamp the next
  edit below its own older one, and the older one would win. The 24 h horizon holds here too: a clock set back further
  is not made up for.

## 4. Pull Protocol

### `GET /trips/{tripId}/sync?cursor={seq}&limit={n}&device={id}`

* `cursor`: last `change_log.seq` the client has applied (0 = full snapshot). `limit` default 500.
* `device`: the device id of the client's HLC (8 lowercase hex characters, §3); anything else answers 422
  `validation`. Optional: a pull without it is answered as before but recorded nowhere. With it, the server keeps the
  page's `next_cursor` and the time per device and feed (`pull_positions`), which is what the retention below reads.
* **Response:**

```json
{
  "changes": [
    { "seq": 4711, "table": "trip_items", "id": "…", "deleted": false,
      "row": { "name": "Unterhosen", "quantity": 6, "state": "open", "updated_hlc": "…", "…": "…" } },
    { "seq": 4712, "table": "comments", "id": "…", "deleted": true, "row": null }
  ],
  "next_cursor": 4712,
  "has_more": false
}
```

* **`has_more` is a client obligation, not a hint.** A partition is routinely larger than one
  page — a decade of trips is — and a client that takes the first page and stops holds a fraction of the instance while
  believing itself synced. The client therefore **pulls in a loop until `has_more` is false**, applying each page and
  advancing its cursor before asking for the next, so a feed interrupted halfway keeps what it already took. It stops on
  `next_cursor` failing to advance as well as on `has_more`, because a server that claimed more without moving the
  cursor would otherwise spin the loop for ever. **The rule is named once** — `client/src/sync/pullProtocol.ts`, asked
  by both clients that page: the app's `SyncOutbox.drain` and the command line's `pullPartitionAll`, so the guard
  reaches both. **The request itself is named once too** (C-8): `client/src/sync/partition.ts` takes the partition
  as a parameter — `pullPartition`, `pullPartitionAll`, `pushPartition` — so which feed a call addresses stops being
  carried by the name of the function. **A
  cursor is kept on the device only together with the rows it covers** (ADR-112): server mode caches every row the
  stores take, and each partition's cursor and held rows are saved behind its page's rows on the same write queue — a
  device that remembered how far it had read and not *what* it had read would ask for the changes after that point,
  receive none, and render an empty app. Measured: without the
  loop, an instance of 717 master rows serves a browser only its first 500, and the trips (which sit behind them in
  `change_log`) never arrive; persisting the cursor without the rows turns that into no rows at all. E2E-SYNC-01 holds
  it.
* **A client drains a partition once at a time.** Pushing and pulling one partition is a single
  operation, and a second one started while the first is open is pure cost: the same chunk pushed twice (the server
  memoizes it by `mutation_id`, so it is answered `duplicate` and changes nothing) and the same pages pulled twice —
  with a *paged* pull, the whole partition. A
  client therefore serialises drains **per partition** — the master feed must not make a trip wait behind it — and a
  caller arriving mid-drain waits for a **further** drain rather than for the running one, because a drain sends the
  queue as it stood when it started: handing back the running promise would report a mutation enqueued since then as
  sent while it had never left the device. Callers that arrive during one drain share a single follow-up.

* Rows are **full snapshots** of the current state (not diffs) — pulling the same entity twice is harmless, which keeps
  the client applier trivial: `INSERT OR REPLACE` / `DELETE`.
  * A snapshot carries the table's **syncable columns**, plus `updated_hlc` — and nothing else (`syncableColumns`,
    `internal/store/tables.go`). A generated column such as `trips.duration_days` is in neither direction of the
    protocol. **A client derives such a value from the columns it does receive** rather than reading it off the row —
    `durationDays()` mirrors the schema's own definition — because reading it leaves every pulled trip without one.
  * **`updated_hlc` is the one column that travels without being writable.** §3 has every client advance its clock to
    the highest HLC it has observed, and a pull snapshot is the only place a device meets the clock of a write it did
    not make. Without it, a device whose wall clock lags keeps minting HLCs older than writes it has already seen, and
    loses its own later edits to them. It
    stays off `syncableColumns`, so it is readable and never settable: P-4 says clients do not merge, and a settable row
    clock would let one push backdate another device's write out of existence. **A clock that cannot be parsed is
    ignored, not fatal:** the server stores an HLC verbatim
    and never checks its device id, so one buggy producer can put an unparseable value in a shared feed — and since
    observing is an optimisation for causality rather than a gate on rendering, a throw there would make every *other*
    row of that partition unreachable on every device for as long as the row exists. The client skips such a value and
    logs it.
  * *Full snapshot* is also what a client's **optimistic** row has to be: a store applies a change by replacing the row
    it holds, so an optimistic row built from a partial upsert's fields blanks every column it omits. In Server Mode the
    next pull repairs that; in Local Mode there is no next pull, and the omitted column is gone. `E2E-M22-08` asserts it
    on the one that hurts most — `trips.status`, which decides whether the trip appears on M2 at all.
* Tombstones (`deleted: true`) come from `change_log.deleted`. **The feed is bounded by a daily sweep** (A2, ADR-110),
  run beside the session sweep:
  * A **superseded live entry** goes at once — a later entry of the same entity carries the newer snapshot, and the
    page compaction below already never sent it.
  * A **tombstone** stays until every device seen within the last 90 days has pulled past it: per feed, the sweep purges
    the tombstones at or below the lowest recorded cursor and raises the feed's `purged_through` (`feed_horizons`). A
    feed no recent device pulled keeps every tombstone, since nothing proves its deletes were seen. A superseded
    tombstone is kept until then as well: it is the delete's clock that a late write is merged against (§5).
  * A pull from a cursor **below `purged_through`** answers **410 `cursor_expired`**: that device may have missed a
    purged delete, and a page without it would leave the row on the device for ever. Cursor 0 is always served. The
    client then pulls the feed again from 0, and every row it held before that the replay does not carry is deleted
    locally (`SyncOutbox`, `outbox.spec.ts`). Until the replay has ended the client persists neither its cursor nor
    its held rows, so one cut off by an app kill starts again; a 410 inside a replay starts it again on a later drain,
    and one drain starts at most one replay. A new Server-Mode session holds no rows (see the cursor rule above), so
    its pull from 0 needs no purged tombstone. A device away for longer than the 90 days and holding a row deleted
    meanwhile loses it this way; a device that pushes a write to such a row after the purge recreates it — the
    accepted cost, ADR-110.
  * A pull from a cursor **beyond the feed's head** gets the same 410 `cursor_expired`, and the client replays in the
    same way. The head is the greater of the feed's highest `seq` and its `purged_through`, so a fully purged feed
    still has one; a cursor exactly at it is served. Only a database that went back, such as a restored backup, leaves a
    device ahead. Sequence numbers are reused after a restore, so **the check has a limit**: once the restored server
    has written as far as the device's cursor — the device's own queued edits count, being pushed before it pulls — the
    device can no longer be told apart. It keeps the rows made after the backup and never receives the changes written
    up to its cursor.
  * The first page of a **pull from 0** carries **every entry up to `purged_through`** plus up to `limit` above it, so
    it is not bounded by `limit`, and its `next_cursor` is never below `purged_through` — the next page is not refused.
  * The `mutations` idempotency memo still grows without bound; for a single-household instance that is deliberate.
* **Every foreign-key cascade is tombstoned explicitly.** SQLite deletes child rows inside the
  engine, where no change feed can observe them, so a cascade without tombstones leaves those rows on every other device
  forever. `cascadeChildren` collects the children before the parent is deleted and appends a tombstone for each:
  templates → their positions, position tasks, includes and trip sources; items → tags and dependencies; tags → their
  assignments; series → profile and checklist; **trips → trip_members, trip_template_sources and trip_applied_changes**;
  and, the trip partition's only one, **trip_items → their comments**. A trip's remaining children need no tombstones
  for the opposite reason: `change_log.trip_id` cascades too, so the trip partition's whole feed is deleted with the
  trip, and the master feed is what carries the news. **The client owes the same list.** It has to
  build the cascade itself, not because it renders faster but because in Local Mode nothing else ever will: the
  optimistic change list is what the device persists, and it deletes exactly the keys it names — so a delete naming only
  the parent leaves every child row on the device, where the next start reads them back. It is the delete twin of §4's
  snapshot rule, and it hides the same way: the stores drop their own buckets, so the screen is right while the disk is
  not. `client/src/sync/cascade.ts` derives the same list from each table's `cascadeParents`, carried by the sinks of
  the stores that hold it; `make wire` generates them into `api/tables.ts` (`CASCADE_PARENTS`) from the schema's
  `ON DELETE CASCADE` references between synced tables.
* The server compacts consecutive changes to the same entity within one response (only the latest snapshot is sent).

### `GET /master/sync?cursor={seq}&limit={n}`

Same envelope for the user's master partition. `change_log.trip_id` is NULL for master rows; visibility is filtered per
user (member trips and their rosters, own series; tags, item_tags, items and templates are instance-wide per the FR-1.6
MVP simplification).

`item_dependencies` syncs through the master partition (Addendum 3.20, FR-20.1): rows carry
`{item_id, depends_on_item_id, mode, quantity}` (`quantity` a plain integer) and are
shared like the items they connect — writable and visible to every authenticated user. Deleting an item cascades its
relations (both directions) and tombstones them. A duplicate `(item_id, depends_on_item_id)` pair, a self-reference, or
an unknown endpoint is `rejected` (UNIQUE/CHECK/FK). Cycle prevention is save-time client validation; the client
resolver also tolerates cycles that slip in from another device.

`template_includes` and `template_item_tasks` sync through the master partition (§3.27, FR-27.1/27.7). An include row
carries `{template_id, included_template_id}` and is the reference that makes a Ferien-Vorlage composed rather than
copied; the scope rule (parent a Ferien-Vorlage, child a Gruppe) is enforced in the store so a violation is an ordinary
`rejected` mutation rather than an opaque trigger abort, and a duplicate pair or a self-reference is `rejected` by
UNIQUE/CHECK. Deleting either side cascades and tombstones the row. A task row carries `{template_item_id, task}` — one
row per task rather than a JSON column on `template_items`, because field-level LWW (§6) would treat a blob as one field
and lose concurrent edits. **Ordering is not guaranteed:** a pull can deliver an include before the group it points at,
so the client resolver drops an unresolvable include rather than inventing a phantom group.

`template_tasks` (FR-7.4) sits beside them in the master partition: `{template_id, task}`, one row per task for the
same field-level reason, cascading and tombstoned with its template. Its rows materialise at generation as **trip
todos** — `comments` rows with `is_task=1` and `trip_item_id` null, a shape the trip partition accepts like any other
comment. Neither needs a rule of its own on the server.

`comments.assignee_user_id` (FR-7.5) is an ordinary client-written column of the trip partition — a trip
todo's assignment, the counterpart of `trip_items.packer_user_id`, and like it **not** stamped: invariant 3 governs
`author_id`. Setting it to another member earns that member a `delegation` notification (§ Notifications).
`shopping_entries.assignee_user_id` (FR-30.12) is the same column on a shopping entry — who is to buy it — with the
same rules: client-written, not stamped, a `delegation` to another member, and the recipient of its `shopping_due`.

`comments.phase` (FR-7.7) is the client's statement about when a task is due — `before`, `during`, or NULL
for a task written before the column existed. `template_tasks.phase` is the same value on the Vorlage's side, carried
into the trip at generation. Both are nullable and free of a CHECK, like everything else on these tables: a constraint
that can refuse a single-field mutation loses the user's choice (ADR-022). `resolved_at`/`resolved_by_user_id` beside
them are the resolution's record and are **stamped** — see §5.

`comments.due_date` (FR-7.11) is the day a task is due, `YYYY-MM-DD`, or NULL for none — a calendar day
with no time and no zone, so it reads the same wherever it is read. The client's to choose, one field, nullable and
free of a CHECK for the reason above; an explicit `null` takes the date off. The server only reads it, for the daily
reminder (§8, kind `task_due`). `shopping_entries.due_date` (FR-30.10) is the same field on a shopping entry, read by
the same run for kind `shopping_due`. `comments.due_time` (FR-7.18) is the time of day on that day the task's reminder
comes, `HH:MM`, read on the server's clock, or NULL for the daily time; the client writes it only beside a day and
clears it with the day. A shopping entry has none.

`trip_items.carried_over_at` and `shopping_entries.carried_over_at` (FR-7.16) are the moment finishing the packing
carried the row from *before departure* to *at the destination*, an RFC 3339 timestamp, or NULL. Client-written, not
stamped, and written in the same mutation as the row's move; the close's undo writes `null` beside moving it back.
The server only stores it: the client reads it to file the row under its own heading. A client that predates the
column neither sends nor reads it, and the row files as it always did.

`shopping_entries.position`, `comments.position` and `shopping_position` on `trip_items` and `excursion_items`
(FR-30.13, FR-7.17, ADR-083) are a row's hand-set place inside its group — an integer compared only within one group,
or NULL for never placed. Client-written, one field per mutation, no CHECK and no UNIQUE: a move renumbers its group
and two devices may briefly hold equal places, which the reader breaks by its own order. The server only stores them.

`excursions`, `excursion_travelers` and `excursion_items` (FR-31, ADR-077) are three more trip-partition tables, all
client-written and none stamped. An excursion's `starts_on`/`ends_on` are calendar days like `due_date`, nullable and
free of a CHECK that orders them; a reader takes a reversed pair as its min and max. Deleting an excursion cascades to
its `excursion_travelers` and `excursion_items`, and deleting a traveller cascades to their rows in both — each
tombstoned like any cascade. `excursion_items.trip_item_id` is the one reference that **clears instead of cascading**
(`ON DELETE SET NULL`): the server clears it inside the engine and writes **no change** for it, so another device keeps
the old id until the line is next written, and a client reads a link to a row it does not hold as no link. The
excursion's own reminder is kind `excursion_due` (§8), read off `starts_on`.

`ideas`, `idea_votes` and `idea_comments` (§3.29, ADR-078) are the planner's three trip-partition tables, routed on the
client to the planner module's own store. `ideas.author_id` and `idea_comments.author_id` are **stamped on the insert**
like `comments.author_id`, and `idea_votes.user_id` like `note_acks.user_id`: stripped from every op and given back to
the insert alone, as the pusher. **A vote is its voter's**: any op on an existing `idea_votes` row pushed by somebody
else is refused as `not_authorized`, and a second row for the same idea and account by the `UNIQUE (idea_id, user_id)`
constraint; a withdrawn vote is `vote: null`, never a delete. `ideas.link` is refused by a CHECK unless it starts with
`http://` or `https://`, `ideas.tag` unless it is one of FR-29.10's keys, `ideas.state` unless one of `idea`,
`shortlisted`, `done`, `dropped`. **A discussion entry's words are its author's**: a mutation touching `body` or
`edited_at` of an existing `idea_comments` row pushed by anyone else is refused as `not_authorized`; a delete stays
everybody's, as a note's. Deleting an idea cascades to its votes, discussion, pictures and tracks, tombstoned like any
cascade. `created_at` on both is the client's clock, like a comment's. `ideas.planned_on` (`YYYY-MM-DD`) and
`planned_at` (`HH:MM`) are the day an idea is planned on and when (FR-29.14); neither is checked against the trip's
dates or the other, since each merges alone.

`day_entries` (FR-29.15) is the day plan's own entry — `kind`, `on_date`, `at_time`, `title`, `note` — in the trip
partition, changed by any member; `author_id` is stamped by the server on the insert, like an idea's. A `connection`
(FR-29.18, ADR-086) carries `legs`, a JSON array written whole — never merged leg by leg — and the `link` it was read
from (http(s) only); the activity log leaves `legs` out. An entry is a connection while it has `legs`: a client writes
`kind` with them, `connection` when it adds them and `note` when it takes them off, and shows a row by its `legs`. A leg
is `from`, `to`, `dep`, `arr`, `line` and, where the search or a link knew them, the optional `mode` (`train`, `bus`,
`boat`), `fromAt` and `toAt` (`[lat, lon]`) and `via` (the `[lat, lon]` of the stops passed); the server stores the
array as sent. A connection may name the excursion it belongs to in `excursion_id` — kept only on an excursion of the
same trip, dropped when that excursion is gone, refused when it is another trip's — and in `excursion_role` which way it
is there, `out` or `back` (any other value is refused by the schema); both merge field by field like every other column,
so two devices filling one way apart both keep a row.

`day_entry_travelers` (FR-29.15) names one traveller an entry is for — `day_entry_id`, `traveler_id` — a row per person,
as `excursion_travelers` keeps an excursion's, so two devices naming different people both keep theirs. No rows means
every traveller. Both the entry and the traveller must be the trip's own, or the push is refused
(`constraint_violated`). Deleting the entry, or the traveller, cascades to the row, each tombstoned.

`meals` (§3.33) is a meal of the meal plan — `on_date`, `slot` (`breakfast`, `lunch`, `snack`, `dinner`), `title`,
`kind` (`cook`, `out`), `at_time`, `note`, `place`, `cook_user_id` (the client's to set, like an assignee) — in the trip
partition; a slot is no uniqueness rule, so two devices planning one dinner both keep theirs. A picnic names the
excursion it is taken on in `excursion_id` — `day_entries`' rule: kept on the trip's own, dropped when gone, refused
when another trip's — and `excursion_packed_at` when it went into the rucksack. `meal_ingredients` (FR-33.2) hang off
their meal (`meal_id`, refused unless it names a meal of the same trip) — `name`, `amount` (free text), `list`
(`buy_before`, `buy_local`), `position`, `shopping_position`, `fresh` (FR-33.13: `1`, `0` or `null` for never set) —
and carry `shopping_entries`' purchase record: `bought`,
`bought_at` the tap's, `bought_by_user_id` stamped by the server from the pusher and cleared with the purchase.
Deleting a meal tombstones its ingredients on the trip's feed.

`idea_images` (FR-29.5, ADR-081) names one picture on an idea — `idea_id`, `image_hash`, `position` — and is **created
only by the upload** (`PUT /trips/{id}/ideas/{ideaID}/images/{imageID}`, §8), which writes the row and its bytes in one
transaction and logs the row on the trip's feed with a fresh server HLC. A push may **change `position` or delete the
row**; an insert, or any other field, is refused as `not_authorized`, since it would name bytes the server does not
hold. The bytes live in `idea_image_bytes`, outside the envelope, and go with their row. Local Mode writes the row
through its own change funnel, with a client-computed hash.

`idea_tracks` (FR-29.17, ADR-085) is one GPX track on an idea: `name`, `file_name`, `kind` (`hike`, `bike`),
`with_kid`, `pause_min`, `position`, the figures the uploading device read (`distance_m`, `ascent_m`, `descent_m`,
`max_ele_m`, `point_count`, the heights NULL for a file without them) and `line`, the track thinned to at most 800
points as a polyline string (precision 5). Like a picture it is **created only by the upload** (`PUT
/trips/{id}/ideas/{ideaID}/tracks/{trackID}`, §8), which writes the row and its file in one transaction and logs the
row with a fresh server HLC. A push may **change `name`, `kind`, `with_kid`, `pause_min` or `position`, or delete the
row**; an insert, or any other field, is refused as `not_authorized`. The file lives in `idea_track_gpx`, outside the
envelope. Local Mode writes the row through its own change funnel.

`excursion_tracks` (FR-31.15, ADR-089) is one GPX track on an excursion — `idea_tracks` column for column, with
`excursion_id` where that has `idea_id`, created by its own upload (`PUT
/trips/{id}/excursions/{excursionID}/tracks/{trackID}`, §8) and held by the same push rule. Its file lives in
`excursion_track_gpx`. An excursion's delete tombstones its tracks.

`comments.parent_id`, `title` and `edited_at` (FR-7.13) make a trip note a thread. `parent_id` names the
thread's first note on a reply and is **written once**: the server drops it from every op on a row that already exists,
and refuses an insert (`constraint_violated`) whose parent is itself a reply, is an item's comment or a task, belongs to
another trip or does not exist — and a reply that is a task or names a packing row. Deleting a first note cascades to
its replies and every tick on them, tombstoned like any cascade. `title` is kept on a first note and dropped from a
reply. `edited_at` is the client's clock, like `resolved_at`. **A note's words are its author's:** a mutation touching
`body`, `title` or `edited_at` of an existing note (trip-level, not a task) pushed by anyone else is refused as
`not_authorized`; a task's stay everybody's. `note_acks.seen_through` is the client's statement of how far a tick
reached — the stamp of the thread's newest entry — and is read only by clients.

`comments.excursion_id` (FR-7.15) names the excursion a thread is about, or NULL. It is kept on a first note only —
dropped from a reply and from any row that is not a trip note — and is **its author's** like the words: a mutation
touching it on an existing note pushed by anyone else is refused as `not_authorized`. An excursion of another trip is
refused (`constraint_violated`); one that does not exist (deleted on another device before the note arrived) drops the
field and the rest of the mutation is applied, so a race costs the link and never the note. Deleting an excursion
clears the column (`ON DELETE SET NULL`) inside the engine and writes **no change**, like
`excursion_items.trip_item_id`: a client reads a link to an excursion it does not hold as no link.

`comments.anchor_kind` (`idea` or `trip_start`) and `anchor_lead_days` (ADR-108) make a task's due day a lead before
an anchor: both are pushed together and the day is derived, never stored. The retired `lead_days` and
`start_lead_days` are no longer in the push whitelist.

`idea_id` on `excursions`, `comments` and `shopping_entries` (FR-29.13) names the idea a result was made from, or NULL
— any member may set it, since it says where a row came from rather than who said what. An idea of another trip is
refused (`constraint_violated`); one that does not exist drops the field and applies the rest, FR-7.15's rule. Deleting
the idea clears the column inside the engine and writes **no change**, so a client reads a link to an idea it does not
hold as no link; deleting a result touches the idea not at all.

`task_tags` (FR-7.8, ADR-072) joins the master partition: `{name, sort_order, icon}`, instance-wide like
`tags`, and a separate vocabulary from it on purpose — a task is filed by what it is *about*, an item by what it *is*,
and the two never appear in one picker. `comments.task_tag_id` names one of its rows, which makes it a trip-partition
row pointing at a master-partition one, as `trip_items.source_item_id` already does. It is the client's to choose and
is **not** stamped: invariant 3 is about identity claims, and a tag is not one. An explicit `null` takes the tag off
and is a value rather than an omission, since a field that is not sent is a field that does not merge.

**Deleting a task tag unassigns it and keeps the tasks** — `ON DELETE SET NULL`, where `item_tags` cascades; there the
row *is* the assignment, here the row is the task. That unassignment happens inside SQLite, where the trip partition's
change feed cannot see it, so **no tombstone and no update travel** and a device that never saw the delete keeps the
old id. The client therefore reads a task whose tag it has no row for as untagged rather than trusting the column —
the same rule that covers the ordinary case of the two feeds arriving out of order.

`items.icon` and `templates.icon` (§3.28, FR-28.1/28.8/28.9 — **built**, ADR-021) are ordinary synced columns
carrying one emoji, resolved by field-level LWW like `name`. They are deliberately **not** given the `image_hash`
treatment beside them: that split exists because BLOBs bloat every pull envelope (ADR-002), and a mark is a handful of
bytes. The server validates a length cap only (`capMark`, mirrored by a CHECK on both tables) and otherwise treats the
value as opaque text — it does not try to decide whether a string "is an emoji", since Unicode grows every year and such
a check would reject next year's valid input on a purely cosmetic field. A trip row carries no mark of its own
(FR-28.7): the client resolves it through `trip_items.source_item_id`, so no trip partition changes.

`items.retired_at` and `templates.retired_at` (§3.24, FR-24.3 — **built**, ADR-032) are ordinary synced
columns carrying FR-24.3's lifecycle marker: NULL while the row is active, an RFC3339 stamp once a delete retired it.
They resolve by field-level LWW like `name`, and **they change nothing about what a pull carries** — `masterVisible`
does not consult them and no query filters on them. That is the point: the marker is a display rule the *client*
applies, so a retired row keeps arriving on every device, keeps resolving inside the groups that hold it, and keeps
answering FR-8/FR-14 analytics and FR-9.2 attributions. The column has no `NOT NULL` and no `CHECK` deliberately — a
constraint able to refuse a single-field mutation would lose the user's decision, because a rejected mutation is one the
outbox drops. `UNIQUE (name)` on both tables is a **partial** unique index over `retired_at IS NULL`, so a retired row
stops holding the name it was created with. **Restoring is the same column set back to NULL** — an ordinary upsert, no
special op (M23) — and it is the one write that partial index can refuse: if an active row took the freed
name meanwhile, the restore is `rejected` with `constraint_violated`, the row stays retired and ADR-031's re-log repairs
the pusher. The client refuses it first, over the master partition it holds in full, and offers a replacement name
written in the *same* mutation as the cleared marker (ADR-034), so that rejection is a backstop rather than a path
anyone travels.

`trip_members` syncs through the master partition (FR-4.5/4.7): rows carry `{trip_id, user_id,
role}`, are managed only by Owner/Admin, never carry `role: "owner"` from a client (the creator's server-created row is
the only Owner and is immutable — no demotion, no removal), and a duplicate `(trip_id, user_id)` insert is `rejected`.
Two server-side feed guarantees make late sharing work: (a) creating a trip also logs the auto-created owner membership
row, and (b) applying a membership grant re-logs the `trips` row, because the new member's pull cursor is already past
the trip's original change_log entry. Removal delivers a plain tombstone; the removed member's device keeps its local
copy until it discards it (lazy, same semantics as trip deletes).

## 5. Push Protocol

### `POST /trips/{tripId}/sync` (and `POST /master/sync`)

```json
{
  "client_hlc": "1783862400123-0003-a1b2c3d4",
  "mutations": [
    { "mutation_id": "uuid-1", "op": "upsert", "table": "trip_items", "id": "…",
      "fields": { "packed_count": 3, "state": "partial" }, "hlc": "1783862399888-0001-a1b2c3d4" },
    { "mutation_id": "uuid-2", "op": "insert", "table": "comments", "id": "…",
      "fields": { "trip_item_id": "…", "body": "Ventil prüfen", "is_task": 1, "task_state": "open" },
      "hlc": "…" },
    { "mutation_id": "uuid-3", "op": "delete", "table": "containers", "id": "…", "hlc": "…" }
  ]
}
```

* Mutations are applied **in order, atomically per mutation** (not per batch): a rejected mutation does not roll back
  earlier ones.
* **Server-stamped fields.** Before merging, the server overwrites the actor columns from the authenticated pusher, so a
  client value is never trusted (`serverOwned`). Comment `author_id` is stamped on **insert** and **stripped from every
  other op**: authorship is decided once, when the comment comes into being, and re-stamping a
  later op would be the opposite forgery — flagging a foreign comment as an FR-7.2 task is an `upsert`, and would
  transfer its authorship. An `upsert` that would *create* a comment therefore carries no author, meets the `NOT NULL`
  column and comes back as an ordinary `rejected` mutation rather than attributed to whoever pushed it. On `trip_items`,
  the two claim columns `packing_now_by`/`packing_now_at` (FR-5.3) and the two record columns
  `packed_by_user_id`/`packed_at` (FR-25.17/FR-25.19) are **stripped from every mutation first** and written back only
  by the `state` the mutation carries: `packing_now` names the pusher as the G-3 claim holder and clears the record,
  `packed` records the pusher as the packer and clears the claim, and **every** other state — `open`, `partial`,
  `skipped` — clears both. A mutation carrying no `state` at all therefore changes neither, which is the point of the
  strip: without it a push that touches no state could name any claim holder it liked, and the FR-5.7 takeover and M4's
  row read that holder as authoritative. Ending a claim is the server's job for the same reason starting one is — a
  released claim may not depend on the client sending `packing_now_by: null`. The FR-5.7 **takeover** does not travel
  this path at all: it has its own endpoint (§8) and is stamped there. `packer_user_id` is *not* stamped: since FR-25.19
  it carries the assignment, which is the client's to choose. **The purchase record (FR-30.4)** follows the same rule on
  `trip_items` and `shopping_entries`: `bought_by_user_id`/`bought_at` are stripped from every mutation and written back
  only by the field the purchase is — `bought_from` on a trip item, `bought` on an entry. A purchase names the pusher
  and keeps the client's tap time (an unreadable one is replaced by the server's clock, as for `packed_at`); taking it
  back clears both. A mutation that touches neither field carries **no** record, not even a null, since a null would
  erase a purchase another device already recorded. `trips.year` is `NOT NULL` — a `trips` insert without it is rejected
  rather than defaulted, because a trip with no year cannot be placed in time (FR-2.1b); `end_date` is nullable. **The
  task's resolution record (FR-7.7)** follows the purchase's rule on `comments`: `resolved_by_user_id`/ `resolved_at`
  are stripped from every mutation and written back only by the `task_state` the mutation carries — `resolved` names the
  pusher and keeps the client's tap time, any other state clears both, and a mutation touching no state carries no
  record at all. `phase` and `task_tag_id` are left untouched beside them: when a task is due and what it is about are
  the user's statements, not claims about who anyone is. `trip_items.packed_at` is the same record's *when* (FR-25.17)
  and follows it exactly — written with the record, cleared with it, stripped from every mutation first — with one
  deliberate difference: a **client-supplied RFC 3339 value is kept**, because packing happens offline and the push can
  land days after the tap. A clock is not an identity claim, so invariant 3 does not reach it; an unparseable value is
  replaced by the server's own time rather than stored. `packing_now_at` follows the claim on exactly those terms.
* **Response** per mutation, under the key **`outcome`**: `applied` | `merged` (some fields lost per conflict rules,
  `conflicts[]` lists them) | `duplicate` (mutation_id seen before, recorded result returned) | `rejected`
  (validation/permission, with `error`). A `duplicate` names what the first push came to in `recorded` (`applied` |
  `merged` | `rejected`), with that push's `conflicts[]` or `error`. The outcome itself stays `duplicate`, the word a
  client older than `recorded` knows. A refusal memoized before the server stored reasons (migration 036) comes
  without `error`. The envelope, written out because naming only the *values* lets a client read
  a key the server never sends:

```json
{
  "results": [
    { "mutation_id": "uuid-1", "outcome": "applied" },
    { "mutation_id": "uuid-2", "outcome": "merged",
      "conflicts": [ { "field": "quantity", "losing_value": 9, "winning_value": 5 } ] },
    { "mutation_id": "uuid-3", "outcome": "rejected",
      "error": "column not syncable: trip_items.nope" },
    { "mutation_id": "uuid-4", "outcome": "duplicate",
      "error": "constraint_violated", "recorded": "rejected" }
  ],
  "pull_hint": { "next_cursor": 4712 }
}
```

  **`merged` is an outcome the client has to act on, not a quieter `applied`.** The mutation *did* apply, so it leaves
  the queue like any other — but `conflicts[]` names fields of this device's change that the server dropped. The client
  counts them per push and reports one signal per
  push (never per conflict — a reconnect drains a whole queue), which G-2 turns into a toast leading to the partition's
  conflict log and a standing line in its detail sheet. The count is this session's; the durable record is the log.

  `internal/api/testdata/push_response.json` holds exactly this document, and both sides are tested against that file
  rather than against their own idea of it (`TestPushResponse_MatchesTheSharedWireFixture` and
  `client/src/composables/__tests__/pushContract.spec.ts`).
* **A `rejected` mutation names its reason.** Per P-5 any outcome is an acknowledgement, so the client's outbox drops
  the mutation; a bare `rejected` would leave the user's change gone, their screen still showing it as done, and
  nothing anywhere able to say why. Every *store-side* refusal — an authorization denial, a mutation aimed outside its
  partition, a structural template rule, a constraint, a delete other rows still depend on — therefore carries one of a
  **closed vocabulary**, declared once as `store.RejectReason` and sent verbatim in `error`:

  | value | means |
  |---|---|
  | `not_authorized` | a rule about the person (FR-4.5/4.7): they may not touch this row |
  | `out_of_scope` | the mutation named a trip other than the endpoint's (P-3) |
  | `still_referenced` | a delete other rows still depend on — see the bullet below |
  | `template_scope` | the FR-27.1 two-level rule, or an FR-27.6 scope switch that would break it |
  | `constraint_violated` | the schema itself refused: a foreign key, a `UNIQUE`, a `CHECK` |
  | `malformed_hlc` | the mutation's clock is outside the §3 format, so it cannot be ordered — a client bug |
  | `clock_ahead` | the mutation's clock lies more than 24 h past the server's — the device's date is wrong (§3) |
  | `row_deleted` | the row is gone and the delete is newer than this write — see the bullet below |

  It is a vocabulary rather than a sentence because the sentence belongs to whoever renders it, in a language the server
  does not know. Values outside the set — the validation errors, or an older server saying nothing — are diagnostics,
  and the client deliberately does not render them as copy. G-2's detail sheet names the most recent refusal beside the
  parked count.
* **A refusal repairs the row it refused** (ADR-031). Naming the reason is half the answer; the other half is that the
  device stops showing what was refused. The server appends a `change_log` entry for the refused entity, so the pull the
  same drain makes next carries the row and replaces the optimistic copy — the repair travels the one read path (P-1),
  like every other change. **`deleted` on that entry is read from the server's own row, never from the mutation's op**:
  a refused delete or update re-delivers the snapshot, and a refused *insert* — for which there is no server row —
  delivers a tombstone that drops the phantom. A refused **delete** re-logs the rows its cascade would have taken as
  well, because a client mirrors that cascade optimistically and would otherwise get the parent back with none of its
  children. A delete that is not refused but loses to a newer write is repaired the same way (§6).
  The same holds for a mutation refused **before the store**: `malformed_hlc`, `clock_ahead`, a mark over its
  cap, an unknown column. Such a repair states no new delete, so its tombstone outranks no write the row's real
  history lets through: it repeats the clock of the newest tombstone the feed has for that id, and carries an empty
  clock where the row was never deleted. An unknown table repairs nothing. The entries land in the shared feed, so
  devices that did nothing pull rows that did not change; that is the accepted cost of not opening a second read path.
  Two limits are deliberate:
  * **`out_of_scope` re-logs nothing**, and neither does a refusal before the store of a row the pusher may not see.
    The row belongs to another trip, and an entry for it under this one would hand the pusher the foreign snapshot on
    the next pull — the exact leak P-3 exists to prevent. The client repairs an `out_of_scope` itself, by dropping the
    row: a row a partition may not touch is a row it must not keep.
  * **A master row the pusher may not see is not delivered**, because `masterVisible` filters the repair exactly as it
    filters any other master change. Their optimistic row survives until the entity becomes visible to them; the refusal
    is still announced.

  A replay repairs nothing further: the memo answers it `duplicate` before the store is reached (P-5), so a boot replay
  of a parked mutation does not append a repair per attempt. A refusal before the store has no memo: sending such a
  change again is judged afresh, and refused and repaired again only while the cause stands.
* **A delete the data still depends on is refused, not cascaded** — for every entity except the two FR-24.3 governs.
  The deliberately restricting references carry no `ON DELETE` clause on purpose: FR-9.2 has an
  archived trip keep naming the Vorlage its rows came from, and the same holds for a master item a template position or
  a trip item names, a series a trip names, and a traveler or container a trip item names. The refusal is asked for
  before the delete is attempted (the driver's constraint message is not a contract to branch on), and it is the
  conservative half of a tradeoff: `ON DELETE SET NULL` would silently strip provenance from finished trips, and
  cascading across the partition boundary would need one master mutation to write tombstones into N trip partitions. For
  a **series, traveler or container** the answer is still `still_referenced` and the row is untouched.
* **For `items` and `templates`, that same check decides rather than declines** (FR-24.3, built). A
  delete of a referenced master item or Vorlage is answered **`applied`**: the server writes `retired_at` instead of
  removing the row, appends an ordinary (non-tombstone) master change-log entry for it, and — because the pushing device
  already mirrored the delete's cascade optimistically — re-logs every child that cascade would have taken, alive,
  exactly as ADR-031's repair does for a refusal. A delete of an *un*referenced one is a physical delete. The client
  cannot always predict which it will get (it holds only the trip partitions it has opened), and does not need to: the
  pull carries the truth. **Whether the permissive behaviour is wanted for the other entities too is an open product
  decision**, not a defect.
* **A write older than the delete does not bring the row back.** A delete removes the row itself, so the entity's only
  remaining trace is its `change_log` tombstone — and a write made before the delete, pushed after it by a device that
  was offline meanwhile, arrives at an id the server holds nothing for. That is the same state a genuinely new row
  arrives in; merged as one, it would re-create the row with the values it had before somebody deleted it and carry the
  resurrection to every other device. The tombstone is therefore read where the row is missing, and **a write must be
  strictly newer than it to create the row again** — the same direction the delete branch decides in (`m.hlc >
  row.updated_hlc`), so the two cannot disagree. Older is `rejected` with `row_deleted`, and ADR-031's repair applies
  with nothing changed: there is no server row, so the re-log is a tombstone, and the phantom leaves the pushing device
  on its next pull. Strictly newer still applies, which is what keeps the two paths that legitimately re-create a
  deleted id working — the client's undo and FR-24.3's restore both re-insert the row they removed, under the same id,
  with a fresh clock. The word `row_deleted` is deliberately the one §6.1's revert endpoint answers with: one meaning,
  one spelling. The cost is a lookup in the feed's log for every write that finds no row, which is every insert, and it
  is unindexed — affordable because the feed carrying the burst (a trip creation's a hundred `trip_items`) is the one
  `idx_change_log_trip` already bounds, while the master feed that scales sees single-digit inserts per action.
  Measured, weighed and given a numeric revisit trigger in ADR-052.
* **A constraint the database refuses is `rejected`, never a 5xx.** A foreign key whose target another device deleted, a
  quantity merged below what is already packed, a partial upsert whose row is gone: the statement fails, the transaction
  survives, and the mutation is answered as the refusal it is. Returning an error instead would make the whole batch a
  500 — and per §5.1 a 5xx is the one answer the client keeps retrying, so the bad row would sit at the head of its
  queue and hold every mutation behind it for that partition indefinitely.
* After processing, the response includes `pull_hint: {next_cursor}` so the client immediately pulls its own (possibly
  merged) canonical state — closing the loop through the single read path (P-1). **It is a signal that a pull is worth
  making, never the cursor to make it from.** Its value is the highest `seq` *this push* wrote, which is later than
  anything another device wrote while this one was away; since a pull cursor is an exclusive lower bound (§4) and only
  ever moves forward, adopting the hint steps over that whole session and never offers it again — silently, the client
  having no way to learn what it skipped. **The client pulls from the last `next_cursor` a *pull* returned**, and 0
  until one has. `E2E-FLOW-10` asserts it on the wire.

### 5.1 The client-side outbox is durable (B2, NFR-4.1)

The queue of unpushed mutations lives in IndexedDB (`jitpack-outbox`, one
record per mutation), not in the page. These rules follow, and they are the
client's half of this protocol rather than a server change — the envelope is
untouched:

* **A mutation is written before it is pushed and removed when it is
  acknowledged.** `applied` and `merged` are acknowledgements. `duplicate` is
  one where its recorded outcome is, see the next point.
* **The queue is sent in its order.** A drain pushes the mutations queued when it started, in batches (§9); what is
  queued meanwhile goes with the next drain, never ahead of an older one it may refer to.
* **A mutation the device refused to store is not reported as saved.** It stays in memory and is still pushed, but
  until it is answered or stored G-2 does not call the queue saved on this device, whatever else was stored after it.
* **`duplicate` counts as its `recorded` outcome (§5).** One recorded `applied` or `merged` is done, whatever the row
  holds by now; one recorded `rejected` is treated as if the refusal had only now been heard, reason included.
* **An older server's `duplicate` does not say what the first push did.** Without `recorded`, the
  answer does not tell a refusal from an applied change. One with
  `conflicts` was merged. Any other stays queued until the pull of the same
  drain and counts as applied where the server's rows show it: the row carries
  the change's HLC, or every value the change set that no later change of this
  device replaced; for a delete, the row is gone or retired (FR-24.3). A change this
  device later undid, by a delete or by making the row again, needs no such proof.
  Neither does the insert of a row that is there: only this device made that id, so the
  insert was taken, whatever others have written to the row since.
  Otherwise the change may have been refused, and it is parked with the
  client's own reason `unconfirmed`. That includes an edit that was applied
  and then overwritten by another device, which the client cannot tell apart.
  Two refusals go unnoticed against such a server: that of an edit whose row has a later delete queued, also where
  that delete is refused afterwards, and an `out_of_scope` delete of a row the trip never held.
* **A boot replays what is left, before the first pull.** Replaying is safe
  because of the `mutation_id` memo in P-5 — the second push returns
  `duplicate` and appends nothing to the change log — and because a mutation
  carries absolute field values rather than deltas. The `mutation_id` is
  minted once, at enqueue time, and stored with the mutation: a replay that
  re-minted it would be a second write, not a retry. Replaying *before* the
  pull is what keeps a local change that never left the device from being
  silently overwritten by the server's older copy of the same row.
* **A queue that could not be read is not an empty one.** Where the boot's
  reading fails, the device remembers it: G-2 says that it is unknown whether
  everything was sent, and never *synced*. The queue is read again, and sent
  before anything is pulled, whenever the app catches up — it comes back into
  view or online, or its socket reconnects — and on no timer. What this session
  queued meanwhile goes after the older changes and is not taken twice.
* **A queued mutation belongs to the account that made it (C2).** Each record
  is stamped with the instance origin and the access token's `sub` it was
  written under. A boot replays only its own account's records; one stamped
  for another account or another instance is parked with the client's own
  reason `other_account`, never pushed, because the server stamps the actor
  from the token that pushes it. **A login can change under an open page** (in
  another tab), so the stamp is compared again before every push, and once more
  when the request's token is known, the retry after a 401 included: a change of
  the account that left is parked in the same way, and the request is not sent.
  The `sub` of that token is compared too: where only it is another account's, the
  request is not sent and the changes stay queued for the next drain. A token refresh whose
  login changed while it was out hands out the new login's token and stores nothing.
  **A page left open as one account restarts once another account's login is stored** (by another tab): it reloads as
  the new account on the browser's `storage` event for the session, and, where that event comes late, on its first
  request that would carry the new token; the reload waits until its queue is written to the device. Where the device
  refuses to store a queued change, the page does not reload, since the change exists only there: it stays as it is,
  G-2 says that the change is not saved, and at every later request or session event the page writes the refused
  changes again, in the queue's order, and reloads once all are stored (a parked change sent again counts as stored by
  its parked record). If its own account signs in again first, it
  goes on as before and sends them. Until the reload it sends
  no request with a token of an account other than the one it started under, stamps every change made on it with that
  account (so the change is never queued as the new one's, and is set aside as `other_account` like any other until its
  account signs in again), and the row cache (ADR-112) writes a row or a cursor only inside a transaction that finds the
  cache still stamped with the page's own owner; a page whose account changed before it read the cache does not claim
  it. A token refresh, the same account signing in again and a sign-out are no change; a page that started without a
  session (the login screen, Single-User) has no account to change, and Local Mode no session at all.
  While nobody is logged in the queue is left
  as it is, so the boot on the login screen parks nothing. An unstamped record
  (written before the stamp existed) is replayed as before. A record written
  with no session (`sub` null) is another account's once one logs in — the
  same person's edits from a lapsed session are parked too, kept and named in
  G-2 rather than pushed under an identity nobody checked. The origin (with
  any subpath) is compared in one spelling (lower-case host, no default port,
  no trailing slash), so two spellings of one instance never park each other's changes;
  an empty origin (the client served by the instance itself) is a value like
  any other.
* **A trip mutation is confined to the trip in its URL.** Authorization
  checks membership for that trip and nothing else, while every statement
  addresses its row by primary key — so the endpoint has to establish that
  the row is the trip's own, or the partition reaches into every other trip.
  A mutation is `rejected` when the row it names already belongs to another
  trip, when its own fields name another trip (both an injected insert and a
  row moved out of its trip), and when it would create a row without naming
  any trip at all. A delete of a row that no longer exists stays accepted:
  that is the ordinary idempotent retry, and it writes nothing. Without the
  rule the damage is not only a write — the `change_log` entry lands under
  the *pusher's* trip, so the next pull hands them the foreign row's whole
  snapshot while the trip that owns it is never told anything changed.
* **A refusal is repaired, and the repair is not a retry.** The mutation is
  gone for good — see the bullet below — and what comes back is the row, not
  the change. Most of it arrives through the ordinary pull, because the
  server re-logged the entity (§5); the exception is `out_of_scope`, where
  the client drops the row on its own. Either way the change is *undone*
  under the user's hands, so the client says so: one toast per drain, at its end, naming
  how many changes were refused and, where it has a sentence for the reason,
  why. G-2's sheet keeps the standing record.
* **A refused row does not take with it what only names it.** A row made offline can name another one made offline: a
  trip its new series, a trip row its new item. When the insert of the named row is refused, the server refuses the
  second row too, and then every row that hangs on that one. The device therefore does not park a change that was
  refused for such a reference and can do without it: it sends the change again in the same drain, before the next
  batch. An insert goes with the column empty; an edit goes without the column, so the server's value stands. Which
  references may be empty comes from the schema: the nullable ones no delete cascades through (`OPTIONAL_PARENTS`,
  `make wire`). What was refused only because it hangs on a row sent again (a member, a preparation, a later edit) goes
  again as it was. These details carry it:
  * It gets a new `mutation_id`, because the refusal is recorded under the old one. A row that is created again also
    gets a new HLC, since its refusal left a tombstone with the old one and §6 refuses an insert that is not newer. It
    is the very next clock after this device's own refused changes of the row (the device half counted up by one), and
    a later queued change of the row moves behind it only where it would lose otherwise.
  * **A row that is already there is not sent again.** The device learns that from the pull, and what others have
    written to the row stands. Where it cannot know, after a lost answer or a row deleted meanwhile, the clock decides:
    whoever has seen the row writes and deletes with a newer one and wins. Only a change this device itself made later
    than the delete, and that was refused because the row was gone, can bring the row back, as §5 has it for every
    write newer than a delete.
  * The change is replaced in its place in the stored queue in one transaction, so a closed app loses neither it nor its
    order. The refused rows are known from the parked inserts, so this also holds for a change sent in a later batch or
    session. A push whose answer was lost is answered `duplicate` with the refusal, and handled like a refusal heard at
    once. An older server does not name it: the pull then shows that the rows are missing, and
    the same drain sends them again. What was changed on such a row since then is refused before that pull, so the device
    decides about it only after the pull: it follows the row if that is sent again, and is parked if the row is there.
    The reason the server gave stays on the queued record meanwhile, so a pull that fails, or a closed app, does not
    turn it into `unconfirmed`.
  * A change is sent again only while another reference can be dropped, and otherwise once. A row that was refused for a
    reason of its own is parked as before, and one deleted later in the queue is not sent again.
  * **The person is told once the server has taken the changed row, not before.** The toast at the end of the drain names
    what was refused and undone, how many entries were saved without a link, or both; a drain that only did the latter
    (the item was refused with the master feed, the trip row goes with the trip) says only that. The mark that a change
    lost a link stays on its queued or parked record until the server takes it, so a lost connection or a closed app
    delays the message and does not drop it. A change parked as `unconfirmed` is not counted as refused: G-2 lists it.
* **A refusal is parked, never retried by itself.** A mutation answered `rejected`, and
  a whole batch refused with a 4xx that carries the server's error envelope
  (`error.code`) and that a retry cannot fix (anything but 401/408/425/429), is
  moved out of the queue and kept on the device with the server's own reason.
  Keeping it queued would take every mutation behind it hostage — the whole
  partition would stop syncing because of one bad row. A network failure, a 5xx
  and **a 4xx without that envelope** are *not* refusals: they come from the
  server failing or from something in front of it (a proxy whose backend is
  stopped answers 404 with HTML), so the batch stays queued and the drain fails
  as in an outage (ADR-059). A drain that fails in its push does not pull, and a
  trip's drain waits for the master queue: while a master push is refused this
  way, no trip pushes or pulls; a trip push refused this way holds that trip only.
  G-2 states how many are parked and lists them.
* **The device can send a parked change again, or discard it** — only when the
  person asks. A change parked as `malformed_hlc`, `clock_ahead` or
  `other_account`, or by the refusal of its whole batch, keeps its
  `mutation_id`. The first two are answered before the store, and a whole batch is
  refused before any mutation of it is looked at, so nothing is memoized;
  `other_account` is no refusal at all. An earlier push of such a change may have
  been applied with the answer lost, and only the old id keeps it from being
  applied a second time (P-5). One answered `rejected` by itself goes out under a
  new id, since the server recorded the refusal under the old one and would answer
  `duplicate` and apply nothing. That is safe: a mutation applied earlier is
  answered `duplicate`, so one answered `rejected` was never applied. The parked
  record says which of the two it was (`wholeBatch`). A record without that mark
  keeps its id unless its reason is one of §5's vocabulary, which only a mutation's
  own refusal carries; if the server had recorded it, the answer is `duplicate`, and the
  change is done or parked again as recorded, or judged by the pull where an older server does not say.
  An `unconfirmed` change goes out under a new
  id, because the old one can only be answered `duplicate`: the person is told to check
  first, and with the original HLC the merge lets every newer value and delete win, with two
  exceptions (§6): a truthy `flag_unused` or `flag_missing` always applies, and `packed` beats `packing_now` whatever
  the HLC. The HLC stays the original one, so a `clock_ahead`
  change is refused again until the server's clock has caught up with it. A
  change made under another account is not sent (C2): only the account stamped on
  it can send it again, also when it was set aside as `other_account`; every
  other account can only discard it. One parked before records carried their
  owner is not sent while an account is known, and one set aside as
  `other_account` without a stamp is never sent.
  Discarding drops it and sets the partition's cursor to 0: the next pull
  replays the feed (ADR-110), which restores the server's rows and removes one
  only the discarded change had created. The reset is saved before the parked
  change is deleted; where it cannot be saved, the change stays parked.
  Discarding a master-feed delete does
  not replay the trip feeds the delete had cascaded into on the device.

## 6. Server-Side Merge Algorithm (NFR-4.2a)

```
for each mutation m:
  if this user's mutation_id already recorded → return recorded result (P-5)
  if permission check fails (trip role, FR-4.5) → rejected
  if id unknown and a tombstone for it is newer → rejected (row_deleted)
  if op == insert and id unknown → apply whole row, log change;
                                   every column's clock := m.hlc
  if op == delete → apply tombstone if m.hlc > row.updated_hlc,
                    else merged: the row stays and is re-logged with its children
  if op == upsert:
    for each field f in m.fields:
      rule 1 (additive): comments/tasks/flag_* setting TRUE are always applied
      rule 2 (terminal precedence), state group only, exactly these two pairs:
              incoming packed      on a packing_now row → applied regardless of HLC;
              incoming packing_now on a packed      row → merged (dropped) regardless of HLC;
              any other pair of states → rule 3
              the state record (packing_now_by/_at, packed_by_user_id, packed_at)
              follows the group's verdict and is never logged on its own
      rule 3 (field LWW): apply f iff m.hlc > clock(f-group)
    applied fields: clock(f) := m.hlc; dropped fields keep their clock
    dropped fields whose value differs from the row's
                   → conflict_log row (losing/winning value, mutation_id,
                     actor_user_id), returned in response
    a push whose every dropped field already held the incoming value
                   → applied: it lost the write and overwrote nothing
    an amount and a packed_count now stand together from different writes
                   → state := read off both numbers (below)
  row.updated_hlc = max(row.updated_hlc, m.hlc); append change_log
```

**The clock is per field, and it is stored.** "Field-level LWW" is only true if a field is compared against the write
that last set *it*: every synced table carries `field_hlcs`, a JSON object `{field: hlc}` written by the merge and read
by nothing else (it is not a synced column — clients never merge, P-4 — and does not travel in pull snapshots). A field
with no entry is as old as the row (`updated_hlc`), which is the only safe reading of a row a non-merging path wrote; an
insert stamps every column, because a default taken at insert time was written then. Without the per-field record, one
`updated_hlc` per row would make every older incoming field lose to *any* newer write of the row — a pack made offline
at 10:00 displaced by a container assigned at 10:30 (ADR-022).

**Rule 2 is as narrow as it reads.** *Packed* beats *packing now* because the lock is transient and the pack is the fact
it was waiting for; *packing now* never displaces *packed* for the same reason. Between two deliberate state decisions —
a pack made offline against a later unpack or FR-5.5 skip — the later one stands and the earlier one is logged, because
a person made both and only the clock can say which was the last word. Letting every incoming `packed` win regardless of
HLC would be silent data loss: the later decision overwritten and, the group having applied, no conflict written.

Field groups: `packed_count`+`state` merge as one unit (they are causally coupled per FR-5.4) and share one clock, the
newer of the two; all other columns are independent fields. The four columns of the **state record** — the claim
`packing_now_by`/`packing_now_at` and the packing `packed_by_user_id`/`packed_at` — are not a decision of their own: the
server derives them from the `state` the same mutation carries (§5), so they are applied or dropped with the group and
stay out of its clock. A record dropped with its state is not logged, because the state's entry already carries the
loss; one that won on its own clock would leave a `packed` row with a claim holder and no packer. **Decided: no
further grouping** — `mode` is not grouped with `state`; a procurement-mode change concurrent with a pack-state change
is resolved as two independent LWW fields, not a coupled unit.

**A delete that loses gives the row back whole.** The device that sent it has already dropped the row and everything
its cascade takes, and those children's entries lie below its cursor. So the server does what it does for a refused
delete (§5): it re-logs the row and every child, alive. A trip's rows travel the trip's own feed, not the master feed
its delete came on, so for a lost trip delete every row of that feed is re-logged there too.

**An amount is no decision about packing.** `quantity` is a field of its own, on a trip row and on an excursion's line.
A device that changes it sends `packed_count` and `state` along in two cases only: the new amount falls below the count
it holds, or it takes a skipped row back. Otherwise the push would carry a count that may be older than another
device's pack, and would undo that pack without a conflict entry. Unless one push wrote amount, count and state together, the
server reads the `state` off the amount and the count the row now holds (FR-5.4) and writes the state record that
belongs to it. That covers a claim given back, too. The device paints the same for an amount it sends alone. Four rules bound this:

* The group's clock does not move with an amount, so a pack made before the amount and pushed after it still counts. If
  it packed more than the amount now allows, its count is cut to the amount.
* `packing_now` and `skipped` stand: a claim and a skip are decisions the numbers cannot say (FR-5.5, G-3).
* An amount alone that falls below what another device packed is refused (`constraint_violated`, §5), and the packed
  rows stay as they are.
* The device sends the amount with its count when it cuts below the count it holds; that push is a decision about both
  and competes on its clock like any other.

**A conflict is an overwrite, not a lost race.** Losing the write and having a value overwritten
are two different things, and only the second one is worth a log row: a field the push carried along unchanged —
`end_date` riding with the `start_date` an FR-2.7 edit moved, the `name` beside a changed quantity — leaves the row
holding exactly what that push wanted. Logging it anyway would produce entries reading `2026 → 2026`, each with a revert
button that restores what is already there, and make the outcome `merged` rather than `applied`, announcing overwritten
fields to a user whose data no one touched. The comparison is deliberately across types: a mutation's
fields are decoded from the envelope's JSON and the row's are read from SQLite, so one quantity of 5 arrives as a
`float64` and the other as an `int64`, and a boolean field is `true` on one side and `1` on the other. A value of a
shape neither numeric, textual nor null is treated as different, so an unforeseen type logs a conflict rather than
swallowing one. **The state group is compared as one:** when either `packed_count` or `state` is overwritten, every one
of the two the push carried is logged, the unchanged one too, because the revert restores the pair from the log (§6.1).

**What the conflict log names.** Each dropped field is one row: entity, field, losing and winning value, the
`mutation_id` that lost it and the `actor_user_id` who pushed it, both server-stamped. The mutation id groups the fields
one push lost so a revert restores `state` and `packed_count` together; the actor is the person that revert belongs to
and the one to tell (NFR-4.2a: audit **and** manual revert, §6.1).

**An entry does not outlive the row it names:** both logs leave out the entries whose entity has since been deleted.
`conflict_log` holds both partitions' entries in one table, keyed by table name and id, so it has no foreign key to that
row and nothing cascades — a deleted template's `templates · name` entry would simply stay. It is left out rather than
kept because such an entry can do neither of the two things NFR-4.2a promises: the client has no name to show for a
deleted entity and falls back to the bare kind, and the revert answers `409 row_deleted`. A record meant to survive its
subject says so by storing what it needs, the way a lock event stores `item_name` (ADR-028). Note what this is *not*: a
deleted row does not erase the log, it stops being listed — the rows remain, and a compaction on archive is still
unbuilt.

### 6.1 Manual revert (NFR-4.2a's second half) — implemented

NFR-4.2a promises the log so users can audit **and manually revert**. A
revert is **an ordinary upsert with a fresh server HLC, resolved by the
algorithm above** — never a rewrite of the past (ADR-023). The server
builds it from the log entry itself (`entity_table`, `entity_id`, `field`,
`losing_value`) **plus every field the same `mutation_id` lost that merges
with it as one unit**, folds the row's current HLC into its own generator so a
device with a fast clock cannot leave the revert stale, stamps
`hlc.Next()`, and runs it through the push's own steps: the server-owned stamp (§5), the partition's scope, `Merge` ->
persist -> `change_log`.

Five consequences follow, and all five are deliberate:

* **It wins by being newer, not by being special.** Every device pulls it
  through the normal feed; an offline device that pushes afterwards
  carries an older HLC and loses, as it should. A *later* edit by anyone
  beats the revert, exactly as it beats any other write.
* **The rules of §6 apply to it.** Rule 2 can refuse a revert: restoring
  `packing_now` onto a row that is now `packed` is the write the merge
  exists to drop, and it is answered `409 revert_refused` rather than
  silently swallowed. A deleted row is `409 row_deleted` — one logged
  field cannot rebuild a row.
* **A coupled field group is restored as a whole.** `state` and `packed_count` are one fact (§6, FR-5.4),
  so restoring one without the other writes a row the state machine cannot
  describe — `state = packed` beside `packed_count = 0` on a quantity of
  five. The revert therefore carries the whole group: the tapped entry's
  field plus the sibling entries of the *same push* whose fields merge with
  it, all of them marked spent together. Independent fields stay
  independently revertable, because they are independent decisions — the
  log lists them apart for that reason. `sync.GroupedWith` is the one place
  the coupling is defined, shared with the merge itself so the two cannot
  drift. The amount is not part of the group, so the state is read off the
  restored count and the row's amount (§6); a count the amount no longer
  allows is `409 revert_refused`, never cut. An entry that logged the state
  alone restores the state as logged.
* **It is the reverter's write.** The stamp step names whoever tapped it, as it names a pusher: a restored `packed`
  records them as the packer, a restored `packing_now` as the claim holder. The partition's scope judges it as it
  judges a push — a member who may read a vote's conflict may not flip the vote back (FR-29.3), and is answered
  `403 forbidden`.
* **The entry is spent, not erased.** `conflict_log.reverted` is set in
  the same transaction as the write, by a single guarded statement
  (`... WHERE id = ? AND reverted = 0`), so two devices cannot both
  restore one entry and any refusal below rolls the flag back with it. The
  loss itself stays in the log; a revert is a fact *about* the entry.

The `losing_value`/`winning_value` columns and the `reverted` flag are what
make this possible.


## 7. WebSocket — `GET /ws` (Upgrade)

* Auth via a **one-time ticket**: the client first calls `POST /api/v1/me/ws-ticket` with its `Authorization`
  header and receives `{"ticket": "<opaque>", "expires_in": 30}`, then dials `/ws?ticket=<ticket>`. The server
  spends the ticket on its first dial and refuses an unknown, spent or expired one with `401`; an account deactivated
  in between gets `403`. A session token is never accepted in the URL, where proxy logs and browser history would keep
  it. Tickets live in memory, so a restart costs the client one more fetch. Every redial fetches a fresh ticket; a
  failed fetch is retried on the redial schedule. A non-browser client may still send the `Authorization` header on
  the dial itself. Single-User Mode mints and honours tickets the same way.
* **The handshake is same-origin, and the port is part of the origin.** `websocket.Accept` runs with the library's
  default options: an `Origin` header is authorized only when its host — *port included* — equals the request's `Host`,
  and anything else is answered `403`. Every state-changing request is held to the page's origin too (FR-17.2), but
  there the browser's `Sec-Fetch-Site` decides and `Host` only where a browser sends none — over plain HTTP, or an old one.
  So behind HTTPS a reverse proxy that rewrites `Host` breaks the socket alone, and over plain HTTP every write as
  well. `scripts/proxy-host-gate.mjs` holds every nginx sample
  in the repository to `$http_host` for that reason; `$host` drops the port. Since ADR-043 the shipped stack has no
  proxy of its own — one process serves the client and the API — so the samples the gate guards are the manual's, for
  the TLS terminator an operator puts in front.
* **A socket ends with the credential that opened it.** The ticket carries the expiry of the token that fetched it, a
  dial by header its token's own, and the server closes the socket at that moment; an API token without an expiry sets no
  end. The client redials with a fresh ticket like after any other drop, so a session that can still refresh notices a
  one-second gap, and one that cannot — signed out or disabled at the IdP — stops receiving within the 15 minutes its
  HTTP requests stop.
* Server → client envelope: `{"type": "<event>", "payload": {…}}`.
* Client → server frames: `{"subscribe": ["trip:<id>", "user:<own-id>"]}`, `{"unsubscribe": ["trip:<id>"]}`, `{"cursor":
  {"trip_id": "<id>", "seq": <n>}}` — the client reports its pull cursor after each trip pull so the server can
  recompute `in_sync`; one for a trip this connection is not subscribed to is dropped, so the client says the cursor
  again after subscribing — `{"viewing": {"trip_id": "<id>"}}` — the trip whose packing list is open on this connection,
  `""` for none; a trip the caller is not a member of counts as none (FR-4.9) — `{"location": {"trip_id": "<id>",
  "lat": <n>, "lon": <n>, "accuracy_m": <n>}}` or `{"location": {"trip_id": "<id>", "stop": true}}` — this device's
  position shared on a trip, or no longer (FR-29.19, ADR-087); a position for a trip the caller is not a member of, one
  off the Earth, or one less than 2 s after the connection's last is dropped without a word — and `{"ping": true}`, the
  §9 keepalive, answered with a `pong` event. `user:` frames are
  accepted but redundant: `notification.created` is delivered to every connection *authenticated* as the target user, so
  a client can never miss (or steal) the event by (mis)subscribing.
* **A subscription ends when the permission does, and the server decides that on every send (ADR-056).** `subscribe`
  is refused for a trip the caller is not a member of, and that check alone is not enough: nothing server-side takes a
  subscription away — `unsubscribe` is reachable from the client's own frame and from nowhere else — so a hub that
  broadcast to its in-memory subscription map would keep a removed member's open socket receiving `trip.changed`, the
  G-3 `item.locked` / `item.unlocked` events *including the item's name*, and the presence list, until that person
  closed the tab. The hub therefore asks, for every event and every presence payload, whether that connection's user
  may still receive this trip: the account is active (FR-23.3) and the membership is current (FR-4.7). Both questions go
  through the mode's identity, so Single-User Mode answers yes to both. Nothing on the wire says so — a revoked device
  is simply no longer told, and its next pull already refuses. Two consequences worth knowing: the
  presence roster other members hold keeps a revoked user until the next presence event (nothing rebroadcasts at the
  moment of revocation), and a membership restored after a mistake resumes with no re-subscribe, because the
  subscription itself was never taken away.
* **A broadcast waits for no peer, and a peer that cannot keep up is disconnected (ADR-057).** Each connection owns a
  bounded queue and a single writer, so one socket the kernel has stopped draining — a phone out of range whose TCP
  connection has not failed yet — delays no *other* subscriber, and a connection whose queue overruns is **closed**
  rather than waited for: an event carries no rows (P-1), and the client's
  reconnect-and-pull recovers everything the gap contained. Two things follow for a client author: a socket may close
  for no reason the client can see and the reconnect path is the answer to all of them, and events for one socket
  keep their order, so `item.locked` can never arrive after its `item.unlocked`.
* **The socket is a subscription, not a session, and the client treats it as one.** P-1 names *reconnect* as one of
  the four things the read path serves: a device whose connection a server restart (the nightly backup does exactly
  that) or a network change cut must not stay deaf to every other device's change until it writes something itself or
  reloads — which reads as a *one-directional* sync, since only one of two devices lost its socket. What the client
  does, all of it in `sync/webSocket.ts`: **(1)** a socket that
  closes without `disconnect()` having been called is dialled again after a backoff that doubles from 1 s to a 30 s cap
  and resets on a successful open — no jitter, on purpose, since an instance has a handful of devices and not a fleet;
  **(2)** the subscription set is declarative — every open sends the whole set and the latest cursor per trip, because a
  new socket is a new connection to a hub that remembers nothing of the last one; **(3)** every open after the first
  **pulls** the master partition and every subscribed trip, because the hub replays nothing and the `trip.changed`
  frames sent into the gap are gone — P-1 is the recovery, the socket only the notice; **(4)** the browser's
  `visibilitychange` (to visible), `online` and `pageshow` events do both at once — a dial without waiting out a backoff
  whose timer a frozen mobile tab never ran, and the pull without waiting for the socket. The G-2 sheet states whether
  the socket is open (UI-Spec G-2), since the glyph's four states describe this device's changes reaching the server and
  say nothing about other devices' changes reaching this one.
* **Event catalog (server → client), all thin:**

| Event | Payload | Client reaction |
|---|---|---|
| `trip.changed` | `{trip_id, head_seq}` | pull that trip's partition, unconditionally — the client reads only `trip_id`; `head_seq` is not compared with the local cursor, since the pull from the cursor is idempotent (P-1) |
| `master.changed` | `{seq}` | pull master partition |
| `item.locked` / `item.unlocked` | `{trip_id, item_id, by_user, name}` | render lock overlay (G-3) — ephemeral, not persisted |
| `presence` | `{trip_id, head_seq, users:[{user_id, device_count, in_sync}]}` | avatars + group-sync badge in M4 header (UI-Spec G-10) — whole state each time, never a delta, and never older than the last one that connection was sent for that trip |
| `roster` | `{users:[{user_id, trip_ids}]}` | the G-2 sheet's "Packing right now" section (FR-4.9) — sent to **every** connection, not only a trip's subscribers; whole state each time, never a delta, and never older than the last one that connection was sent; a newcomer gets it on connect only when it is non-empty |
| `notification.created` | `{notification_id}` | fetch via `GET /notifications` + toast/OS notification (FR-6.2) |
| `location` | `{trip_id, user_id, lat, lon, accuracy_m, at, gone}` | a trip member's live position, or its end (`gone`, the rest empty) — FR-29.19, ADR-087. Sent to the trip's subscribers **but the sharer's own connections**; `user_id` and `at` are the server's, never the client's. The hub keeps the newest fix per connection **in memory only** and gives the live ones to a connection that subscribes later; a stop, an unsubscribe or the socket closing sends `gone` — unless another device of the person still shares, whose fix is sent instead. Never stored, logged or pulled |
| `pong` | — | answers a client `{"ping": true}`; consumed by the client's liveness watchdog, never surfaced (§9) |

* Locks (`packing_now`) are **also** persisted via normal mutations; the ephemeral event only lowers latency, and
  offline devices converge via pull. **A claim has no lifetime** (FR-5.7, ADR-028): it ends by the row being
  packed, by the holder **releasing** it, or by another member **taking it over**, and never by ageing. The row keeps
  `packing_now` until one of those three writes over it, so age carries no information and no client reads
  `packing_now_at` to decide whether a claim still counts.
* **The takeover is the one part of the lock the server owns.** Everything else about G-3 is a client rendering rule,
  but a takeover has to be stamped with *who* took over (invariant 3) and has to notify another account, neither of
  which a client can do for itself — so it is an RPC endpoint (§8) rather than a mutation. Local Mode has no server and
  Single-User Mode has one account: in both there is nobody to take a row from, so the surface is absent rather than
  inert, and the *release* stays in all three modes.
* **The lock is still advisory where a genuine collision is concerned.** No push is refused because a row is claimed: a
  claim is an ordinary `packing_now` mutation that merges like any other field (§6). Refusal would mean a permanent
  rejection in front of an offline device that packed a row somebody claimed after it went offline, which the durable
  outbox has no answer for. G-3 is collision *avoidance*; the correctness net under a genuine collision is the
  field-level merge and the conflict log.
* **Group-sync computation (`presence.users[].in_sync`):** for each WebSocket connection subscribed to `trip:<id>`, the
  server tracks the connection's last client-reported pull cursor (the `cursor` frame above). `in_sync` is `true` when
  that cursor is at or beyond the trip's current `change_log` head sequence. This is necessarily best-effort: it
  reflects only devices currently connected via WebSocket, says nothing about a fully offline device's local outbox, and
  is advisory UI signal only (UI-Spec G-10) — it never gates any mutation or pull. `head_seq` is the head every
  `in_sync` of that frame was judged against (`0`: no head known, everyone counts as in sync), read *after* the cursors,
  so `in_sync: true` means the cursor had reached at least `head_seq`. Without it, "everyone at the head" before a write
  and after it are the same frame: a reader waiting for the group to catch up to a write it knows the head of (its
  `trip.changed`) compares the two.

## 8. Non-Synced Operations (RPC-style REST)

Server-side computations that must not run on clients. **Decided (Local Mode, Addendum 3.19): trip generation, cloning,
and the post-trip review run client-side instead** — quantity/conditions/dedup resolution (FR-15.2/2.3), the FR-12 clone
plan, and FR-9.2 proposal generation are pure client logic committed as ordinary push mutations, so Local Mode keeps
feature parity without a server. The `POST /trips`, `POST /trips/{id}/clone`, `POST /trips/{id}/archive`, and review
rows below are therefore **not implemented as endpoints**:

| Endpoint | Purpose |
|---|---|
| ~~`POST /trips`~~ | not an endpoint: the M3 wizard generates client-side and pushes trips (master partition) + travelers/trip_items (trip partition) |
| ~~`POST /trips/{id}/clone`~~ | not an endpoint: FR-12 clones client-side (`planClone` + ordinary mutations — traveler/container links remapped, quantities carried over unchanged), same cascade as trip generation |
| ~~`POST /trips/{id}/archive`~~ | not an endpoint: archiving is a plain `trips.status` upsert on the master partition. Open server-side follow-up: the NFR-4.2a conflict-log compaction on archive has no trigger yet |
| ~~`GET /trips/{id}/review`~~ / ~~`POST /trips/{id}/review/{proposalId}`~~ | not an endpoint: M14 derives proposals client-side from FR-9.1 flags and current template state (applied cards vanish on recomputation → resumability for free); apply/fork are ordinary master mutations, "Never ask again" is a device-local dismissal store scoped to the item–template pair |
| ~~`POST /import/analyze`~~ · ~~`POST /import/commit`~~ | not an endpoint: the M15 wizard parses/analyzes/commits client-side (FR-19.4 lists the import as Local-Mode parity). CSV only — XLSX deferred (parser dependency vs NFR-4.3; spreadsheets export CSV). NFR-4.7 transactionality is approximated: full pre-validation before enqueue, parents-first ordering, idempotent replay — there is no cross-mutation server transaction |
| `GET /me/export.json` · `GET /trips/{id}/export.csv` | NFR-4.5 — implemented: full export is a versioned JSON envelope `{version, exported_at, data:{table:[rows]}}` filtered to the caller's pull visibility (users/avatars excluded), carrying **every** table in P-3's two partitions; CSV columns `item,category,quantity,packed_count,mode,traveler,container` |
| ~~`GET`/`POST /templates/import`~~ · ~~`GET`/`POST /trips/import`~~ · ~~`GET /trips/{id}/export.yaml`~~ | **not endpoints (ADR-025): portable YAML has no endpoint at all.** Reading *and* writing the format live once, in `client/src/domain/portable.ts` — a second, server-side implementation falls behind the format with no product surface to notice. Files are written by the app (M17/M21/NFR-4.11) and read by the app or the FR-18.7 command; both land through `POST /master/sync` and `POST /trips/{id}/sync` like every other write |
| `GET /me` | Own identity `{user_id, display_name, is_instance_admin}` — the client needs its `users.id` to address the avatar/display-name endpoints (M17 profile; `PUT /users/{id}/avatar` and `PUT /users/{id}/display-name` accept only the caller's own id — 403 `forbidden` for any other, invariant: identity claims in the path are never trusted); the admin flag decides whether M20's entry point renders (FR-23.2, endpoints enforce regardless) |
| `GET /users` | Instance user directory `{users:[{user_id, display_name}]}`, ordered by name, deactivated accounts excluded (FR-23.3) — backs the M3 sharing picker (FR-4.5). Any authenticated user may list; a self-hosted instance's roster is not a secret to its users |
| `GET /trips/{id}/ideas/{ideaID}/images/{imageID}` · `PUT` on the same path | FR-29.5, ADR-081 — implemented: one picture on an idea, **members only** (the trip's `member` gate, unlike an item photo). PUT takes `image/jpeg` of at most 500 KB (mirrored by the `idea_image_bytes` CHECK and the store) under the **client's** image id; it refuses a fifth picture and an idea not on the trip (422 / 404), writes the `idea_images` row behind the idea's last picture, logs it on the trip's feed and pings the trip's sockets. A retry with the same id answers 200 and changes nothing. GET streams the bytes with `ETag` = `image_hash` and `Cache-Control: private`, 404 when the trip's idea holds no such picture. There is no DELETE: a picture is deleted by a pushed tombstone of its row |
| `GET /trips/{id}/ideas/{ideaID}/tracks/{trackID}` · `PUT` on the same path | FR-29.17, ADR-085 — implemented: one GPX track on an idea, **members only**. PUT takes JSON (`TrackUpload`): the file as text of at most 5 MB (mirrored by the `idea_track_gpx` CHECK and the store) with the name, file name, kind and the figures and line the device read from it, under the **client's** track id. It refuses a sixth track and an idea not on the trip (422 / 404), writes the `idea_tracks` row behind the idea's last track, logs it on the trip's feed and pings the trip's sockets. The same id again with the same file answers 200 and changes nothing; with another file it **replaces** the file, figures, line and file name and keeps the name, kind, `with_kid`, `pause_min` and place. GET answers the file as uploaded, `application/gpx+xml` as an attachment under its file name, with `ETag` = `gpx_hash` and `Cache-Control: private, no-cache` — the URL stays when the file is replaced, so a held copy is asked about before each use and answers 304 to a matching `If-None-Match` — 404 when the trip's idea holds no such track. There is no DELETE: a track is deleted by a pushed tombstone of its row |
| `GET /trips/{id}/excursions/{excursionID}/tracks/{trackID}` · `PUT` on the same path | FR-31.15, ADR-089 — implemented: one GPX track on an excursion, **members only**, as the idea's route above in every respect — the same `TrackUpload`, limits, replacement and answers — writing an `excursion_tracks` row and refusing an excursion not on the trip (404) |
| `POST /trips/{id}/link-preview` · `POST /trips/{id}/link-preview/image` | FR-29.16, ADR-082 — implemented, two reads so the words need not wait for a picture: the first takes `{url}` and answers `{title, description, image_url, links}`, what the page says about itself and where its picture is, each possibly empty, and the page's web links in its order (at most 50, never null) — among which a client finds a shared connection behind a short link (FR-29.18, ADR-086); the second takes that picture's address as `{url}` and answers `{image, image_type}`, base64 of the bytes as served, for the client to scale like any picture. **Members only** — only somebody on a trip makes the server fetch. The server fetches public addresses on ports 80/443 alone, checked on the dialled address (a redirect or DNS answer inward is refused too) — the picture's address included, since the client hands it back. 422 `validation` for a non-web link, 422 `link_unreadable` for a page or picture that could not be read — a refused address answers the same, so the routes cannot probe the server's network — and 501 `not_configured` on both where `JITPACK_LINK_PREVIEWS=false` |
| `GET /items/{id}/image` · `PUT /items/{id}/image` · `DELETE /items/{id}/image` | Addendum FR-22 — implemented: one optional reference photo per master item. GET is public (like avatars, ADR-002), streams `image/jpeg` with `ETag` = `items.image_hash`, 404 when absent. PUT/DELETE need only authentication, **no trip role** (FR-22.6 — items carry no trip association); PUT validates `image/jpeg` and ≤150 KB (FR-22.4, mirrored by the `item_images` CHECK) and stamps `items.image_hash` through the master change-log with a fresh server HLC, so other devices pull the hint on their next master pull. The BLOB lives in `item_images`, outside the sync envelope; `image_hash` is the only synced signal. Local Mode writes the blob to IndexedDB with a client-computed hash instead |
| `GET /admin/users` | FR-23.2 — implemented: instance-admin only (403 `forbidden` otherwise, like every `/admin/` route), all provisioned accounts `{user_id, display_name, email, created_at, is_instance_admin, deactivated_at, trip_count, template_count}` ordered by name |
| `POST /admin/users/{id}/deactivate` · `POST /admin/users/{id}/reactivate` | FR-23.3 — implemented: deactivation revokes access (403 `account_deactivated`), deletes the account's push subscriptions, and suppresses new notifications; data and attributions stay untouched. Deactivating an admin → 409 `admin_undeactivatable` (remove from `JITPACK_ADMIN_EMAILS` first); unknown id → 404. Both idempotent. Reactivation restores access; the client re-registers Web Push on next app start |
| `DELETE /admin/users/{id}/avatar` · `DELETE /admin/users/{id}/display-name` | FR-23.4 profile intervention — implemented: avatar cleared (image + mime); display name reset to `''` and re-stamped from the IdP's claim at the account's next login. Moderation, not a lock — the user may set both again |
| `GET /notifications` | FR-6.2 — implemented: own notifications newest first (`?unread=1` filters, `?limit=` ≤ 200), each `{id, kind, payload, created_at, read_at}`. Kinds: `delegation` (a push set `packer_user_id` to another member, or a trip todo's `assignee_user_id` to another member — FR-7.5; the latter carries the todo's text as `item_name` and no `item_id` — or a shopping entry's `assignee_user_id` to another member — FR-30.12, carrying the entry's name as `item_name` and its id as `entry_id`, which a tap opens on the trip's shopping list), `mention` (`@display-name` in a comment body, case-insensitive, name may contain spaces), `task` (task comment on an item whose packer is another member; a packer who is also mentioned gets only the task), `lock_taken` (FR-5.7's takeover names the previous holder), `note` (FR-7.9: a new trip-level comment, `trip_item_id` null and not a task, reaches every member but its author — no `@name` needed, unlike a mention; a first note only), `note_reply` (FR-7.13: a reply in a note thread reaches the thread's participants — the first note's author and every replier, still on the trip — but never the replier and never somebody who only ticked; payload adds `thread_id`, the first note, and `thread`, its title or first line), `idea` (FR-29.8: an inserted idea reaches every member but its author; payload `trip_id`, `idea_id`, `item_name` (the idea's title) and the actor), `idea_comment` (FR-29.8: an inserted `idea_comments` row reaches the idea's participants — its author and every commenter, still on the trip — never the writer, never somebody who only voted; payload adds `comment_id` and `preview`), `idea_shortlisted` (FR-29.8: a push setting an idea's `state` to `shortlisted` reaches every member but the actor; payload as `idea`; any other state, an edit and a vote notify nobody — a tap on any of the three opens the idea over M28), `task_due` (FR-7.11: **not** created by a push — the server's own daily run at `JITPACK_TASK_REMINDER_TIME`, default 06:00 in the server's zone, finds every open task of a non-archived trip due today or tomorrow and notifies its assignee, or every member when it has none or the assignee left the trip; once per task and day, never after the day has passed; payload `trip_id`, `comment_id`, `item_name` (the task's words) and `due` — `today` or `tomorrow` — and no actor; sent in Single-User Mode too. A task with a `due_time` (FR-7.18) is skipped by the daily run on its day and sent instead by a minute tick at that time, `due` `now`, once per moment through the `server_keys` mark `task_reminder_moment`; both it and the day-before reminder add `time`, `HH:MM`), `shopping_due` (FR-30.10: the same daily run, for every shopping entry not yet bought of a non-archived trip due today or tomorrow, to its assignee, or every member when it has none or the assignee left the trip (FR-30.12, the task's rule); payload `trip_id`, `entry_id`, `item_name` (the entry's name) and `due`, no actor; a tap opens the trip's shopping list), `excursion_due` (FR-31.9: the same daily run, for every excursion of a non-archived trip starting today or tomorrow that still has an open or partial line, to the linked accounts of its named participants that are members of the trip, or every member when it names nobody, nobody linked, or only people who left; payload `trip_id`, `excursion_id`, `item_name` (the excursion's name) and `due`, no actor; a tap opens the excursion's list). `payload` carries the FR-6.3 deep-link context: `trip_id`, `item_id`, `comment_id`, `actor_id`, `actor_name`, `item_name`, `preview` (comment excerpt ≤ 120 chars) — a note's payload carries no `item_id`/`item_name`, the same shape a trip-level mention already has. Created server-side during push handling (`task_due`, `shopping_due` and `excursion_due` excepted, see above); suppressed per-kind by the target's M17 prefs; never in Single-User Mode (FR-17.3) except `task_due`, `shopping_due` and `excursion_due`, which are nobody's act. Notification rows never flow through pull |
| `POST /notifications/{id}/read` | FR-6.2 — implemented: stamp `read_at`; owner-scoped (foreign id → 404), idempotent |
| `GET /me/notification-prefs` · `PUT /me/notification-prefs` | UI-Spec M17 — implemented: per-kind toggles `{"delegation":bool,"mention":bool,"task":bool,"lock_taken":bool,"note":bool,"note_reply":bool,"task_due":bool,"shopping_due":bool,"excursion_due":bool,"idea":bool,"idea_comment":bool,"idea_shortlisted":bool}`; missing keys default to enabled, unknown keys are dropped. Checked at *creation* time, so a disabled kind produces neither push nor in-app notification |
| `GET /push/vapid-key` · `POST /push/subscriptions` · `DELETE /push/subscriptions` | NFR-4.6 — implemented for Web Push: the server generates its VAPID keypair on first use and persists it next to the data (`server_keys`); `vapid-key` hands the public key to `pushManager.subscribe`, POST registers the browser's `{endpoint, keys:{p256dh, auth}}` (endpoint = identity, re-registering rebinds; anything but a public `https` address is `422`, NFR-4.6), DELETE (owner-scoped, `{endpoint}` body) is the M17 opt-out and part of logging out. Sends are RFC 8291 `aes128gcm`, detached from the request; a push service answering 404/410 drops the subscription. Message body: `{notification_id, kind, payload}` — same payload as `GET /notifications`. Operator contact via `JITPACK_PUSH_CONTACT` (VAPID `sub`). UnifiedPush/FCM/APNs remain unimplemented — there is no native mobile build yet; the WebSocket stays the universal in-app fallback |
| ~~`GET /suggestions/trips/{id}`~~ | FR-14.2 quantity suggestions — **not an endpoint**: computed client-side (`src/domain/suggestions.ts`, duration-normalized median of the series' last three trips) from already-synced series trips, like generation/analytics/review, so it works in Local Mode with no round-trip |
| `GET /trips/{id}/conflicts` | Per-trip conflict log for the G-2 view (NFR-4.2a): `{conflicts:[{id, entity_table, entity_id, field, losing_value, winning_value, mutation_id, actor_user_id, resolved_at, reverted}]}`, newest first; conflict rows never flow through pull. `mutation_id` and `actor_user_id` are what §6.1's revert needs — the first groups the entries one revert restores together, the second names the person to tell. `reverted` says the losing value has already been restored, so the client offers the control once. An entry whose row has been deleted since is left out, in both partitions — see §6 |
| `POST /trips/{id}/conflicts/{conflictId}/revert` | NFR-4.2a's manual revert, trip partition — implemented: restores the entry's `losing_value` as an ordinary upsert with a fresh server HLC (§6.1, ADR-023) and marks the entry `reverted`. Membership gates the endpoint, like the list beside it, and the write passes the trip partition's scope like a push (§6.1). Answers `{ok, pull_hint:{next_cursor}}`; the restored value arrives through the normal pull (P-1), and `trip.changed` is broadcast. Refusals carry their own codes: `404 conflict_not_found` (unknown, or the other partition's), `409 already_reverted`, `409 row_deleted`, `409 revert_refused` (§6 rule 2 outranks it), `403 forbidden` (a row-level rule of the scope refuses the caller, e.g. another member's vote) |
| `POST /trips/{id}/items/{itemId}/takeover` | FR-5.7's takeover, and the one part of G-3's lock the server owns — implemented: moves a `packing_now` claim from its holder to the caller in one transaction, so the row is never unclaimed in between. Membership only. The write is an ordinary upsert with a fresh server HLC (like the revert beside it), so the other devices converge through the normal pull; `trip.changed` and `item.locked` are broadcast. Answers `{ok, previous_holder, pull_hint:{next_cursor}}` — the holder's id is what the confirmation named beforehand and the snackbar names after. It also records the takeover in `lock_events` and sends the previous holder an FR-6.2 notification of kind `lock_taken`, neither of which a client could do for itself (invariant 3). Refusals carry their own codes: `404 not_found` (no such row on this trip — an item of another trip answers the same, so nothing foreign is confirmed), `409 claim_not_held` (nobody is packing it), `409 claim_is_own` (releasing is the action for that). A refusal writes nothing and notifies nobody |
| `GET /trips/{id}/lock-events` | The trip's takeover record: `{lock_events:[{id, trip_item_id, item_name, from_user_id, to_user_id, created_at}]}`, newest first. Membership only, like the conflict log — and deliberately *not* part of it (ADR-028): that log holds merge losers, and one list carrying two unrelated kinds of event stops being readable. `item_name` is stored on the event rather than joined, so the record stays readable after the row it names is deleted |
| `GET /trips/{id}/activity` | The trip's activity log (FR-32.1, ADR-084): `{entries:[{id, entity_table, entity_id, op, label, subject?, changes, actor_user_id, created_at}], before}`, newest first. `op` is `insert`/`update`/`delete`; `changes` maps each field the write changed to `[before, after]` (an insert's before is null; a delete names every field the row held, after null); `label`/`subject` are the row's name and its parent's, stored at the time. `?limit=` (default 100, at most 500) and `?before=<id>` page back; `before` in the answer is the next cursor, `0` once the page reached the log's start. Membership only. Holds the trip's own master-partition rows too — its name and dates, its roster. Never part of a pull |
| `GET /master/conflicts` | The **master partition's** conflict log, same envelope. There is one log per partition because a conflict belongs to the partition its mutation was pushed to, and `conflict_log.trip_id` tells them apart exactly as `change_log.trip_id` does — NULL for the master partition. It therefore takes no trip id, and needs its own endpoint: the per-trip query filters on `trip_id` and these rows have none. Authenticated but not membership-scoped; each row is filtered through the same `masterVisible` rule as a master pull, because a conflict entry names an entity and naming one the user may not see would leak it. **`trips` is the case that matters**: a trip's own fields (name, dates, year, status) merge on the master partition, so a conflict on them appears here rather than in that trip's log. Entries whose entity has been deleted are left out, like the per-trip list's — visibility hides that for `trips` (membership cascades), and hides nothing for the tables owned instance-wide |
| `POST /master/conflicts/{conflictId}/revert` | The same revert, master partition — implemented: authenticated but not membership-scoped, filtered through the same `masterVisible` rule the list is (an entry the caller may not see answers `404`, not `403`, so nothing is named), then authorized for the *write* by the same per-row ownership rules as a master push (`403 forbidden` where the caller may read the row but not write it). Broadcasts `master.changed` to the actor's own devices, like a master push |
| `GET /master/activity` | The inventory's activity log, same envelope and paging: every entry that is about no trip, filtered by table like a master pull — shared master data for every account, an owner-only row's (a series) for its owner, who is the only one who writes it. Authenticated, not membership-scoped |
| `DELETE /master/tags/{id}` · `DELETE /master/items/{id}` · `DELETE /master/templates/{id}` · `DELETE /master/template-items/{id}` | FR-24.16 — implemented (**ADR-038**): delete one master row without composing a mutation. The handler holds no rule — it mints the `mutation_id` and a fresh server HLC and hands an ordinary `op: "delete"` to the same `ApplyMasterMutation` the push calls, so FR-24.3's retire-or-remove decision, the authorization and the `change_log` entry are reached exactly where they already were. Answers `{outcome, retired, pull_hint:{next_cursor}}`; **`retired` is the half the status code cannot carry** — FR-24.3 keeps a row something still resolves against, so a `200` does not always mean the row is gone, and a caller cleaning up would otherwise have to pull the partition back down to find out. Authenticated, not membership-scoped, like the master push. `404 not_found` for an unknown id — deliberately not an applied delete of nothing, because a script working through a list has to tell a row it removed from one it never had. **The app does not call these**: it writes through the push above, because its writes have to survive being offline and Local Mode has no server at all (invariant 5) — the two doors differ in transport and share the rule. Four tables only; `trips`, their membership and their series are deliberately not reachable by a path parameter |
| `POST /master/items/{id}/prune` | FR-5.8 — implemented (**ADR-065**): delete an inventory item **only if nothing uses it** — no `template_items` position, no `trip_items` row, no `item_dependencies` row bringing it as another item's companion (`item_id`; its own list, where it is `depends_on_item_id`, goes with it) — and otherwise leave it **exactly as it was, never retired**. The app calls it when a packing-list removal becomes final and the device saw no other use; the push's delete cannot serve, because it answers a use by retiring (FR-24.3) and a device holds only the trips it has opened. Runs the ordinary master pipeline under a partition whose write gate adds the "still used" check, inside the deleting transaction; a kept item is neither re-logged nor stamped. Answers `{pruned, pull_hint:{next_cursor}}` — `pruned: false` both for a used item and for one already gone, with `next_cursor` 0, since neither changed anything. Authenticated, not membership-scoped, like the master push. The client calls it only after the trip delete has been answered (`whenSent`), because the master queue otherwise drains first and the row being removed would count as its use |

All RPC results materialize as ordinary `change_log` entries — clients see the outcome through the normal pull, never
through the RPC response body (P-1). RPC responses return only `{ok, pull_hint}` plus operation-specific metadata (e.g.,
import summary). **Decided: template changes use lazy discovery** — there is no `template.changed` WebSocket event; a
consumer of a shared template sees edits the next time it pulls its own master partition, keeping the event catalog (§7)
minimal and the footprint goal (NFR-4.3) intact.

## 9. Error Model & Limits

* Errors: `{ "error": { "code": …, "message": "…", "field": "…" } }` with matching HTTP status (404/403/422/409). **The
  list of codes is not in this document** (NFR-4.14/ADR-026): it is `ErrorCode` in `internal/api/wire.go`, generated
  into the client as a union and a frozen `ERROR_CODE` object, so a code exists once and both sides are checked against
  it — a hand-kept list here drifts. Prose about *why* an error is raised stays here; the vocabulary is generated.
* Limits: push batch ≤ 200 mutations; pull limit ≤ 1000; **push body ≤ 8 MB, every other JSON body ≤ 64 KB**, both
  answered `413 payload_too_large`; WebSocket idle timeout 5 min with client ping — **implemented on both sides**. The
  client sends `{"ping": true}` every 30 s on an open socket and treats *any* frame within 10 s as life; a ping nothing
  answers closes the socket on the client's side and starts the §7 redial, which is the only way a half-open connection
  (a phone that changed networks, a killed proxy worker) is ever noticed — a dead TCP peer fires no event. The server
  gives every read a 5-minute deadline and closes a connection that stays silent past it, unregistering it from the hub
  — so the G-10 presence list stops carrying devices that left without saying so. App-level rather than protocol pings
  because a browser cannot send the latter, and because the client needs a frame it can *see* to know the connection is
  still two-way. A reverse proxy's idle timeout therefore only has to exceed 30 s.
* **Why a body limit beside the batch cap.** The batch cap is not the same promise —
  a mutation's `fields` are free-form JSON, and 200 of them are counted only once the envelope is already in memory.
  The two caps differ because their bodies do: a push carries a whole outbox chunk, while every other body is
  fixed-shape, and two of those endpoints (`/auth/token`, `/auth/refresh`) answer before anyone has proved who they
  are. 8 MB is set far above what a device can produce — a full batch of 200 trip_items rows with every syncable
  column set measures around 200 KB — because §5 has the outbox park a 4xx permanently: a limit a real client could
  reach would cost the user the whole chunk. The two binary uploads keep their own, tighter limits (ADR-002).

* `GET /health` unauthenticated for container health checks: `200` when a row is read from the database
  within 3 s, `503` when not, with an empty body either way. Not an integrity check.

## 10. Versioning & Compatibility

* Path-versioned (`/api/v1`). Additive changes (new fields/tables in pull rows) are non-breaking — clients must ignore
  unknown fields and tables (forward compatibility for staggered app updates).
* The server rejects pushes referencing unknown tables/fields with `validation`, ensuring old servers fail loudly
  against newer clients.

---

## Decisions (Resolved)

Every decision is recorded in its owning section:
field-group granularity (§6, no `mode`+`state` grouping), the end of a claim (§7: by a person, never by a clock —
ADR-028), and master-partition scope for shared templates (§8, lazy discovery). No open decisions remain in this
document.
