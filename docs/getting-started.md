# Getting Started

From nothing to a running JIT-Pack in four steps, on your own machine, with no identity provider and no DNS. The stack you end up with is the repository's own local test stack: one container, running `jitpackd`, which serves both the client and the API.

```
browser ──▶ jitpackd (:3000) ──┬──▶ /            the client, static files
                               ├──▶ /api, /ws    the API and the sync socket
                               └──▶              /data/jitpack.db
```

One server means one origin, and that matters: the API sets no CORS headers and the sync WebSocket rejects cross-origin handshakes, so the client and the API must share a hostname. See [Installation](installation.md#putting-a-reverse-proxy-in-front) for what that means once you put this behind a real domain and TLS.

You need Docker with the Compose plugin, and Git. Nothing else — the image builds Go and Node internally.

## Step 1 — Start the stack

```bash
git clone https://github.com/polandy/JIT-Pack.git
cd JIT-Pack
docker compose up --build
```

The first run compiles both halves — the Vue client and the Go binary — so give it a few minutes. It brings up one container, `jitpack-dev-app`, published on port 3000.

The backend is configured for **single-user mode** through two environment variables in `docker-compose.yml`:

```yaml
JITPACK_SINGLE_USER: "true"
JITPACK_LOCAL_USER_ID: "local"
```

`JITPACK_SINGLE_USER=true` is what selects the mode, and `JITPACK_LOCAL_USER_ID` is mandatory alongside it — the server refuses to start without it, because it needs an identity to attribute every request to. That is the entire configuration. No session secret, no OIDC client, no identity provider: authentication and trip-membership checks are bypassed, and everything you create belongs to the user `local`.

!!! warning "Single-user mode has no authentication at all"
    There is no login, no token check and no per-user separation — anyone who can reach the port is that user. It is meant for a personal instance on a trusted network. Before exposing JIT-Pack to the internet, move to [multi-user mode with an identity provider](authentication.md).

## Step 2 — Confirm it started cleanly

A healthy backend logs a short block of `INFO` lines within the first second and then goes quiet. With the `docker-compose.yml` above it looks like this:

```
2026/10/27 13:33:38 INFO link previews on: pasted links' pages are read from the internet (FR-29.16, JITPACK_LINK_PREVIEWS=false turns this off)
2026/10/27 13:33:38 INFO map tiles on: devices fetch them from swisstopo and OpenStreetMap (FR-29.17, JITPACK_MAP_TILES=false turns this off)
2026/10/27 13:33:38 INFO timetable on: devices search transport.opendata.ch for connections (FR-29.18, JITPACK_TIMETABLE=false turns this off)
2026/10/27 13:33:38 INFO routing on: devices ask https://brouter.de/brouter for paths when a route is edited (FR-29.20, JITPACK_ROUTING=false turns this off)
2026/10/27 13:33:38 INFO starting in single-user mode user=local
2026/10/27 13:33:38 INFO serving the client web_root=/srv/web
2026/10/27 13:33:38 INFO task reminders daily at 06:00 UTC (FR-7.11)
2026/10/27 13:33:38 INFO listening addr=:8080
```

The number of lines depends on your configuration, so read them by what they say rather than by counting:

- **Feature lines come first**, one for each optional feature that is on. Link previews, map tiles, the timetable and route planning are on by default, so a fresh instance prints those four; turning one off removes its line. The [release check](configuration.md#release-check), [instance admins](configuration.md#instance-admins) and the [currency](configuration.md#currency) add a line each only once you set them.
- **The mode line** confirms the mode and echoes the user id the server will stamp on your data. A multi-user instance prints `starting in multi-user mode` here instead.
- **`serving the client`** means this process also serves the web app. The container image always sets the web root; a bare binary started without `JITPACK_WEB_ROOT` serves only the API and skips this line.
- **The task-reminder line** shows when the [daily reminder](configuration.md#task-reminders) runs, in the container's time zone — `UTC` unless you set `TZ`.
- **`listening`** is always last and means the HTTP listener is up.

Nothing is logged per request — failed requests and refused changes are — so silence afterwards is the expected state, not a stall.

Two startup failures you might see instead, both fatal and both immediate:

- `config: JITPACK_LOCAL_USER_ID is required in single-user mode` — `JITPACK_SINGLE_USER` is `true` but the user id is missing.
- `config: JITPACK_SESSION_SECRET is required in multi-user mode …` — `JITPACK_SINGLE_USER` is not exactly the string `true`, so the server fell through to multi-user mode. Any other value, including `1` or `TRUE`, counts as off.

Now check it over HTTP:

```bash
curl -i http://localhost:3000/health
curl -s http://localhost:3000/api/v1/me
curl -i -H "Connection: Upgrade" -H "Upgrade: websocket" \
     -H "Sec-WebSocket-Version: 13" -H "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==" \
     -H "Origin: http://localhost:3000" \
     http://localhost:3000/ws
```

`/health` returns `200 OK` with an empty body, and only after reading from the database; `503` means that read failed or took more than 3 s. It is not an integrity check. `/api/v1/me` returns your identity as JSON — in single-user mode it answers without any credentials:

```json
{"user_id":"local","display_name":"Demo User","is_instance_admin":false}
```

The display name is a seeded default that you can change later in the app; the `user_id` is the value you configured.

The third is the sync WebSocket, and it answers `101 Switching Protocols`. It is worth running even though nothing in the four steps depends on it, because it is the one part of the stack that fails **silently**: the app loads and every screen works while live updates between devices never arrive. Send the `Origin` header exactly as shown — the handshake is only checked against it, so leaving it off turns this into a test that cannot fail. A `403` naming an `Origin` and a `Host` that differ means a proxy in front is not forwarding the address the browser used — which cannot happen in this stack, where nothing sits in front, but will the moment you add TLS; [Installation](installation.md#putting-a-reverse-proxy-in-front) has the rule.

## Step 3 — Open the app

Go to <http://localhost:3000>.

On first launch the client asks a one-time question per device: keep the data **local to this device**, or connect to a **server**. Choose **Server** and connect — the URL field already contains the address you are on:

```
http://localhost:3000
```

The client stores that URL and reloads. It then asks the server whether OIDC login is available; a single-user server answers that it is not, so the client skips the login screen entirely and drops you straight into the app. There is no password to set and no account to create — you are already the user `local`.

!!! note "Keep the origin, don't swap in the backend port"
    The pre-filled value is the address the browser itself is on — `http://localhost:3000`. Should you ever change it by hand, it must stay that origin. The container listens on 8080 internally and the stack publishes it as 3000; a page served on one port talking to another would be blocked by the browser, and the WebSocket handshake would be refused.

!!! tip "On a large screen"
    The layout follows the window's width. On a phone the sections are tabs at the bottom, except inside a trip and while you create one: there the arrow at the top left leads back out. From 900 px wide they move to a narrow bar on the left. From 1200 px that bar becomes a labelled sidebar with *Settings* at its foot, and the top bar goes away: each screen's buttons, including *New trip* and *Add*, stand next to its title. Where another page of this manual speaks of the round **＋** at the bottom right, on such a wide window it is the orange button beside the title. The trip list then shows its active, planned and archived trips one below the other, the planned ones as cards, and a packing list puts its progress beside the list. A trip's excursions stand side by side as cards. Settings and forms keep a narrow column.

!!! tip "Who usually travels"
    Under **Settings → Default travellers** you list the people a new trip starts with; the list is kept on that device only. Each of them can carry the day their identity document expires: tap **Add document expiry date** under the name. Only the date is stored — no document number and no photo. It works without a server too, and nothing warns about it on a trip yet.

!!! tip "With a keyboard"
    Press `/` to search the screen you are on: the trip list, the templates, a packing list, an excursion's list or the inventory. While you are typing in a field, `/` is just a character. On a wide window (from 1200 px) the *Search* button shows the key.

## Step 4 — Know where your data is

Everything lives in a single SQLite file inside the `data` volume, at `/data/jitpack.db`. It survives `docker compose down` and is recreated empty if you ever remove the volume. The schema migrates itself on startup, so pulling a newer version needs no migration step from you.

```bash
docker compose down          # stops the container, keeps the data
docker compose up -d         # back up, same database
```

## What's next

You now have a working single-user instance built from source. For anything longer-lived:

- **[Easy Setup](easy-setup.md)** — accounts for a household, with Pocket ID as the identity provider.
- **[Installation](installation.md)** — running the published image instead of a local build, and the reverse-proxy configuration for a real hostname (Traefik and nginx), including the `Host` header rule that quietly breaks sync when it is missing.
- **[Configuration](configuration.md)** — the full set of environment variables.
- **[Authentication](authentication.md)** — switching to multi-user mode, where accounts come from your own OIDC identity provider.
