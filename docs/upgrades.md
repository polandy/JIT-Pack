# Upgrades

**From 0.17.0 on, JIT-Pack upgrades its own database.** When a new version starts against a file an older one wrote, it applies the schema changes it is missing and carries on — no SQL to run, no export-and-import, nothing for you to do but pull the image and restart.

That holds from **0.15.0** onwards. 0.15.0 and 0.16.0 ship the same database layout — byte for byte, so they are one starting point rather than two — and anything written by them or later is carried forward. A database from **0.14.0 or earlier** is refused, with the instruction it has always carried:

```
store: database schema is stale: /data/jitpack.db was built from a schema this build cannot place
	it predates v0.15.0, the oldest release this build carries forward
	to keep it:      run the JIT-Pack version that wrote it, export under Settings -> Data, then upgrade and import
	to discard it:   rm /data/jitpack.db   and restart
```

Two other refusals exist, and both leave the file untouched as well:

- **A database from a newer version than the one you are starting.** Migrations only go forward. Start the newer version again, or restore the snapshot taken before the upgrade ([how](backup.md#restoring)) — which loses everything entered since it was taken, so keep a copy of the refused file.
- **A database from the pre-0.15 migration era** (its schema level is between 1 and 23). Treated like one from 0.14.0 or earlier.

**For a server instance, the message's "export … and import" is not a way to keep your data.** Settings → Data offers JSON and CSV there, and neither can be imported. The database file is the only complete backup of a server instance. To keep everything, stay on the version that wrote the file; the new version starts only with an empty database. Single trips and templates can be exported as [portable YAML](backup.md#portable-yaml-is-written-by-the-app) from their lists and imported again, but that moves lists, not the instance: accounts, photos and comments stay behind.

The refused file is never modified — not to "fix" it, not to stamp it. [Troubleshooting](troubleshooting.md#store-database-schema-is-stale) covers the message itself.

## What an upgrade does to your data

Before the first change, the server writes a [snapshot of the database](backup.md#the-snapshot-an-upgrade-writes)
beside it, without overwriting an older one. After a successful upgrade it keeps the newest two and deletes the older
ones. If it cannot write one, it does not start.

Nothing you have to undo. Each schema change runs in its own transaction, so a step either lands whole or not at all,
and the database records how far it got. If one fails, the instance stops with the error and stays on the level the
last whole step reached. Start the previous image again; if it refuses the file,
[roll back](backup.md#rolling-back-an-upgrade) to the snapshot.

**Back up anyway before pulling a new image** ([how](backup.md#wal-mode-back-up-all-three-files-or-use-a-proper-snapshot)). Not because the upgrade is expected to fail, but because a restore is the only thing that helps if it does, and a file backup costs a second.
The server's own snapshot stays on the same disk as the database, so it does not replace one.

## What a new version may start doing

Most upgrades change nothing you would notice from outside. Four did, and all are on unless you say otherwise:

- **Link previews.** From the version that brings them, a link pasted into an [idea](ideas.md) is read by your server — it fetches that page from the internet for its title, description and picture. It is the one request the instance makes without you having asked, and it cannot reach into your own network. If the instance should keep contacting nothing, set `JITPACK_LINK_PREVIEWS=false` **before** you start the new image. [Link previews](configuration.md#link-previews) says what a website sees.
- **Map tiles.** From the version that brings [GPX tracks](ideas.md#gpx-tracks), the devices of the people using
  your instance fetch map tiles from swisstopo and OpenStreetMap to draw a track's map. Your server contacts nobody
  for it. If the devices should not either, set `JITPACK_MAP_TILES=false`. [Map tiles](configuration.md#map-tiles)
  says what those services see.
- **Timetable search.** From the version that brings it, the sheet for a [connection](day-plan.md#adding-a-connection)
  searches the Swiss timetable: the devices of the people using your instance ask transport.opendata.ch for stops
  and connections. Your server contacts nobody for it. Set `JITPACK_TIMETABLE=false` to turn it off;
  [Timetable](configuration.md#timetable) says what the service sees.
- **Route planning.** From the version that lets people [edit a route](ideas.md#changing-a-route-or-drawing-one),
  their devices ask the public BRouter route planner for the way along the paths. Your server contacts nobody for
  it. Set `JITPACK_ROUTING=false` to turn it off, or `JITPACK_ROUTING_URL` to use your own;
  [Route planning](configuration.md#route-planning) says what the planner sees.

## Requests from other websites, push without a proxy, and removed admins

From the version that brings them, three protections can affect a setup that worked before:

- **The server refuses changes sent by another website's page.** If people reach the instance over **plain HTTP**
  through a proxy that rewrites the `Host` header, the app itself looks like another website and every change is
  answered `403`. Make the proxy [forward `Host` unchanged](installation.md#putting-a-reverse-proxy-in-front)
  **before** you upgrade. Direct access and HTTPS are not affected.
- **Push notifications go to public addresses directly.** An `HTTPS_PROXY` set for the container is no longer used
  for them, and a push service on a private address or another port than 443 is not reached. See
  [Notifications](notifications.md#what-the-server-needs-nothing).
- **A removed instance admin loses the role at start-up.** An account whose address is not in
  [`JITPACK_ADMIN_EMAILS`](configuration.md#instance-admins) is no longer admin once the new version starts, so
  check **before** you upgrade that the list names everyone who should stay one. If you missed somebody, add the
  address and restart; the role returns at that account's next login or token refresh.

## The container no longer runs as root

From the version that brings it, the image runs `jitpackd` as the unprivileged user `jitpack`, **uid and gid
10001**, instead of as root. A fresh named volume picks that owner up by itself. A volume or host directory an
**older** image wrote belongs to root, and the new image cannot write to it: it stops at start-up with an error
from opening the database (SQLite reports it as unable to open the file or as a read-only database).

Hand the data over once, with the instance stopped (`docker compose stop app`, or `docker stop jitpack`). Check the
name with `docker volume ls` first; a wrong name creates an empty volume and the command succeeds without changing your
data:

=== "Shipped compose stacks (deploy/)"

    ```bash
    # for deploy/multi-user-pocket-id the volume is multi-user-pocket-id_data
    docker run --rm -v multi-user_data:/data alpine chown -R 10001:10001 /data
    ```

=== "Quickstart (docker run)"

    ```bash
    docker run --rm -v jitpack-data:/data alpine chown -R 10001:10001 /data
    ```

The compose examples on the [Installation](installation.md) page name the volume `<folder>_jitpack-data`. If `/data` is a
host directory in your own setup, run `sudo chown -R 10001:10001` on that directory instead.

Then start the new image. Nothing else changes: the port stays 8080, the paths stay `/data` and `/srv/web`. If
your setup needs the old behaviour for a while, `user: "0:0"` in the compose service runs the image as root again.

## Pocket ID 3 in the Easy Setup stack

If you run the [Easy Setup](easy-setup.md) stack with Pocket ID v2, `git pull` now brings Pocket ID v3. It needs a backup and one command before it starts, so follow [Upgrading Pocket ID from v2 to v3](easy-setup.md#upgrading-pocket-id-from-v2-to-v3) **before** you pull.

## Sign-ins and the live connection

From the version that encrypts the identity provider's refresh token in the database, an older image cannot read
the tokens the new one wrote. Rolling back past it therefore signs everybody who uses your identity provider out
once; they sign in again and carry on. Nothing else in the file is affected.

The same version opens the live connection that carries other people's changes with a short-lived ticket instead
of the session in the address. A tab or installed app still running the previous version is refused that
connection until it reloads; its changes still sync, they only arrive at the next sync instead of at once.

## Knowing a new version is out

Nothing tells you by default. If you want the instance to say so, set [`JITPACK_UPDATE_CHECK=true`](configuration.md#release-check): **Settings → About** then carries a line naming the newest release, with a link to its notes. It asks GitHub at most once a day, only when somebody opens that screen, and only on an instance running a released image.

It is deliberately quiet — a line, never a notification — because pulling a new image is your decision, and the rest of this page is why it should stay one.

## Before you pull

1. **Take a file backup** of the database ([how](backup.md#wal-mode-back-up-all-three-files-or-use-a-proper-snapshot)). A `.db` file restores into the version that wrote it, so together with the old image tag it recreates the instance exactly as it was — that pair is your rollback.
2. **Rehearse on a copy** before the real file sees the new version. A backup only helps *after* something
   went wrong; a rehearsal tells you beforehand whether it will. Stop the instance, copy the database together
   with its `-wal` and `-shm` files, start the new image against the **copy** (`JITPACK_DB_PATH` pointing at it,
   and a different `JITPACK_LISTEN` so it does not collide with the running port), and read the log. It should
   say `schema migrated` for every step it took and then carry on to listen. That is the whole test: your file
   may not be the one anybody else has, and the only way to know that the migration fits *it* is to run it on it.
   Stop the rehearsal instance and delete the copy. If it refused, it named the reason and left the copy as it
   found it, which is exactly what it would have done to the real file.
3. Pull the new image and start it against the real file. The log says what it did:

   ```
   INFO snapshot written before the migration snapshot=/data/jitpack.db.before-0.db
   INFO schema migrated level=1 migration=001_columns_since_v0_16_0.sql
   ```

4. If it refuses instead, read which of the three refusals above it is. The file is untouched, so the image that wrote it still runs it.

If the upgrade went through and you want the old version back, follow [Rolling back an upgrade](backup.md#rolling-back-an-upgrade).

## Don't upgrade mid-trip

Pin the version **and the digest** before a trip and leave it pinned until you are back:

<!-- x-release-please-start-version -->
```yaml
image: ghcr.io/polandy/jit-pack:0.36.2@sha256:…   # imagetools inspect prints the digest
```
<!-- x-release-please-end -->

A tag alone can be rebuilt; the digest cannot change under you, so nothing — not a re-pulled tag, not a well-meaning auto-updater like Watchtower — can swap the server out while everyone depends on it. Upgrade after the trip. The upgrade itself is unattended now, but a restart is still a restart: somebody is mid-list, offline, with unsynced changes on a phone, and the minute the server is away is the minute they tap *sync*. The same logic applies to any auto-update mechanism — exclude JIT-Pack from it and upgrade deliberately, between trips.
