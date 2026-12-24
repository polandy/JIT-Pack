# Configuration — Reference

JIT-Pack's server, `jitpackd`, is configured entirely through environment variables — there is no config file and no command-line flag. Every value is read once at startup, so a change needs a restart.

This page is the full reference. For how the modes below differ and how to wire up an identity provider, see [Authentication](authentication.md); for getting the binary or container running in the first place, see [Installation](installation.md).

---

## All variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `JITPACK_LISTEN` | no | `:8080` | Address the HTTP server binds to, in Go's `host:port` form. `:8080` listens on every interface; `127.0.0.1:8080` restricts it to loopback, which is what you want behind a reverse proxy. In single-user mode, any address beyond loopback logs a `WARN` at startup, because that mode authenticates nobody. |
| `JITPACK_DB_PATH` | no | `jitpack.db` | Path to the embedded SQLite database file. Created if it does not exist. The default is **relative to the working directory** — always set an absolute path in a container or systemd unit. |
| `JITPACK_SKIP_MIGRATION_SNAPSHOT` | no | `false` | The literal string `true` lets an upgrade change the database without first [writing a snapshot of it](backup.md#the-snapshot-an-upgrade-writes). Anything else — unset included — means the snapshot is written, and a start that cannot write it stops. |
| `JITPACK_SINGLE_USER` | no | `false` | The literal string `true` selects [Single-User Mode](authentication.md#single-user-mode). Any other value — including `1`, `TRUE` and `yes` — leaves the server in multi-user mode. |
| `JITPACK_LOCAL_USER_ID` | in single-user mode | — | The user id every request is attributed to in Single-User Mode. The row is seeded at startup so trip and membership foreign keys resolve. Ignored in multi-user mode. |
| `JITPACK_SESSION_SECRET` | in multi-user mode | — | HMAC key signing the HS256 session tokens JIT-Pack issues for its own API. See [Generating the session secret](#generating-the-session-secret). Ignored in single-user mode. |
| `JITPACK_OIDC_ISSUER` | with OIDC | — | Your identity provider's issuer URL, e.g. `https://auth.example.com`. Every other endpoint is discovered from it. Must match the IdP's advertised issuer **exactly** — see [The issuer string must match exactly](#the-issuer-string-must-match-exactly). |
| `JITPACK_OIDC_CLIENT_ID` | with OIDC | — | The client id registered for JIT-Pack at the IdP. |
| `JITPACK_OIDC_CLIENT_SECRET` | with OIDC | — | The client secret. JIT-Pack is a confidential client — the secret stays server-side and is never handed to the app. |
| `JITPACK_ADMIN_EMAILS` | no | — | Comma-separated e-mail addresses that hold the instance-admin role, matched case-insensitively against the **verified** address the IdP reports. See [Instance admins](#instance-admins). |
| `JITPACK_PUSH_CONTACT` | no | — | Operator contact for Web Push, used as the VAPID `sub` claim shown to push services, e.g. `mailto:ops@example.com`. The VAPID keypair itself is generated and persisted on first use — there is nothing else to configure. |
| `JITPACK_WEB_ROOT` | no | — | Directory holding the built client, served on the same origin as the API. The published image sets it to `/srv/web`, so a container needs nothing here. Unset, the server answers the API alone — the shape for a deployment whose own web server or CDN serves the static files. A path with no `index.html` in it is a **startup error**, not a white page. |
| `JITPACK_UPDATE_CHECK` | no | `false` | The literal string `true` lets the server ask GitHub once a day whether a newer release exists, and Settings then says so. Anything else — unset included — means the instance makes no release check. See [Release check](#release-check). |
| `JITPACK_LINK_PREVIEWS` | no | on | When somebody pastes a link into an idea, the server reads that page for its title, description and picture. `false` turns it off; unset or `true` leaves it on; any other value is a **startup error**. See [Link previews](#link-previews). |
| `JITPACK_MAP_TILES` | no | on | The maps of [GPX tracks](ideas.md#gpx-tracks) show swisstopo's or OpenStreetMap's map behind the line, which each device fetches from them itself. `false` turns that off; unset or `true` leaves it on; any other value is a **startup error**. See [Map tiles](#map-tiles). |
| `JITPACK_TIMETABLE` | no | on | When somebody adds a [connection](day-plan.md#adding-a-connection), their device can search the Swiss public-transport timetable at transport.opendata.ch. `false` turns that off; unset or `true` leaves it on; any other value is a **startup error**. See [Timetable](#timetable). |
| `JITPACK_ROUTING` | no | on | When somebody [edits or draws a route](ideas.md#changing-a-route-or-drawing-one), their device asks a BRouter route planner for the way along the paths. `false` turns that off; unset or `true` leaves it on; any other value is a **startup error**. See [Route planning](#route-planning). |
| `JITPACK_ROUTING_URL` | no | `https://brouter.de/brouter` | The BRouter the devices ask, for example one you run yourself. It must be an `http` or `https` address; anything else is a **startup error**. |
| `JITPACK_TASK_REMINDER_TIME` | no | `06:00` | The time of day, as `HH:MM`, at which the server reminds people of the tasks and shopping-list entries due tomorrow and today (a task with a time of its own is reminded at that time on its day). It is read in the server's time zone — in the published image UTC unless you set `TZ` (for example `TZ=Europe/Zurich`). See [Task reminders](#task-reminders). |
| `JITPACK_CURRENCY` | no | — | The currency your item values are in, as a three-letter ISO 4217 code such as `CHF` or `EUR`. Amounts are shown with it everywhere they appear. Leave it unset and amounts stay bare numbers. See [Currency](#currency). |

Trailing slashes on `JITPACK_OIDC_ISSUER` are stripped before use, so `https://auth.example.com/` and `https://auth.example.com` are equivalent.

---

## Valid combinations

The server runs in one of three shapes, selected purely by which variables you set. `LoadConfig` rejects anything else before the database is even opened.

### Single-user

```bash
JITPACK_SINGLE_USER=true \
JITPACK_LOCAL_USER_ID=andy \
JITPACK_DB_PATH=/data/jitpack.db \
  jitpackd
```

`JITPACK_LOCAL_USER_ID` is the only additional requirement. `JITPACK_SESSION_SECRET` and the OIDC variables are not read at all in this mode — no session is ever issued, because no request is ever authenticated. Everything else about this mode, including what it means for exposure, is in [Authentication → Single-User Mode](authentication.md#single-user-mode).

### Multi-user with OIDC (the production shape)

```bash
JITPACK_SESSION_SECRET=$(openssl rand -hex 32) \
JITPACK_OIDC_ISSUER=https://auth.example.com \
JITPACK_OIDC_CLIENT_ID=jitpack \
JITPACK_OIDC_CLIENT_SECRET=… \
JITPACK_ADMIN_EMAILS=you@example.com \
JITPACK_DB_PATH=/data/jitpack.db \
  jitpackd
```

The three `JITPACK_OIDC_*` variables are **set together or not at all** — setting one or two of them is a startup error. With all three present, the server fetches the discovery document, loads the JWKS, and enables the login broker. The matching IdP client configuration is in [Authentication → Setting up Authelia](authentication.md#setting-up-authelia).

### Multi-user without OIDC

Leaving all three OIDC variables empty while setting `JITPACK_SESSION_SECRET` is valid and starts the server with authentication enabled but **no login flow**: it accepts HS256 tokens minted elsewhere with the same secret, and `GET /api/v1/auth/config` answers `501 not_configured` so the app offers no sign-in button.

!!! warning "Not a production configuration"
    Without the broker there is no login, no account provisioning and no way to earn the instance-admin role from `JITPACK_ADMIN_EMAILS` — anyone holding a token signed with the session secret is whichever user its `sub` names. This shape exists for tests and scripted deployments. Run either Single-User Mode or the OIDC shape instead.

---

## What fails fast at startup

`jitpackd` exits non-zero on any of these rather than starting in a half-configured state. The message is written to the log with the prefix shown.

| Condition | Message |
|---|---|
| Single-user mode without a local user id | `config: JITPACK_LOCAL_USER_ID is required in single-user mode` |
| Multi-user mode without a session secret | `config: JITPACK_SESSION_SECRET is required in multi-user mode (it signs the sessions JIT-Pack issues, see ADR-007)` |
| One or two of the three OIDC variables set | `config: JITPACK_OIDC_ISSUER, JITPACK_OIDC_CLIENT_ID, and JITPACK_OIDC_CLIENT_SECRET must be set together` |
| `JITPACK_TASK_REMINDER_TIME` is not a time of day such as `06:00` | `config: JITPACK_TASK_REMINDER_TIME must be a time of day such as 06:00, or unset` |
| `JITPACK_LINK_PREVIEWS` is neither `true` nor `false` | `config: JITPACK_LINK_PREVIEWS must be true or false, or unset (on)` |
| `JITPACK_MAP_TILES` is neither `true` nor `false` | `config: JITPACK_MAP_TILES must be true or false, or unset (on)` |
| `JITPACK_TIMETABLE` is neither `true` nor `false` | `config: JITPACK_TIMETABLE must be true or false, or unset (on)` |
| `JITPACK_ROUTING` is neither `true` nor `false` | `config: JITPACK_ROUTING must be true or false, or unset (on)` |
| `JITPACK_ROUTING_URL` is not an `http(s)` address | `config: JITPACK_ROUTING_URL must be an http(s) address, got "…"` |
| The database file cannot be opened or migrated | `store: …` |
| The snapshot before a migration cannot be written | `store: store: no snapshot before the migration of … at schema level N: …`, followed by what to do |
| Discovery document's `issuer` differs from the configured one | `oidc discovery: OIDC discovery issuer mismatch: document says "…", configured "…"` |
| Discovery document missing an endpoint JIT-Pack needs | `oidc discovery: OIDC discovery document lacks authorization_endpoint` (likewise `token_endpoint`, `jwks_uri`, `userinfo_endpoint`) |

The last two are a wrong IdP configuration, and waiting does not fix them, so the server stops. They are checked as soon as the IdP first answers, which is usually at startup. If the IdP was unreachable then, it can be a few seconds later.

### An unreachable IdP does not stop the server

If the IdP cannot be reached when the server starts, the server starts anyway. That covers an issuer that times out, answers non-200 (a reverse proxy restarting in front of it typically answers 404), or serves something other than the discovery document, and a JWKS that cannot be fetched. It serves the app, `/health` and every request from users who are already signed in. It keeps fetching the discovery document and the JWKS in the background, after 1 s, 2 s, 4 s and so on, up to once a minute, and logs each failed attempt:

```
level=WARN msg="OIDC login unavailable: the issuer could not be resolved; retrying" issuer=https://auth.example.com attempt=1 retry_in=1s error="fetch OIDC discovery: https://auth.example.com returned 404"
```

It logs once when login works:

```
level=INFO msg="OIDC login ready" issuer=https://auth.example.com attempts=3
```

Until then, the login endpoints answer `503` with the error code `idp_unreachable`. Nobody can sign in, and nobody is signed in unchecked: the server never accepts a login it has not verified against the IdP's signing keys. Signed-in users keep their sessions — the app treats the 503 as a temporary outage. Once running, an IdP outage does **not** log anyone out either; see [Authentication → An IdP outage is not a logout](authentication.md#an-idp-outage-is-not-a-logout).

A successful start logs which shape it picked, right after the lines for the optional features that are on, so that line tells you what you actually got after a restart:

```
INFO starting in single-user mode user=andy
INFO starting in multi-user mode oidc_broker=https://auth.example.com
INFO starting in multi-user mode (externally minted session tokens)
```

---

## Generating the session secret

`JITPACK_SESSION_SECRET` is used verbatim as the HMAC key for the access tokens JIT-Pack signs. Generate 32 random bytes:

```bash
openssl rand -hex 32
```

- **No minimum length is enforced.** A short or guessable value is accepted at startup and lets anyone forge a token for any user id, so treat it exactly like a password — from your secret store, never in the compose file.
- **Changing it invalidates every issued access token immediately, and signs every OIDC user out at their next refresh.** The identity provider's refresh token, which JIT-Pack keeps per session to re-check the account, is stored encrypted with a key derived from this secret; under a new secret it cannot be read, so the session ends and the user logs in again once.
- It signs *JIT-Pack's own* tokens only. It is unrelated to `JITPACK_OIDC_CLIENT_SECRET`, and there is nothing to share with the IdP.
- **Changing it also revokes every API token**, which is the only way to revoke one — see [API Tokens](api-tokens.md#revoking-tokens).

---

## The issuer string must match exactly

At startup the broker fetches `{JITPACK_OIDC_ISSUER}/.well-known/openid-configuration` and compares the document's own `issuer` field against what you configured. On any difference it refuses to boot:

```
oidc discovery: OIDC discovery issuer mismatch: document says "https://auth.example.com", configured "https://auth.example.com:443"
```

This is a byte-for-byte string comparison, not a URL equivalence check, so all of these are mismatches even though they reach the same server: a different scheme, an explicit default port, a differing host case, or an extra path segment. Only a trailing slash is forgiven, because it is stripped first.

Take the value from the IdP itself rather than typing what you think it should be:

```bash
curl -s https://auth.example.com/.well-known/openid-configuration | jq -r .issuer
```

!!! warning "The mismatch check is what makes login trustworthy"
    The same string is later required as the `iss` claim of every ID token the broker validates. If the check could be relaxed, a misrouted URL would silently wire the broker to a different identity provider and it would still appear to work. When the check fires, fix the configured value — there is no way to skip it.

---

## Currency

Item values are stored as a plain amount. `JITPACK_CURRENCY` says what that amount is *in*:

```bash
JITPACK_CURRENCY=CHF
```

Every place that shows a value — the inventory, an item's details, the trip analytics — then shows it with that currency, formatted the way the region of each device expects: `CHF 1'250.00` on a device in Switzerland, `1.250,00 CHF` on one in Germany — whatever language the app is set to.

Three things worth knowing before you set it:

- **It only labels; it never converts.** The amounts already in your database are not touched and not recalculated. If you have been typing francs and you set `EUR`, every number stays exactly as it was and simply reads as euros — which would be wrong. Set the currency you have actually been using.
- **It applies to the whole instance.** There is no per-person setting, because one database holds one set of amounts.
- **A typo stops the server.** `JITPACK_CURRENCY=EURO` or `JITPACK_CURRENCY=€` refuses to start, and says so. That is deliberate: the alternative is a server that starts fine and quietly shows no currency at all, leaving you to guess why.

Leaving it unset is a normal choice. Amounts then appear as bare numbers, exactly as they did before this setting existed.

## Release check

JIT-Pack never tells you that a new version exists unless you ask it to:

```bash
JITPACK_UPDATE_CHECK=true
```

With it set, the server asks GitHub for the newest release **at most once a day**, and only when somebody actually opens **Settings → About** — an instance nobody looks at makes no request at all. The answer appears as one line under the version:

- **`v0.10.0 available`**, with a link to that release's notes. Pulling it is [an upgrade](upgrades.md), with everything that page says about doing it deliberately.
- **`Up to date`**, with the time the answer was obtained — so you can tell a fresh confirmation from a stale one.
- **`Update check unreachable`**, if the request did not get through. That is not an error on your side: an instance without outbound internet access can only ever report this, which is a good reason to leave the setting off there.

Four things worth knowing:

- **It is a line, not a notification.** Nobody is nagged, and nothing pops up — including for the people using the instance, who cannot pull a new image anyway.
- **What GitHub gets to see.** The request asks a public question about a public repository, and carries nothing about your data or the people using it. It does identify itself the way HTTP clients do — `User-Agent: jitpackd/<your version>` — so what is visible on the other side is that an address running this version asked, once a day.
- **It only works on a released image.** The check compares the release tag the image was built from, so `ghcr.io/polandy/jit-pack:0.7.0` can answer and a server you built yourself from a working copy cannot — that one simply shows no line. The startup log names the build so you can see which case you are in.
- **The version in the app is not this.** The banner that offers to apply a waiting update is about the app in your browser catching up with the server you already run. This line is about the server itself being behind.

## Link previews

When somebody pastes a link into an [idea](ideas.md), the server opens that page and takes its title, a short description and its picture to fill the idea in. This is **on unless you turn it off**, and it is the one request your instance makes to the internet without you having asked for it:

```bash
JITPACK_LINK_PREVIEWS=false
```

What to know before you decide:

- **The website sees your server.** The request comes from your instance's address and says `User-Agent: JIT-Pack link preview`. It carries nothing about the trip or the people on it — only the address that was pasted.
- **It cannot reach into your network.** The server fetches only public internet addresses on the ordinary web ports (80 and 443). A link to your router, your NAS, your identity provider, `localhost` or any other private address — directly, through a redirect, or through a name that resolves there — is refused, and the app simply leaves the idea as typed.
- **Only people on a trip can make it fetch.** The request is part of the trip, so a stranger cannot use your server to open pages.
- **It is small and short.** At most 1 MiB of the page, read within eight seconds, and a 4 MiB picture, within fifteen more. A page that builds itself with JavaScript or turns away unknown visitors gives nothing, and nothing is filled.
- **Local mode has no preview**, since there is no server to ask.

With it off, pasting a link keeps it as a link — exactly as before.

## Map tiles

A [GPX track](ideas.md#gpx-tracks) on an idea is drawn on a map: swisstopo's Landeskarte inside Switzerland,
OpenStreetMap elsewhere. The map pieces — *tiles* — are fetched **by each person's device, directly from swisstopo
(`wmts.geo.admin.ch`) and OpenStreetMap (`tile.openstreetmap.org`)**, not through your server. This is **on unless you
turn it off**:

```bash
JITPACK_MAP_TILES=false
```

What to know before you decide:

- **Those services see the device.** They learn its internet address and which part of the map it shows — roughly,
  where the track is. Nothing else about the trip, the idea or the people on it is sent.
- **Your server is not involved.** It never fetches a tile, so turning this off changes nothing about what your
  server contacts — only what the devices of the people using it do.
- **With it off,** every map shows the tracks' lines on a plain background, the way it does on a device that is
  offline. The figures, the times and the download stay.
- **Local mode** has no administrator and always shows the map.

## Timetable

When somebody adds a [connection](day-plan.md#adding-a-connection) — to the day plan, or as the way there or back of
an [excursion](excursions.md#there-and-back) — the sheet opens with a **search of the Swiss timetable**. Each person's
device asks **transport.opendata.ch** for stops and connections **directly, not through your server**. This is **on
unless you turn it off**:

```bash
JITPACK_TIMETABLE=false
```

What to know before you decide:

- **The service sees the device.** It learns its internet address and the stops and times searched for — and, on an
  excursion, the coordinates of the route's start, to find the nearest stop. Nothing else about the trip or the people
  on it is sent.
- **Your server is not involved.** Turning this off changes only what the devices of the people using it do.
- **With it off,** the sheet offers the SBB link and the hand fields alone, as before. A connection abroad is entered
  that way in any case, since the service knows Swiss stops.
- **Offline,** the search is not offered. **Local mode** has no administrator and always offers it when online.

## Route planning

When somebody [edits or draws a route](ideas.md#changing-a-route-or-drawing-one), the way between two points they set
**follows the paths**. Each person's device asks a **BRouter** route planner for it — by default the free public one
at `brouter.de`, which plans on OpenStreetMap's maps — **directly, not through your server**. This is **on unless you
turn it off**:

```bash
JITPACK_ROUTING=false
```

What to know before you decide:

- **The route planner sees the device.** It learns its internet address and the two points of each stretch asked
  for. Nothing else about the trip, the idea or the people on it is sent.
- **The heights of a straight stretch** come from swisstopo's height service, the same provider as the Landeskarte.
  Editing needs the map, so with [map tiles](#map-tiles) off nobody can edit a route at all.
- **With it off,** routes can still be edited and drawn, but points are joined by straight lines, and the editor says
  why.
- **Your own BRouter.** If you run one, point the devices at it — they then ask nobody else for paths:

  ```bash
  JITPACK_ROUTING_URL=https://brouter.example.com/brouter
  ```

  It needs the profiles `hiking-mountain` and `trekking`, which a standard BRouter ships.
- **Local mode** has no administrator and asks the public BRouter.

## Task reminders

A task can carry the day it is due, and so can an entry on a trip's shopping list. Once a day the server reminds
whoever the task is for — and everyone on the trip of a due purchase: **the day before, and on the day itself**. A
task given a time of its own is reminded on its day at that time instead, in the same zone; the reminder the day
before still comes at the daily time and names it. Nothing is sent again once the day has passed — the task then shows as *Überfällig* in the app.

```bash
JITPACK_TASK_REMINDER_TIME=07:30   # default 06:00
TZ=Europe/Zurich                   # the zone that time is read in; the image is UTC without it
```

- **Who is reminded.** The person the task is handed to; a task nobody has been handed goes to everyone on the trip.
  Tasks of an archived trip are not reminded of.
- **Single-User instances are reminded too** — the reminder is nobody's act, so it is the one notification a
  single-user instance sends. It reaches a closed app through push like any other notification (see
  [Notifications & Push](notifications.md)).
- **A restart does not repeat or lose it.** The server records the day it last sent the reminder. Started after the
  time, it sends that day's reminder at once; restarted again the same day, it sends nothing more. For tasks with a
  time it records the last minute it looked at: whatever fell due while it was down that day is sent on start-up —
  not a past day's, though. A time moved later is reminded again; one set to a minute already gone is not.
- **The startup log says when**, e.g. `task reminders daily at 06:00 CEST (FR-7.11)` — the zone is whatever `TZ`
  resolved to, `UTC` when it is unset, so this line tells you whether `TZ` took.

The app itself has no setting for this: the time is the instance's. Each person can switch the reminder off in
**Settings** (*Fällige Aufgaben*).

## Instance admins

`JITPACK_ADMIN_EMAILS` is the declarative allowlist of instance admins:

```bash
JITPACK_ADMIN_EMAILS="you@example.com, ops@example.com"
```

Entries are split on commas, trimmed, and matched case-insensitively. The address it is matched against is the one the IdP's UserInfo endpoint reports **and asserts as verified** — an unverified address never earns the role. The list is authoritative in both directions: removing an address revokes the role at that user's next login or token refresh.

Because the match happens inside the OIDC login broker, this variable only does anything in the OIDC shape. In Single-User Mode the implicit user is the only user; in the externally-minted-token shape no address is ever reported, so no role is ever stamped.

The exact timing, and the one case where the role is deliberately left untouched, are covered in [Authentication → Instance admins](authentication.md#instance-admins). What admins can actually do is in [User Management](user-management.md).

---

## How long a row stays reserved

Nothing to configure: a reservation lasts until a person ends it. What that means for a household, and how somebody else takes a row over, is in [Multi-user setup → Two people, one row](multi-user-setup.md#6-two-people-one-row).

---

## Request timeouts

Not configurable, listed here so you can size a reverse proxy against them: the HTTP server gives a request 10 seconds for its headers, 30 seconds to be read and 30 seconds to be answered, and closes an idle connection after 60 seconds. Sync, exports and picture or track transfers get five minutes each way instead, so a large upload over a slow mobile link still completes. Outbound calls to the IdP's token and UserInfo endpoints each have their own 10-second timeout, and a [link preview](#link-previews) has eight seconds for its page and fifteen for its picture.

JIT-Pack does not limit request rates itself. Put that in the reverse proxy if you want it (see [Installation → Putting a reverse proxy in front](installation.md#putting-a-reverse-proxy-in-front)).

Session lifetimes are likewise constants rather than configuration — 15 minutes for an access token, 90 days sliding for a refresh chain. Expired sessions are removed at startup and then once a day. See [Authentication → How a session works](authentication.md#how-a-session-works).
