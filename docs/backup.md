# Backup & Export

## Everything is one file

JIT-Pack stores all of its state in **a single SQLite database file** at the path you set
in `JITPACK_DB_PATH` (default `jitpack.db`; the reference Docker setup uses
`/data/jitpack.db` on a mounted volume). There is no second data directory, no object
store, and no separate media folder.

That file holds your trips, items, tags, templates, travelers, containers,
comments, the sync change log, notifications, Web Push subscriptions, accounts, and
active sessions. It also holds every **image** — user avatars, item reference
photos and the pictures on ideas — and every **GPX file** on an idea, so backing up the file can never produce a
snapshot with a row pointing at a picture or a track that was not captured.

**Back up that file and you have backed up the instance.** Nothing else on the host is
state; the binary and the environment variables are your configuration.

## Local Mode: there is no file on a host

Local Mode keeps everything in the **browser's own storage** on one device — there is no
`jitpack.db` to copy and no server to ask. Nothing on the host is state, so the whole of
this page except this section is about the server modes.

Back it up from inside the app:

1. On the Trips screen, tap **Nur auf diesem Gerät** under the heading.
2. The sheet reports how much space the data uses and whether the browser has marked it
   **persistent**. If it has not, the browser is allowed to delete the data when space
   runs short, and that warning is the reason this backup matters.
3. Tap **Back up now**. You get one YAML file — `jitpack-backup-YYYY-MM-DD.yaml` —
   containing every trip and every template on the device, packing progress included —
   what is packed, and which shopping list a bought item came from, so the shopping
   screen's *bought* reveal still finds it after a restore. **Todos are not in it** —
   neither a trip's own tasks nor an item's preparation todos; a restored trip comes back
   without them. **Nor are trip notes** (see [Trip notes](trip-notes.md)) — neither the
   notes themselves nor who has ticked them; a restored trip comes back without either.
   A template's *tasks for the trip* are, because they belong to the template —
   their words — not the phase they are due in, and not their tag (see `trip_tasks:` below).
   **Nor is anything typed straight onto the shopping list** — the milk and bread under
   *„Eingetragen"*. Those entries belong to the shopping list, not to the packing list the
   file describes, and a restored trip's shopping list holds only what the packing list
   marks to buy. **Nor are [excursions](excursions.md)** — neither the excursions nor their
   lists; save one as a group first if you want to keep it. **Nor are meals** (see [Meal Plan](meal-plan.md)). **Nor are the trip's [ideas](ideas.md)** — nor their
   votes, comments, pictures and GPX tracks. **And *Packen abgeschlossen* is not in it either:** a restored trip's
   packing is open again, with the rows that were deliberately left behind still marked as
   such. Finish it again from the packing list's ⋮ if you want the note back.

   **Also not in it:** the [day plan](day-plan.md); a trip's season, transport and accommodation, so
   positions that depend on them are judged without them; the verdicts from
   [judging a trip](tasks-and-shopping.md#judging-a-trip-afterwards) (*Unnötig dabei*, *Zu viel*,
   *Hätte mit gemusst*) with their reasons; and the [packing note](tasks-and-shopping.md#noting-what-went-in)
   on a row.

Restore it through **⋮ → Import file** in the app bar on the Trips screen (portable import): pick the
backup file, and the app lists the documents it holds and imports them together. Items are
matched to what already exists **by name**, so restoring onto a device that still has data
merges rather than duplicates. A document the file no longer holds intact is listed as
*skipped* with the reason, and the rest still import. (A quote left open when editing the file by hand also hides every
document after it — close the quote and import again.)

Restored trips come back **in the status they were saved in** — an archived trip is
archived again, a running one is running — and the app takes you straight to the tab where
they are, so a restore never finishes on an empty list. An item that a trip took from your
inventory comes back as an inventory item, with its icon and the tags it was filed under; a
tag the device already has is reused rather than duplicated. Something you typed straight
onto a trip stays where it was, on the trip, and does not appear in your inventory.

A backup taken with an older version of the app carries no status, and its trips arrive in
**planning** as they always did.

**What you already have is not added a second time.** A trip is recognised by its **year
and its name**, a template and a group by their **name**, so restoring the same file twice —
or restoring a newer backup that overlaps an older one — leaves you with one of each. The
restore list marks such a document *Schon vorhanden* before you press the button, and after
the import the app tells you how many it left alone. That means a restore is safe to repeat
when you are not sure the last one finished.

The flip side is worth knowing before it surprises you: if you have **two different trips
with the same name in the same year** — or two different templates of one name — only the
first can be imported. Give one of them a different name in the file, and both come in. And
if you rename a trip in the app, a backup that still holds the old name will restore it
again as a second trip.

A trip that was built from groups keeps **following** them after a restore, and the
restore list says so next to it. What you already told a group carries over too: a change
you accepted stays in the trip's change log with the date it happened, and one you
declined is not offered again. A trip restored from an older backup file — one taken
before this existed — starts following its groups from scratch instead, so it may ask
again about a change you have already answered.

### A full copy of the device

The YAML backup leaves things out, as listed above. When you want **everything** on the
device — every row of every list, every item photo, idea picture and GPX track — save a
**full copy**: tap **Save a full copy** under *Back up now* in the status glyph's sheet, or
in the data section on **Settings**. You get one file, `jitpack-device-YYYY-MM-DD.json`.

Restore it on **Settings → Restore a full copy**, on a device in Local Mode. The app says
how many entries and photos or tracks the copy holds and that **everything on this device
is replaced** by it — this is not a merge — and reloads once you confirm. If the device
cannot store the copy, nothing is replaced and the app says so. A file that is not a full
copy, or is larger than 512 MiB, is refused; a YAML backup goes back in through *Import
file* instead.

The full copy is only for Local Mode devices. To move to a server, use the YAML backup
(below): a server imports that, not the full copy. After restoring a full copy, take a new YAML
backup before you move — the switch stays off until then.

### When the device stops saving

If the browser refuses to store a change — usually because the device is out of space —
the status glyph turns into a red warning, **Not saved**, and stays that way until you
reload. Tap it for what to do: take a YAML backup straight away (it is built from what is
on screen, so it still holds the change the device could not store), free up space, then
reload. A photo, picture or GPX track the device refuses is not added at all; add it again
once there is room.

### One tab at a time

Local Mode works in **one browser tab** at a time. Open the app in a second tab and it
says it is *open in another tab* instead of showing your data; close the first tab and the
second one takes over by itself. Two tabs writing the same storage would overwrite each
other's changes.

### Moving to a server

The same file is how you move to a server instance, and the app walks you through it on
the **Settings** screen, in the card *Move to a server* at the end of the data section.

Only what the file holds arrives there: trips, templates and the items they use. These stay
behind, and the card says so before you switch:

- inventory items that no trip or template uses;
- item photos, weights, values and companion items;
- trip series, and a trip's season, transport and accommodation;
- the verdicts from judging a trip, and packing notes;
- everything else listed as not in the file above, such as a trip's tasks, notes, your own
  shopping entries, excursions, ideas, the day plan and meals.

1. **Download a backup.** The same whole-device file as the status glyph's.
2. **Connect to a server.** The field is pre-filled with the address the app is running
   from, which is the right one for a self-hosted instance. The button stays disabled — and
   says why — while anything on the device is newer than the last backup, so take the
   backup right before you switch. Confirming reloads the app in Server Mode; on an
   instance with login you sign in first.
3. **Restore the backup.** A bar under the app bar asks you to finish the move: *Restore*
   opens the import screen for the file from step 1, and once it is imported the bar is
   gone. *Skip* is for starting fresh on the server — the app asks once, and your data
   then lives only in the file.

The data in the browser is left where it was. Server Mode never reads it, so it cannot get
mixed up with what is on the server; it simply stays until you clear the site's data.

You can also feed the file in from a shell with the
[import command](#importing-yaml-from-the-command-line) below.

!!! warning "The device is the only copy"
    Nothing syncs anywhere in Local Mode. A cleared browser profile, a reset device or a
    browser evicting the storage takes the data with it, and the last backup is what is
    left. The sheet always states how old the last one is, and Settings shows a reminder
    once it is more than 30 days old.

## Which names your installation uses

The commands below name a container and a volume, and those differ by how you installed:

| Installed with | Container | Volume with the database |
|---|---|---|
| `deploy/multi-user` | compose service `app` | `multi-user_data` |
| `deploy/multi-user-pocket-id` | compose service `app` | `multi-user-pocket-id_data` |
| the [quickstart](index.md#quickstart) (`docker run`) | container `jitpack` | `jitpack-data` |

Compose puts the project name, by default the folder's name, in front of a volume, so a stack you copied
elsewhere has another prefix. The compose examples on the [Installation](installation.md) page, the Traefik one
included, call the service `jitpack` and the volume `<folder>_jitpack-data`: put those names in the compose commands.

Run every `docker compose` command in the folder that holds the compose file. `/backups` stands for a
directory on the host that you choose. The volume commands for `deploy/` show `deploy/multi-user`.

!!! warning
    Check the name with `docker volume ls`; a wrong name creates an empty volume and the backup succeeds with
    nothing in it.

## WAL mode: back up all three files, or use a proper snapshot

The schema enables write-ahead logging (`PRAGMA journal_mode = WAL`), and that setting is
stored in the database file itself, so it stays in force across restarts. In practice this
means two sidecar files sit next to your database while the server runs:

```
/data/jitpack.db
/data/jitpack.db-wal
/data/jitpack.db-shm
```

Recently committed transactions may live only in the `-wal` file until a checkpoint folds
them back into the main file.

!!! warning
    Copying `jitpack.db` on its own while the server is running can silently give you a
    stale or torn backup — the committed writes still sitting in the WAL are simply not
    in it.

Pick one of these instead.

### Online snapshot with `jitpackd backup` (recommended)

The server binary takes a consistent snapshot of its own database while the server keeps
running:

=== "Shipped compose stacks (deploy/)"

    ```bash
    docker compose exec app jitpackd backup /data/snapshots/jitpack-$(date +%F).db
    ```

=== "Quickstart (docker run)"

    ```bash
    docker exec jitpack jitpackd backup /data/snapshots/jitpack-$(date +%F).db
    ```

It prints `snapshot written: <path>` and exits `0`. The result is a single self-contained file,
compacted, with no sidecars to copy beside it.

- The database it reads is the one `JITPACK_DB_PATH` names; inside the container that is already
  set. Running the binary without Docker, set the variable to the same value the server has.
- The path is the one the command sees, so in a container it lands on the data volume. Copy it
  off — a backup on the same disk shares its fate:

    === "Shipped compose stacks (deploy/)"

        ```bash
        docker compose cp app:/data/snapshots/jitpack-$(date +%F).db /backups/
        ```

    === "Quickstart (docker run)"

        ```bash
        docker cp jitpack:/data/snapshots/jitpack-$(date +%F).db /backups/
        ```

- A missing target directory is created. An existing file is **never overwritten**: the command
  exits `1` and leaves it as it is (`2` means the command line was wrong).
- A run that is killed midway can leave a partial file under the name you gave; delete it, it is
  not a backup.
- It only reads the database. A newer binary taking a snapshot does not upgrade it.

### With the `sqlite3` CLI

On the host of a server that runs without Docker, `sqlite3` does the same.
`.backup` takes a consistent snapshot of a live database and folds the WAL in for you, so
the result is a single self-contained file:

```bash
sqlite3 /data/jitpack.db ".backup '/backups/jitpack-$(date +%F).db'"
```

`VACUUM INTO` is an equally safe alternative and additionally compacts the result:

```bash
sqlite3 /data/jitpack.db "VACUUM INTO '/backups/jitpack-$(date +%F).db'"
```

Those two are for a database file you can reach directly, such as a binary running without Docker. The
JIT-Pack image ships no `sqlite3`, and every shipped example keeps the database in a named volume: on a version
without `jitpackd backup`, take the cold copy below there.

Both read a live database safely: SQLite's own locking keeps the server writing
while the snapshot is taken.

### Cold copy

Stop the server first, then copy the file. A clean shutdown checkpoints and removes the
sidecars, so a single file is all you need:

=== "Shipped compose stacks (deploy/)"

    ```bash
    docker compose stop app
    docker compose cp app:/data/jitpack.db /backups/jitpack-$(date +%F).db
    docker compose start app
    ```

=== "Quickstart (docker run)"

    ```bash
    docker stop jitpack
    docker cp jitpack:/data/jitpack.db /backups/jitpack-$(date +%F).db
    docker start jitpack
    ```

If you copy without stopping the server, copy **all three** files (`.db`, `.db-wal`,
`.db-shm`) together — and prefer one of the snapshot commands above, which does not
depend on getting that right.

### The Easy Setup stack has a second volume

With `deploy/multi-user-pocket-id`, the accounts and passkeys live in Pocket ID's own volume, and the JIT-Pack
database does not contain them. Back that volume up too, with Pocket ID stopped for the moment it takes:

```bash
docker compose stop pocket-id
docker run --rm -v multi-user-pocket-id_pocket-id-data:/d:ro -v /backups:/b alpine \
  tar czf /b/pocket-id-data-$(date +%F).tar.gz -C /d .
docker compose start pocket-id
```

The `pocket-id-cache` volume needs no backup. Keep the stack's `.env` with the archive: it holds the
encryption key Pocket ID needs to read its data.

### What a scheduled backup must get right

There is no built-in scheduler; recurring backups are your host's job, with whatever
mechanism you already use. Whatever runs it, the requirements are the ones this page
has already laid out — stated once, tool-neutrally:

- **Capture a consistent snapshot of the database**, which at runtime means the
  `.db` file *plus* its `-wal`/`-shm` sidecars — or one of the snapshot methods
  above, which fold the WAL in and produce a single self-contained file. That one
  file is the entire instance: avatars and item images included, nothing else on
  the host is state.
- **Store it away from the original** — a backup on the same disk shares its fate.
- **Remember the version it came from.** A file backup [restores into the JIT-Pack
  version that wrote it or a later one](#restoring), never into an older one, so note
  the image version beside it.
- **Test a restore once.** A backup that has never been restored is a hope, not a
  backup.

### Scheduling it

A systemd timer on the host, daily at 03:30, keeping the last 14 snapshots. It takes the
snapshot in the running container and copies it to `/backups` on the host. With a compose stack, set
`WorkingDirectory` to the directory that holds your compose file. The first step removes the
previous night's copy inside the container, which the command would otherwise refuse to overwrite:

=== "Shipped compose stacks (deploy/)"

    ```ini
    # /etc/systemd/system/jitpack-backup.service
    [Unit]
    Description=Snapshot the JIT-Pack database

    [Service]
    Type=oneshot
    WorkingDirectory=/srv/jitpack
    ExecStart=/usr/bin/env docker compose exec -T app rm -f /data/snapshots/nightly.db
    ExecStart=/usr/bin/env docker compose exec -T app jitpackd backup /data/snapshots/nightly.db
    ExecStart=/bin/sh -c 'docker compose cp app:/data/snapshots/nightly.db /backups/jitpack-$(date +%%F).db'
    ExecStartPost=/bin/sh -c 'ls -1t /backups/jitpack-*.db | tail -n +15 | xargs -r rm --'
    ```

=== "Quickstart (docker run)"

    ```ini
    # /etc/systemd/system/jitpack-backup.service
    [Unit]
    Description=Snapshot the JIT-Pack database

    [Service]
    Type=oneshot
    ExecStart=/usr/bin/env docker exec jitpack rm -f /data/snapshots/nightly.db
    ExecStart=/usr/bin/env docker exec jitpack jitpackd backup /data/snapshots/nightly.db
    ExecStart=/bin/sh -c 'docker cp jitpack:/data/snapshots/nightly.db /backups/jitpack-$(date +%%F).db'
    ExecStartPost=/bin/sh -c 'ls -1t /backups/jitpack-*.db | tail -n +15 | xargs -r rm --'
    ```

```ini
# /etc/systemd/system/jitpack-backup.timer
[Unit]
Description=Daily JIT-Pack snapshot

[Timer]
OnCalendar=*-*-* 03:30
Persistent=true

[Install]
WantedBy=timers.target
```

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now jitpack-backup.timer
```

The same as a crontab line, for a host without systemd (`%` must be escaped in cron):

=== "Shipped compose stacks (deploy/)"

    ```
    30 3 * * * cd /srv/jitpack && docker compose exec -T app rm -f /data/snapshots/nightly.db && docker compose exec -T app jitpackd backup /data/snapshots/nightly.db && docker compose cp app:/data/snapshots/nightly.db /backups/jitpack-$(date +\%F).db && ls -1t /backups/jitpack-*.db | tail -n +15 | xargs -r rm --
    ```

=== "Quickstart (docker run)"

    ```
    30 3 * * * docker exec jitpack rm -f /data/snapshots/nightly.db && docker exec jitpack jitpackd backup /data/snapshots/nightly.db && docker cp jitpack:/data/snapshots/nightly.db /backups/jitpack-$(date +\%F).db && ls -1t /backups/jitpack-*.db | tail -n +15 | xargs -r rm --
    ```

Then copy `/backups` off the machine with whatever you already use for that.

### Continuous replication

Because the whole instance is one SQLite file, file-level streaming replication tools such
as [Litestream](https://litestream.io/) work without any support from JIT-Pack. This is an
option you wire up yourself; nothing is built in.

## Restoring

1. **Check the backup is readable** before you touch anything: `sqlite3 /backups/jitpack-2026-12-01.db
   "PRAGMA integrity_check"` must answer `ok`.
2. **Stop the server** — `docker compose stop app`, or `docker stop jitpack` for the quickstart.
3. **Put the file in place** at `JITPACK_DB_PATH`, **remove any `-wal`/`-shm` sidecars** next to
   it, and give the file to the server's user. The sidecars belong to the database you are replacing, and
   SQLite would apply them to the restored file. Check the volume name with `docker volume ls` first:

    === "Shipped compose stacks (deploy/)"

        ```bash
        docker compose cp /backups/jitpack-2026-12-01.db app:/data/jitpack.db
        docker run --rm -v multi-user_data:/data alpine rm -f /data/jitpack.db-wal /data/jitpack.db-shm
        docker run --rm -v multi-user_data:/data alpine chown 10001:10001 /data/jitpack.db
        ```

    === "Quickstart (docker run)"

        ```bash
        docker cp /backups/jitpack-2026-12-01.db jitpack:/data/jitpack.db
        docker run --rm -v jitpack-data:/data alpine rm -f /data/jitpack.db-wal /data/jitpack.db-shm
        docker run --rm -v jitpack-data:/data alpine chown 10001:10001 /data/jitpack.db
        ```

4. **Check the owner if you did step 3 another way.** The container runs as uid 10001, so a file copied in as
   root must be handed over; the last command above does that. If `/data` is a host directory in your own setup, copy
   the file there and run `sudo chown 10001:10001` on it.
5. **Start the server** — `docker compose start app`, or `docker start jitpack` — and check its log
   (`docker compose logs app`, or `docker logs jitpack`). It says `listening`, after a `schema migrated` line
   for each step if the backup came from an older version.
6. **Reload the app on every device, right away, before anyone edits.** A device still holds the
   newer state and the position it had read the old database to. The server refuses a position it
   has not reached, and the device then reads the restored database from the start: what was made
   after the backup disappears from it. Edits it had not sent yet are still queued and are sent
   first. Open the trips you care about as well, since each is read separately.

    This works only until the restored server has recorded as many changes as the device had read
    (its own queued edits count). After that the device cannot be told apart: it keeps the newer
    rows and misses what was changed in the meantime. Clearing the site's data in that browser
    makes it start over, and discards its unsent edits.

!!! warning "A file backup restores forward, never backward"

    Since 0.17.0 a newer JIT-Pack [carries an older database
    forward](upgrades.md) when it starts, so a `.db` backup taken on 0.15.0 or later
    restores into that version **or any later one**. What it cannot do is go backward: an
    older binary meets a database from the future and
    [refuses to start](troubleshooting.md#store-database-schema-is-stale) rather than
    downgrade it. Restore into the version it came from, or a newer one.

    A backup from **before 0.15.0** is outside the chain and restores only into the version
    that wrote it. The [API exports](#getting-data-out-over-the-api) below are no way around that: nothing
    imports them. The database file is the only complete backup of a server instance.

There is no restore endpoint and no scheduled-backup feature; scheduling is your host's
job (a cron job or systemd timer around one of the commands above).

## Rolling back an upgrade

An older image [refuses a database a newer one has changed](troubleshooting.md#store-database-schema-is-stale), so
going back means the older image **and** a snapshot from before the upgrade: [the one the server wrote](#the-snapshot-an-upgrade-writes)
or one you took yourself [before pulling](upgrades.md#before-you-pull).
Everything entered since that snapshot is lost, which is why the first block below keeps a copy of the current file.

1. **Stop the server and keep the current database:**

    === "Shipped compose stacks (deploy/)"

        ```bash
        docker compose stop app
        docker compose cp app:/data/jitpack.db /backups/before-rollback.db
        ```

    === "Quickstart (docker run)"

        ```bash
        docker stop jitpack
        docker cp jitpack:/data/jitpack.db /backups/before-rollback.db
        ```

2. **Restore the snapshot** from before the upgrade: step 3 of [Restoring](#restoring), with the snapshot's file name.
   One you took with [`jitpackd backup`](#online-snapshot-with-jitpackd-backup-recommended) is already in
   `/backups`. To use the server's own, list the data volume and copy the file out first (the server stays stopped;
   put the name the log gave in place of `jitpack.db.before-35.db`):

    === "Shipped compose stacks (deploy/)"

        ```bash
        docker run --rm -v multi-user_data:/data alpine ls /data
        docker compose cp app:/data/jitpack.db.before-35.db /backups/
        ```

    === "Quickstart (docker run)"

        ```bash
        docker run --rm -v jitpack-data:/data alpine ls /data
        docker cp jitpack:/data/jitpack.db.before-35.db /backups/
        ```

3. **Start the older image.** In a compose stack, set the previous version in the `image:` line, then run
   `docker compose up -d app`. For the quickstart, remove the container with `docker rm jitpack` (the volume stays)
   and run the `docker run` command from the [quickstart](index.md#quickstart) again with the previous version.
4. **Reload the app on every device** before anyone edits, as in step 6 of [Restoring](#restoring).

### The snapshot an upgrade writes

A server that finds it has to change the database's layout first writes a snapshot beside it, named after the database
and the **schema level** the snapshot holds: `jitpack.db.before-35.db` is the database as it stood at level 35. The
log names it (`snapshot written before the migration`). A start that changes nothing writes none.

- **An existing file is never overwritten.** If a file of that level holds something else, for example after a
  rollback and a second upgrade, the new copy is numbered: `jitpack.db.before-35.2.db`, then `.3`. The highest number
  is the newest. A restart on unchanged data adds no file.
- **Two are kept.** Once an upgrade has gone through, the server **deletes** older snapshots. It keeps the one that
  upgrade used and the one from before it; where those are the same file, the newest of the others, by level and then
  number, stays with it.
- **Only its own files are deleted.** The server lists what it wrote, with a checksum, in `jitpack.db.snapshots`
  beside the database. A file that is not listed there, or no longer holds what was written, is never touched, whatever
  its name. If you delete the list, nothing written before is deleted any more. If it cannot be read, the upgrade goes
  on with its snapshot and deletes nothing.
- **If an upgrade fails halfway**, restore the snapshot the log named at the **first** start of that upgrade. A later
  start of the new version may write a further one of the half-changed database, which the older image refuses.
- **It is not a backup.** It sits on the same disk as the database, holds every account and session, and takes about
  as much room as the database.
- **If it cannot be written** (a full disk, a directory the server may not write to), the server does not start and
  nothing is migrated. [`JITPACK_SKIP_MIGRATION_SNAPSHOT=true`](configuration.md) migrates without one; take a
  backup yourself first.

## A phone was lost

Nothing on the server needs repair. The phone held a copy; the server has everything it had sent. Changes it had not
sent yet are lost with it.

What is left to do is to end its session:

- **Sign the device out through your identity provider**: revoke its session or token there. JIT-Pack notices when the
  phone next renews its session, within 15 minutes if it is in use. Blocking the account's login alone may not be
  enough; [What ends a session](authentication.md#what-ends-a-session) has the details.
- **Or [deactivate the account](user-management.md#deactivate-and-reactivate)** in JIT-Pack. That works at once, but
  for all of that person's devices, and not for an instance admin. Reactivating the account also lets a phone back in
  that did not contact the server in the meantime, so revoke its session at the identity provider first.

Neither erases the copy on the phone; its screen lock or the manufacturer's remote wipe is what protects that. On the
new phone, signing in brings everything back. A Single-User instance has no login and so no session to end.

## How big the file stays

The sync change log is what grows with use: every edit on any device adds an entry. The server
trims it once a day on its own — nothing to configure:

- An entry that a later edit of the same row has replaced is removed.
- A **deletion** is kept until every device that synced within the last **90 days** has seen it,
  so a phone that was off for a few weeks still learns what was deleted meanwhile.
- A device that was away for **longer than 90 days** reads its trips and items from the start
  when it next connects, and drops whatever was deleted in the meantime. An edit it makes to such
  a deleted row *before* it has synced can bring that row back.

A database that has been in use for years therefore stays close to the size of what it holds. A trip or
your items that no device has synced within the 90 days keep their deletions until one does.
`VACUUM INTO` (above) hands that saving on to your backups; the live file reuses its freed pages.

## Importing a spreadsheet you already keep

Most people arrive with years of packing history in one spreadsheet: rows are items,
columns are trips, cells are amounts. The **spreadsheet import** — **⋮ → Import spreadsheet** in the app
bar on the Trips screen, and the button on the Items screen while your inventory is still empty —
reads exactly that shape. Export your sheet as
**CSV** (comma, semicolon and tab all work) and paste it in or pick the file.

The wizard reads the sheet's own layout and shows you what it found, so you correct rather
than describe:

- **Two header rows are fine.** A sheet that writes the year above the trip's name gives
  each column both — the name it is called by and the date it is filed under. A single
  header row of years still works; the trips are then named by their year.
- **Categories may be a column or a row.** If the category sits in its own column beside
  the item and is only written where it changes, say so with the *Category column* picker —
  it is carried down until the next one. If instead the category is a heading row spanning
  the sheet, leave the picker on *None* and tick those rows under *Category rows*.
- **A column the sheet never named is not imported unless you name it.** Every other column
  is preselected.
- **A thing listed twice is imported once.** If the same name appears under two
  categories, you get one item — filed under the first — and where both rows give an
  amount for the same trip, the larger one is kept.
- **A sheet with no trips in it at all is fine.** If your file is just a list of things —
  categories and item names, no amounts — import it as it is: you get the inventory and no
  trip, and the app takes you to the Items screen where the result is.

Each imported column becomes an **archived** trip in the year its header gives, with the
amounts recorded as packed, and the app lands you on the Archived tab where they are.
Items are matched against your inventory by name, with a merge prompt for near-misses, and
the category becomes the item's tag. An item name ending in `?` is imported without the
question mark and gets an open task on that trip, which is how those sheets usually mark
"check this before leaving".

## Getting data out over the API

The export endpoints are a **convenience for moving data around**, not a substitute for
backing up the file. None of them include images, and the JSON export deliberately omits
accounts.

All of them require a bearer token.

| Method | Path | Produces |
|---|---|---|
| `GET` | `/api/v1/me/export.json` | versioned JSON dump of everything you can see |
| `GET` | `/api/v1/trips/{tripID}/export.csv` | flat CSV of the packing list, with progress |

### Full JSON export

```bash
curl -sOJ https://jitpack.example.com/api/v1/me/export.json \
  -H "Authorization: Bearer $TOKEN"
```

The response is served as an attachment named `jitpack-export.json`, shaped like this:

```json
{
  "version": 1,
  "exported_at": "2026-08-09T07:41:02Z",
  "data": {
    "tags": [ … ],
    "items": [ … ],
    "item_tags": [ … ],
    "item_dependencies": [ … ],
    "templates": [ … ],
    "trips": [ … ],
    "trip_members": [ … ],
    "trip_items": [ … ],
    "comments": [ … ],
    "trip_template_sources": [ … ],
    "trip_generated_positions": [ … ],
    "trip_applied_changes": [ … ]
  }
}
```

Every table the sync feed carries is in there — the keys above are the ones
worth naming, not the whole list. `trip_members` is the roster: who is on a
trip and in which role, without which a restored trip has no owner.

The last three of the trip keys describe how a trip that is still being planned follows the
templates it was created from: which templates it follows, what the app last
generated for each position, and the changes it has taken over since. They
travel with the trip so that a restored planning trip keeps following its
templates instead of treating every existing row as hand-made.

It is **filtered to the requesting user's visibility**, mirroring the rules the sync feed
uses: instance-wide master data (tags, items and their tag assignments, templates and
their parts) in full,
and trip-scoped rows only for trips you are a member of, series only for those you own.
An admin's export is therefore not an instance-wide dump either — it is that admin's view.

Accounts, avatars, item images, sessions, notifications, and push subscriptions are **not**
in it. There is no import counterpart. Treat it as a data-portability artifact; the file
backup is the real backup.

### Per-trip export (CSV)

The per-trip **CSV** is a flat dump for a spreadsheet, and it carries packing progress. It
is not round-trippable — there is no CSV import, and the round-trippable form is the
portable YAML you export **in the app** (see [Portable YAML](#portable-yaml-is-written-by-the-app)):

```bash
curl -sOJ https://jitpack.example.com/api/v1/trips/$TRIP_ID/export.csv \
  -H "Authorization: Bearer $TOKEN"
```

```csv
item,category,quantity,packed_count,mode,traveler,container
Rain jacket,Clothing,1,1,carry,Alice,Big duffel
```

It requires you to be a member of the trip; anyone else gets `403 forbidden`,
`not a member of this trip`.

### Portable YAML is written by the app

The **portable YAML** format — one template or one trip, environment-agnostic, meant to be
read and hand-edited — is not served by the instance. There is no
`/api/v1/templates/{id}/export` and no `/api/v1/trips/{id}/export.yaml`; you export a
template or a trip **in the app**, from the list screen — hold a trip on the trip list (or
right-click it on a computer, or use the ⋮ on the running trip's card) and choose
**Export trip** — and a whole device from **Settings → Backup**.

On a phone, a template's menu also offers **Share template…**, which hands the same document
to the share sheet — a message to someone running their own instance, without saving it
first. It travels as `<name>.yaml.txt`, because Chrome on Android does not share YAML
files; the import screen reads it as it is. The entry is missing where the browser cannot
share files, which is the case on many desktop browsers: use the export there.

The reason is worth knowing, because it is what the format is *for*: reading and writing it
live in one place, so a file JIT-Pack writes is a file JIT-Pack reads back completely. The
instance used to serve this format too, from a second implementation that had quietly fallen
behind — its files left out the trip's status, its tags and its item marks, so exporting from
the server and importing the file back lost them without saying so. Removing it was the fix.

What the format carries:

```yaml
kind: template
scope: template
name: Fototage
icon: "📷"
includes:
  - name: Makro Fotografie
    icon: "📷"
    items:
      - name: Kamera
        icon: "📷"
        quantity: 1
        tasks: ["Charge the batteries"]
items:
  - name: First-aid kit
    quantity: 1
trip_tasks: ["Water the plants"]
```

A `scope:` line says which kind of template it is: a `group` (a reusable set of items) or a
`template` (a holiday template composed of groups). A holiday template carries the groups it
is made of **whole**, under `includes:`, together with each position's preparation tasks — so
the file still means something on an instance that has never seen those groups.
`trip_tasks:` lists the template's *tasks for the trip* — chores such as watering the plants
that every trip generated from it starts with — on the template and on each included group;
it is left out where there are none. The file carries a task's **words only**. A task in the
app also says whether it is due *before* the trip or *during* it, and which of your task tags it
carries; an imported one always comes back as a task for before the trip, with no tag. File it
afterwards on the trip's **Aufgaben** screen if it belonged elsewhere. `icon:` is
the optional mark, on the template, on each group and on each item; it is left out where
there is none, and a file written before the field existed imports without one.

**On import, a group of the same name is linked, never overwritten.** The name is how a
group is recognised across instances. If your instance already has a group called
*Makro Fotografie*, the imported template is attached to **yours** and the file's version of
that group is discarded — the file may be older than your group, and a group is shared by
every template that includes it and every trip that follows it. The consequence worth
knowing: an import can give you less than the file described. Rename your own group first if
you want the file's version alongside it.

The same linking applies when you import a **group document** on its own: if a group of that
name is already here, the import lands on it and changes nothing, rather than leaving a
second copy behind. A *holiday template* whose name is taken is treated the same way since ADR-030: the import
lands on the one that is here and changes nothing. It used to create a second one suffixed
*(import)*, which meant restoring a backup twice doubled every template in it.

A group document (`scope: group`) carries no `includes:` — a group is never composed of
other groups.

These rules are the same wherever a file goes in: the app's import screen and the
[import command](#importing-yaml-from-the-command-line) run the same code.

## Importing YAML from the command line

Everything above gets data *out*. To put a portable YAML file back **in** from a shell —
seeding a new instance, restoring on a machine with no screen, replaying a file you edited
by hand — use the import command that ships with the repository. Build it once with `npm run build:cli` in `client/` (see [The Command Line](command-line.md)), then:

```bash
node client/dist-cli/jitpack.mjs import my-template.yaml
node client/dist-cli/jitpack.mjs import --server https://jitpack.example.com --token "$TOKEN" backup.yaml
```

It needs Node, and it talks to a **running** instance over the same sync API the app uses;
it does not open the database file, which the server has open at the same time. That is also
why it gives you exactly what the app's import screen gives you — it runs the same code, so
a trip keeps its tags, its marks, its status and its links to the groups it follows.

A file may hold one document or many. Each is imported in the order the file lists it, and
each gets a line:

```
backup.yaml #1 template "Ferien": imported
backup.yaml #2 trip "Wiriehorn": imported
backup.yaml #3: unreadable — unknown kind "nonsense"
3 documents: 2 imported, 1 unreadable
```

**Running it again is safe.** Anything the instance already holds — a trip by its year and
name, a template or group by its name — is skipped and counted on its own, so re-running a
file after a connection died tops up what is missing instead of doubling what is there:

```
backup.yaml #1 template "Ferien": imported
backup.yaml #2 trip "Wiriehorn": already here — nothing added
2 documents: 1 imported, 1 already here, 0 failed
```

**One bad document never costs the ones behind it.** Whatever went wrong is said on its own
line and the rest of the file still goes in. The command exits with `1` if any document
failed and `2` if the command line itself was wrong, so a script can tell "nothing landed"
from "most of it did".

| Option | Meaning |
|---|---|
| `--server URL` | The instance to import into. Defaults to `$JITPACK_SERVER`, then `http://localhost:3000`. |
| `--token TOKEN` | Bearer token, for an instance with accounts. Defaults to `$JITPACK_TOKEN`. A single-user instance needs none. |
| `--dry-run` | Read the file and report what is in it without importing anything, including what is already here. |

Use `--dry-run` before importing a file you wrote or edited yourself — it tells you how many
documents the file really has, which of them the app can read, and which of them it would
leave alone because they are already there, while nothing has changed yet.

Local Mode has no server, so there is nothing to import into from a shell; restore a Local
Mode backup in the app, on the device.

If an export or import fails unexpectedly, [Troubleshooting](troubleshooting.md) lists the
error codes.
