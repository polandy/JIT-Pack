-- JIT-Pack schema — the single, always-current definition of the database.
--
-- During the development phase there are no DDL migrations: a schema change
-- edits this file, and a database built against an older version of it is
-- rejected at Open with an instruction rather than upgraded (see the note on
-- invariant 2 in CLAUDE.md, which carries the trigger for when migrations
-- come back). PRAGMA user_version holds a fingerprint of this file, so
-- "older version of it" is a fact the code can check rather than a habit.
--
-- Ordering is for reading, not for correctness: SQLite resolves foreign keys
-- by name at write time, so a table may reference one defined further down.

-- ---------------------------------------------------------------------------
-- Identity
-- ---------------------------------------------------------------------------

CREATE TABLE users (
    id                   TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    oidc_subject         TEXT UNIQUE,           -- NULL for the Single-User Mode implicit user
    is_local_singleuser  INTEGER NOT NULL DEFAULT 0 CHECK (is_local_singleuser IN (0,1)), -- Addendum FR-17.2
    display_name         TEXT NOT NULL CHECK (length(display_name) <= 50), -- charset itself validated in-app (FR-17.13)
    email                TEXT,
    avatar_image         BLOB,                  -- Addendum FR-17.13: 256x256 JPEG, hard-capped below.
                                                -- Deliberately a BLOB, not a file on disk: keeps the
                                                -- single-file backup story of ADR-001 atomic (no avatar
                                                -- can ever be out of sync with its row across a backup
                                                -- or Litestream snapshot), avoids orphaned-file cleanup
                                                -- on replace/delete, and at <=100 KB is within the size
                                                -- range SQLite is documented to read faster than the
                                                -- filesystem (avoids per-file open/seek overhead).
    avatar_mime          TEXT CHECK (avatar_mime IS NULL OR avatar_mime = 'image/jpeg'),
    notification_prefs   TEXT CHECK (notification_prefs IS NULL OR json_valid(notification_prefs)),
    is_instance_admin    INTEGER NOT NULL DEFAULT 0 CHECK (is_instance_admin IN (0,1)),
    deactivated_at       TEXT,
    created_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    CHECK (avatar_image IS NULL OR length(avatar_image) <= 102400), -- 100 KB hard limit, DB-enforced
    CHECK (avatar_image IS NULL OR avatar_mime IS NOT NULL),        -- image implies its mime is recorded
    CHECK (is_local_singleuser = 1 OR oidc_subject IS NOT NULL)     -- every non-local user has a subject
);

-- First-party sessions of the OIDC login broker (ADR-007).
CREATE TABLE sessions (
    id                TEXT PRIMARY KEY,
    user_id           TEXT NOT NULL REFERENCES users(id),
    refresh_hash      TEXT NOT NULL UNIQUE,
    idp_refresh_token TEXT,
    created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    refreshed_at      TEXT,
    expires_at        TEXT NOT NULL
);

-- The level this database stands at (ADR-067).
-- One row, written by the loader: a fresh database gets the current level with
-- schema.sql, an existing one gets it from the migration that last ran.
--
-- Why a table and not `PRAGMA user_version` alone: the fingerprint era stored a
-- hash there and the migration era before it stored a counter, so the field
-- holds values from two vocabularies that cannot be told apart. The presence of
-- *this table* is the signal that a database belongs to the chain era at all;
-- user_version is kept as a readable mirror and decides nothing.
--
-- Never synced: it describes the file, not the trip data (it is absent from
-- `syncableColumns`), and a level travelling between devices would be a device
-- claiming another device's schema.
CREATE TABLE schema_meta (
    id       INTEGER PRIMARY KEY CHECK (id = 1),
    level    INTEGER NOT NULL,
    baseline TEXT NOT NULL
);

CREATE TABLE server_keys (
    name  TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

-- ---------------------------------------------------------------------------
-- Inventory (master partition)
-- ---------------------------------------------------------------------------

CREATE TABLE items (                            -- FR-1.1
    id            TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    name          TEXT NOT NULL,
    weight_grams  INTEGER CHECK (weight_grams >= 0),
    value_cents   INTEGER CHECK (value_cents  >= 0),
    created_by    TEXT REFERENCES users(id),
    image_hash    TEXT,                           -- NULL = no photo (FR-22.1)
    -- One optional emoji (FR-28.1). A length cap is the server's *only*
    -- validation: it treats the value as opaque text like a name, because
    -- Unicode adds emoji every year and a "is this really an emoji" table
    -- silently rejects next year's valid input (FR-28.9).
    icon          TEXT CHECK (icon IS NULL OR length(icon) <= 32),
    -- FR-24.3: NULL while the row is active, an RFC3339 stamp once a delete
    -- was answered by retiring the row. Deliberately free of NOT NULL and of
    -- a CHECK: field-level LWW merges this column on its own, and a
    -- constraint that can refuse a single-field mutation loses the user's
    -- decision, because a rejected mutation is one the outbox drops.
    retired_at    TEXT,
    -- FR-1.9: the account this item is usually somebody's job for. Optional,
    -- and only ever a starting point — generation assigns the trip row to the
    -- traveler linked to this account (FR-2.5), and the row's own assignment
    -- (trip_items.packer_user_id / assigned_traveler_id) stays the truth.
    -- Nullable and unconstrained beyond the FK, for the same LWW reason as
    -- retired_at above.
    default_assignee_id TEXT REFERENCES users(id),
    -- FR-24.15: the item this one was merged into, set on the row that loses
    -- a merge. NULL for every active row. The master data moves to the
    -- survivor; the *trip* rows keep pointing here, and the rear view follows
    -- this column one hop so the two pasts read as one (ADR-069). Nullable and
    -- unconstrained beyond the FK, for the same LWW reason as retired_at.
    -- ON DELETE SET NULL, not the default RESTRICT: the alias is a *reading*
    -- convenience, not a reference that has to hold. Deleting the survivor
    -- outright — which FR-24.3 only allows when nothing else resolves against
    -- it — simply gives the merged-away rows their own past back, instead of
    -- refusing a delete over a pointer the user cannot see.
    merged_into_id TEXT REFERENCES items(id) ON DELETE SET NULL,
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc   TEXT NOT NULL DEFAULT ''
    -- FR-16.3's uniqueness is over what the user can see: a retired row
    -- holding a name nothing renders is a name taken by nothing, and
    -- re-creating the item you just deleted is the common case.
);
CREATE UNIQUE INDEX idx_items_active_name ON items (name) WHERE retired_at IS NULL;

-- The bytes stay out of the sync envelope (ADR-002); only items.image_hash
-- flows through the master feed.
CREATE TABLE item_images (
    item_id    TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
    image      BLOB NOT NULL,
    mime       TEXT NOT NULL DEFAULT 'image/jpeg'
               CHECK (mime = 'image/jpeg'),                 -- FR-22.4
    updated_at TEXT NOT NULL DEFAULT '',
    CHECK (length(image) <= 153600)                         -- FR-22.4: 150 KB
);

CREATE TABLE tags (
    id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    name        TEXT NOT NULL UNIQUE,
    sort_order  INTEGER NOT NULL DEFAULT 0,
    icon        TEXT CHECK (icon IS NULL OR length(icon) <= 32),  -- FR-24.13, see items.icon
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc TEXT NOT NULL DEFAULT ''
);

-- FR-7.8: the tags a *task* can carry — their own list, not the inventory's.
-- The two vocabularies never appear in the same picker, so „Technik" may
-- exist in both without either meaning the other: an item is filed by what it
-- is, a task by what it is about.
--
-- Same shape as `tags` deliberately: a name, an order and a mark are what a
-- heading needs, and a second answer to that question would be a second thing
-- to keep in step.
CREATE TABLE task_tags (
    id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    name        TEXT NOT NULL UNIQUE,
    sort_order  INTEGER NOT NULL DEFAULT 0,
    icon        TEXT CHECK (icon IS NULL OR length(icon) <= 32),  -- FR-24.13's shape
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc TEXT NOT NULL DEFAULT ''
);

CREATE TABLE item_tags (
    id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    item_id     TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    tag_id      TEXT NOT NULL REFERENCES tags(id)  ON DELETE CASCADE,
    -- 0 = the primary tag (FR-24.2). An ordinary integer rather than a
    -- flag: "which one is primary" and "in what order do the rest read"
    -- are the same question, and a flag answers only half of it.
    position    INTEGER NOT NULL DEFAULT 0,
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc TEXT NOT NULL DEFAULT '',
    UNIQUE (item_id, tag_id)
);

CREATE TABLE item_dependencies (
    id                 TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    item_id            TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    depends_on_item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    mode               TEXT NOT NULL DEFAULT 'required'
                       CHECK (mode IN ('required','suggested')),     -- FR-20.4
    quantity           INTEGER CHECK (quantity IS NULL OR quantity >= 0),
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc        TEXT NOT NULL DEFAULT '',
    UNIQUE (item_id, depends_on_item_id),
    CHECK (item_id <> depends_on_item_id)
);

-- ---------------------------------------------------------------------------
-- Templates and groups (§3.27 composition)
-- ---------------------------------------------------------------------------

CREATE TABLE templates (
    id           TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    owner_id     TEXT NOT NULL REFERENCES users(id),      -- FR-1.6
    name         TEXT NOT NULL,
    -- A group is a template with a different scope, not a second table:
    -- both resolve to items and both are included the same way (FR-27.1).
    kind         TEXT NOT NULL DEFAULT 'template'
                 CHECK (kind IN ('group','template')),
    is_published INTEGER NOT NULL DEFAULT 0 CHECK (is_published IN (0,1)),
    icon         TEXT CHECK (icon IS NULL OR length(icon) <= 32),  -- FR-28.8
    retired_at   TEXT,                                   -- FR-24.3, see items.retired_at
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc  TEXT NOT NULL DEFAULT ''
    -- Instance-wide, not per owner: under the FR-1.6 MVP simplification
    -- every account sees every template, so two same-named groups from two
    -- accounts are two rows nobody can tell apart — and FR-18.2/18.4 link
    -- an imported group *by name* across the whole instance. Same rule as
    -- items.name and tags.name. Over the *active* rows only, for the reason
    -- items.name gives (FR-24.3).
);
CREATE UNIQUE INDEX idx_templates_active_name ON templates (name) WHERE retired_at IS NULL;

CREATE TABLE template_items (
    id               TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    template_id      TEXT NOT NULL REFERENCES templates(id) ON DELETE CASCADE,
    item_id          TEXT NOT NULL REFERENCES items(id),
    quantity         INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 0),
    assignment       TEXT NOT NULL DEFAULT 'per_person'
                     CHECK (assignment IN ('per_person','trip_global')),     -- FR-1.4
    dedup            TEXT NOT NULL DEFAULT 'max' CHECK (dedup IN ('max','sum')), -- FR-2.3
    conditions       TEXT CHECK (conditions IS NULL OR json_valid(conditions)),  -- FR-15.2
    default_mode     TEXT NOT NULL DEFAULT 'pack'
                     CHECK (default_mode IN ('pack','buy_before','buy_local')),
    late_packer      INTEGER NOT NULL DEFAULT 0 CHECK (late_packer IN (0,1)),
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc      TEXT NOT NULL DEFAULT '',
    UNIQUE (template_id, item_id)
);

-- FR-27.7 preparation tasks on a template position; they materialise as
-- ordinary FR-7.3 tasks on the rows a trip is generated from.
CREATE TABLE template_item_tasks (
    id               TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    template_item_id TEXT NOT NULL REFERENCES template_items(id) ON DELETE CASCADE,
    task             TEXT NOT NULL,
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc      TEXT NOT NULL DEFAULT ''
);

-- FR-7.4 trip tasks on a template: they materialise as trip-level own tasks
-- (comments with no trip_item_id), not on any generated row. A table rather
-- than a JSON column for the reason template_item_tasks is one: two devices
-- editing two tasks must not overwrite each other.
CREATE TABLE template_tasks (
    id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    template_id TEXT NOT NULL REFERENCES templates(id) ON DELETE CASCADE,
    task        TEXT NOT NULL,
    -- FR-7.7: the phase the instantiated task starts in, so a template can
    -- author „am Bahnhof die Zugverbindung abklären" up front. Same NULL
    -- reading as comments.phase.
    phase       TEXT,
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc TEXT NOT NULL DEFAULT ''
);

-- FR-27.2. Include order is derived at read time (`includedTemplatesOf`),
-- deliberately not stored: see the FR text for the rejected sort_order column.
CREATE TABLE template_includes (
    id                   TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    template_id          TEXT NOT NULL REFERENCES templates(id) ON DELETE CASCADE,
    included_template_id TEXT NOT NULL REFERENCES templates(id) ON DELETE CASCADE,
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc          TEXT NOT NULL DEFAULT '',
    UNIQUE (template_id, included_template_id),
    CHECK (template_id <> included_template_id)
);

-- ---------------------------------------------------------------------------
-- Trips (master partition)
-- ---------------------------------------------------------------------------

CREATE TABLE trip_series (
    id                 TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    owner_id           TEXT NOT NULL REFERENCES users(id),
    name               TEXT NOT NULL,
    default_attributes TEXT CHECK (default_attributes IS NULL OR json_valid(default_attributes)),
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc        TEXT NOT NULL DEFAULT '',
    UNIQUE (name)                                        -- instance-wide, like templates.name (FR-13.1/FR-1.6)
);

CREATE TABLE trips (
    id         TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    series_id  TEXT REFERENCES trip_series(id),
    name       TEXT NOT NULL,
    -- The one required temporal fact (FR-2.1b).
    year       INTEGER NOT NULL CHECK (year BETWEEN 1900 AND 2200),
    start_date TEXT,                                     -- optional since FR-2.1a
    end_date   TEXT,                                     -- optional since FR-2.1b
    duration_days INTEGER GENERATED ALWAYS AS (
        CASE WHEN start_date IS NOT NULL AND end_date IS NOT NULL
             THEN CAST(julianday(end_date) - julianday(start_date) AS INTEGER) + 1
             ELSE NULL
        END
    ) STORED,
    -- 'repack' is inert: the feature that used it was retired, and the value
    -- is kept so an existing row cannot become unreadable (FR-11.1).
    status     TEXT NOT NULL DEFAULT 'planning'
               CHECK (status IN ('planning','active','repack','archived')),
    attributes TEXT CHECK (attributes IS NULL OR json_valid(attributes)),
    -- When the packing was declared finished (FR-5.10). A decision with a
    -- moment, not a reading of the rows: the list stays open afterwards, so
    -- „nothing is open" would be revoked by the next row added.
    packing_closed_at TEXT,
    imported   INTEGER NOT NULL DEFAULT 0 CHECK (imported IN (0,1)),
    created_by TEXT REFERENCES users(id),
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc TEXT NOT NULL DEFAULT '',
    CHECK (start_date IS NULL OR end_date IS NULL OR end_date >= start_date)
);

CREATE TABLE trip_members (
    id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    trip_id     TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    user_id     TEXT NOT NULL REFERENCES users(id),
    role        TEXT NOT NULL DEFAULT 'editor'
                CHECK (role IN ('owner','admin','editor')),
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc TEXT NOT NULL DEFAULT '',
    UNIQUE (trip_id, user_id)
);

-- ---------------------------------------------------------------------------
-- Trip partition
-- ---------------------------------------------------------------------------

CREATE TABLE travelers (                           -- FR-2.5
    id             TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    trip_id        TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    name           TEXT NOT NULL,
    linked_user_id TEXT REFERENCES users(id),
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc    TEXT NOT NULL DEFAULT ''
);

CREATE TABLE containers (                          -- FR-10.1
    id                  TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    trip_id             TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    name                TEXT NOT NULL,
    carrier_traveler_id TEXT REFERENCES travelers(id),
    max_weight_grams    INTEGER CHECK (max_weight_grams > 0),
    paired_container_id TEXT REFERENCES containers(id),  -- FR-10.3
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc         TEXT NOT NULL DEFAULT ''
);

CREATE TABLE trip_items (
    id                   TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    trip_id              TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    source_item_id       TEXT REFERENCES items(id),
    -- NULL for an FR-27.3 single item: FR-27.4 and FR-27.5 both read this
    -- provenance, and a single item has none.
    source_template_id   TEXT REFERENCES templates(id),   -- FR-9.2
    name                 TEXT NOT NULL,
    weight_grams         INTEGER,
    value_cents          INTEGER,
    category_name        TEXT,
    quantity             INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 0),  -- 0 = skipped (FR-5.5)
    packed_count         INTEGER NOT NULL DEFAULT 0
                         CHECK (packed_count >= 0 AND packed_count <= quantity), -- FR-5.4
    state                TEXT NOT NULL DEFAULT 'open'
                         CHECK (state IN ('open','packing_now','partial','packed','skipped')),
    mode                 TEXT NOT NULL DEFAULT 'pack'
                         CHECK (mode IN ('pack','buy_before','buy_local')), -- FR-3.1/3.3
    -- Which shopping list the row was bought from (FR-25.11j). Buying a
    -- BUY_BEFORE row *changes* its mode (FR-3.3), so without this record the
    -- row is gone from the shopping side and the purchase cannot be undone.
    -- Deliberately nullable and independent of `mode`: field-level LWW merges
    -- fields one at a time (NFR-4.2a), so a NOT NULL, or a CHECK tying the two
    -- together, would refuse an ordinary single-field mutation — and a
    -- rejected mutation leaves the outbox, taking the user's change with it.
    -- Same vocabulary as `mode`, because the value is one.
    bought_from          TEXT CHECK (bought_from IN ('pack','buy_before','buy_local')), -- FR-25.11j
    -- FR-30.4: the purchase's who and when, beside the list it was bought
    -- from. A BUY_BEFORE purchase flips the mode to pack (FR-3.3), so
    -- without these the row keeps no trace of who bought it. Server-stamped
    -- like packed_by_user_id (invariant 3).
    bought_at            TEXT,
    bought_by_user_id    TEXT REFERENCES users(id),
    late_packer          INTEGER NOT NULL DEFAULT 0 CHECK (late_packer IN (0,1)), -- FR-5.1
    assigned_traveler_id TEXT REFERENCES travelers(id),   -- FR-4.2 "Assigned to"
    -- Since FR-25.19 this is the *assignment*; packed_by_user_id below is the
    -- record of who actually packed it, and only the server may stamp that
    -- one (invariant 3).
    packer_user_id       TEXT REFERENCES users(id),
    packed_by_user_id    TEXT REFERENCES users(id),       -- FR-25.19
    packed_at            TEXT,                            -- FR-25.17
    container_id         TEXT REFERENCES containers(id),  -- FR-10.2
    packing_now_by       TEXT REFERENCES users(id),       -- FR-5.3
    packing_now_at       TEXT,
    flag_unused          INTEGER NOT NULL DEFAULT 0 CHECK (flag_unused  IN (0,1)), -- FR-9.1
    flag_missing         INTEGER NOT NULL DEFAULT 0 CHECK (flag_missing IN (0,1)), -- FR-9.1
    -- Inert, like trips.status 'repack': the outbound/return split was
    -- retired, and the column is kept so existing rows stay readable.
    outbound_packed      INTEGER CHECK (outbound_packed IN (0,1)),          -- FR-11.1
    -- FR-7.16: when closing the packing carried this row from *before
    -- departure* to *at the destination*; NULL for a row that was never
    -- carried. Named by the client, like packed_at, since
    -- a close happens offline too; the shopping list files a carried line
    -- under *Von vor der Abreise*. The undo sets it back to NULL.
    carried_over_at      TEXT,
    -- FR-30.13: where the row's line stands inside its heading on the
    -- shopping list, by hand; NULL for never placed (ADR-083). A line that
    -- stands for several rows writes it on each of them.
    shopping_position    INTEGER,
    -- FR-25.33: what exactly went in (*Jeans* on a *Lange Hose* row), one
    -- line; NULL for none, never blank. The client's to write, open or packed
    -- alike, and untouched by un-packing, which clears only the stamp beside it.
    pack_note            TEXT CHECK (pack_note IS NULL OR (length(pack_note) BETWEEN 1 AND 60)),
    -- FR-9.6: the verdict *zu viel* — how many were actually used, so M14's
    -- *fewer* proposal names the user's number rather than guessing a step
    -- (ADR-103); NULL for no such verdict. The client keeps it below
    -- packed_count; the column holds only the floor a single-field write
    -- cannot violate.
    needed_quantity      INTEGER CHECK (needed_quantity IS NULL OR needed_quantity >= 1),
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc          TEXT NOT NULL DEFAULT ''         -- NFR-4.2a
);

CREATE TABLE comments (
    id           TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    trip_id      TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    trip_item_id TEXT REFERENCES trip_items(id) ON DELETE CASCADE,  -- NULL = trip-level
    author_id    TEXT NOT NULL REFERENCES users(id),
    body         TEXT NOT NULL,
    is_task      INTEGER NOT NULL DEFAULT 0 CHECK (is_task IN (0,1)),       -- FR-7.2
    task_state   TEXT CHECK (task_state IN ('open','resolved')),
    -- FR-7.5: who an own task (FR-7.4) is somebody's job for — the task's
    -- counterpart of trip_items.packer_user_id, and like it the client's to
    -- set (invariant 3 concerns the author, not the assignment). Nullable
    -- and free of a CHECK for field-level LWW's sake: a constraint that can
    -- refuse a single-field mutation loses the user's choice.
    assignee_user_id TEXT REFERENCES users(id),
    -- FR-7.8: the one tag a task carries, or NULL for none. A column rather
    -- than a join table because FR-7.8 allows **exactly one** — at most
    -- one, never two — and a set that may hold one element is a set whose
    -- rule lives nowhere the database can state it.
    --
    -- NULL is a real answer, not a gap: a task written in a hurry has no tag,
    -- and M25 names that group after where the task came from (*Aus
    -- Packliste* for a row's preparation, *Ohne Tag* for the trip's own).
    --
    -- ON DELETE SET NULL, unlike `item_tags`' cascade: there the row *is* the
    -- assignment and deleting it unassigns, while here the row is the task
    -- and deleting it would throw away the work.
    task_tag_id  TEXT REFERENCES task_tags(id) ON DELETE SET NULL,
    -- FR-7.7: when the task is meant to be done — 'before' the trip or
    -- 'during' it. Stored rather than derived: nothing else in the row tells
    -- „not done yet" from „always meant for later", which is the whole
    -- distinction the phase carries. NULL reads as 'before' (the phase a task
    -- has until somebody says otherwise) and, like every other column here,
    -- it carries no CHECK for field-level LWW's sake.
    phase        TEXT,
    -- FR-7.11: the day a task is due, as a calendar date (YYYY-MM-DD) with
    -- no time and no zone — FR-7.11 names a day, and a day read on the
    -- other side of a time zone must stay the same day. NULL is „no date",
    -- the normal state of a task. Free of a CHECK like `phase`, for
    -- field-level LWW's sake; the client writes only what its date field
    -- produces, and the reminder scheduler compares strings.
    due_date     TEXT,
    -- FR-7.18: the time of day the task's reminder arrives on its due day,
    -- `HH:MM` on the 24-hour clock, read in the server's own zone like the
    -- daily run (ADR-105). NULL is „no time", and a time without a day means
    -- nothing — the day's field and this one merge apart (NFR-4.2a), so a
    -- day taken off on one device and a time set on another can leave one
    -- behind. Free of a CHECK for field-level LWW's sake, like due_date.
    due_time     TEXT,
    -- FR-7.7: the resolution record, the FR-25.17 packing record's shape
    -- applied to a task. The *when* may be named by the client, because a
    -- task is ticked off away from a network; the *who* is stamped by the
    -- server alone (invariant 3). Both are cleared when the task is
    -- reopened — a record must not outlive what it describes.
    resolved_at  TEXT,
    resolved_by_user_id TEXT REFERENCES users(id),
    -- FR-7.13: a reply to a trip note names the thread's first note. Written
    -- once — the server ignores it on every later op, as it does author_id —
    -- and one level deep, which a CHECK cannot say because it cannot see the
    -- parent row: the push path refuses a parent that is itself a reply, is
    -- not a note, or is another trip's. Deleting the first note deletes its
    -- thread.
    parent_id    TEXT REFERENCES comments(id) ON DELETE CASCADE,
    -- FR-7.13: a thread's optional title, meaningful on a first note only
    -- (the server drops it from a reply). Without one, a thread is shown by
    -- its first line.
    title        TEXT,
    -- FR-7.13: when the entry's words were last changed. Named by the client
    -- like resolved_at, because an edit happens offline too; NULL is „never
    -- edited".
    edited_at    TEXT,
    -- FR-7.15: the excursion a thread is about, named on its first note only
    -- (the server drops it from a reply and from anything that is not a
    -- note) and changed by the note's author alone, like its words. An
    -- excursion of another trip is refused; one already deleted when the
    -- note arrives costs the link, never the note. ON DELETE SET NULL: the
    -- note is the family's information and outlives the plan it was about.
    excursion_id TEXT REFERENCES excursions(id) ON DELETE SET NULL,
    -- FR-7.17: where a task stands inside its group on M25, by hand; NULL for
    -- never placed, which reads before every placed task (ADR-083). Any
    -- member may move a task, as any may retag it.
    position     INTEGER,
    -- FR-29.13: the idea a trip task was made from — excursions.idea_id's
    -- shape.
    idea_id      TEXT REFERENCES ideas(id) ON DELETE SET NULL,
    -- FR-29.21, FR-13.4: a task whose due day is a lead before an anchor
    -- (ADR-108) names the anchor's kind and the lead in days. 'idea': the
    -- idea in idea_id, whose planned_on less the lead is the day — an idea's
    -- preparation step, so moving the idea moves the step. 'entry': the
    -- entry in day_entry_id, likewise. 'trip_start': the
    -- trip's own start_date less the lead — a series task materialised from
    -- a destination profile. The day is read off the anchor, never stored, and
    -- due_date stays unused on such a row; an anchor that is gone (idea_id
    -- cleared by its ON DELETE SET NULL) leaves an ordinary task. NULL: an
    -- ordinary task, including a series task with no lead at all. Choosing a
    -- fixed day on the sheet clears both. Free of a CHECK like every column
    -- here, for field-level LWW's sake; the client offers four leads only.
    anchor_kind      TEXT,
    anchor_lead_days INTEGER,
    -- FR-29.21: 'entry' — the day-plan entry in day_entry_id, whose on_date
    -- less the lead is the day: a step of an entry's preparation. idea_id's
    -- shape and its reason for ON DELETE SET NULL.
    day_entry_id     TEXT REFERENCES day_entries(id) ON DELETE SET NULL,
    -- FR-13.4: the series task a trip task was materialised from,
    -- idea_id's shape — carries the origin line on M25, named after the
    -- trip's series. ON DELETE SET NULL: the todo outlives the series task
    -- it came from.
    destination_task_id TEXT REFERENCES destination_tasks(id) ON DELETE SET NULL,
    created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc  TEXT NOT NULL DEFAULT '',
    CHECK (is_task = 0 OR task_state IS NOT NULL)
);

-- FR-7.9: a per-person tick on a trip note (a `comments` row with
-- trip_item_id NULL and is_task = 0 — no column of its own). One row per
-- (comment, user) rather than an `acked_by` column on comments, because a
-- whole-field merge (NFR-4.2a) would let two people's ticks made at the same
-- time overwrite each other; ADR-073 has the reasoning, which is the same
-- one that put FR-7.4's own tasks in a table. Un-ticking sets `acked` back
-- rather than deleting the row — field-level LWW never deletes.
--
-- trip_id is carried directly, like every other trip-partition table
-- (`containers`, `comments`), because the sync partition's own scoping reads
-- a row's trip_id column, not a join through comment_id.
CREATE TABLE note_acks (
    id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    trip_id     TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    comment_id  TEXT NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
    user_id     TEXT NOT NULL REFERENCES users(id),
    acked       INTEGER NOT NULL DEFAULT 1 CHECK (acked IN (0,1)),
    -- FR-7.13: how far the tick reaches — the created_at/edited_at of the
    -- thread's newest entry when it was ticked. Compared with the entries' own
    -- stamps, so it is data against data and no two devices' clocks meet.
    -- NULL, on a tick from before threads, reads as „the first note as it
    -- was", which is what it was given for.
    seen_through TEXT,
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc TEXT NOT NULL DEFAULT '',
    UNIQUE (comment_id, user_id)
);

-- FR-7.13: a thread is read by its first note's id.
CREATE INDEX idx_comments_parent ON comments(parent_id);
-- FR-7.15: an excursion's delete looks its notes up to unlink them.
CREATE INDEX idx_comments_excursion ON comments(excursion_id);

-- ---------------------------------------------------------------------------
-- FR-27.4 planning refresh (ADR-016)
-- ---------------------------------------------------------------------------

-- Which templates a trip was generated from, so a change to one of them can
-- find the trips that follow it.
CREATE TABLE trip_template_sources (
    id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    trip_id     TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    template_id TEXT NOT NULL REFERENCES templates(id) ON DELETE CASCADE,
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc TEXT NOT NULL DEFAULT '',
    UNIQUE (trip_id, template_id)
);

CREATE TABLE trip_generated_positions (
    id                 TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    trip_id            TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    -- No FK: the row's *absence* is the signal that the user deleted it, and
    -- a cascade would erase the evidence along with the row.
    trip_item_id       TEXT NOT NULL,
    source_template_id TEXT NOT NULL,
    source_item_id     TEXT NOT NULL,
    traveler_id        TEXT NOT NULL DEFAULT '',
    -- The snapshot itself: the fields generation decides and propagation may
    -- therefore overwrite.
    name               TEXT NOT NULL,
    quantity           INTEGER NOT NULL,
    mode               TEXT NOT NULL,
    late_packer        INTEGER NOT NULL DEFAULT 0 CHECK (late_packer IN (0,1)),
    weight_grams       INTEGER,
    value_cents        INTEGER,
    category_name      TEXT,
    -- FR-27.7 preparation tasks as a JSON array of strings. One field on
    -- purpose: unlike `template_item_tasks`, nobody edits this concurrently —
    -- only the propagation writes it, and it is read as a whole.
    tasks              TEXT NOT NULL DEFAULT '[]'
                       CHECK (json_valid(tasks)),
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc        TEXT NOT NULL DEFAULT '',
    UNIQUE (trip_id, source_item_id, traveler_id)
);

CREATE TABLE trip_applied_changes (
    id                   TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    trip_id              TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    source_template_id   TEXT NOT NULL,
    source_template_name TEXT NOT NULL,
    kind                 TEXT NOT NULL CHECK (kind IN ('added','removed','changed')),
    item_name            TEXT NOT NULL,
    -- What changed, as JSON ({"field":"quantity","from":2,"to":3}) rather than
    -- as a sentence: the log is synced, and a sentence would freeze one
    -- language into the database — the view words it (i18n).
    detail               TEXT CHECK (detail IS NULL OR json_valid(detail)),
    created_at           TEXT NOT NULL DEFAULT (datetime('now')),
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc          TEXT NOT NULL DEFAULT ''
);

-- ---------------------------------------------------------------------------
-- Shopping list (FR-30)
-- ---------------------------------------------------------------------------

-- What a trip's people mean to buy that is not on the packing list — the
-- groceries of a holiday flat. The packing list's own buy-mode rows reach the
-- shopping list by projection, never by a copy here (ADR-066), so this table
-- holds only what nobody packs. `list` is FR-3.2's two lists in `mode`'s
-- vocabulary; `pack` is not one of them.
CREATE TABLE shopping_entries (                   -- FR-30.1
    id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    trip_id     TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    list        TEXT NOT NULL DEFAULT 'buy_local'
                CHECK (list IN ('buy_before','buy_local')),
    bought      INTEGER NOT NULL DEFAULT 0 CHECK (bought IN (0,1)),
    -- FR-30.9: the one tag an entry carries, or NULL for none. Free text
    -- rather than a reference: a shopping list's tags are „Supermarkt" and
    -- „Apotheke", made up on the spot for one trip, and a table of them would
    -- be a second list to keep beside the entries. NULL is a real answer —
    -- an entry typed in a hurry has no tag — and the list files it under its
    -- own heading. The bound is the same 40 characters the client enforces.
    tag         TEXT CHECK (tag IS NULL OR (length(tag) BETWEEN 1 AND 40)),
    -- FR-30.4: who bought it and when. The buyer is stamped by the server
    -- (invariant 3); the time is the tap's. Cleared when the purchase is
    -- taken back.
    bought_at         TEXT,
    bought_by_user_id TEXT REFERENCES users(id),
    -- FR-30.10: the day the purchase is due, FR-7.11's shape for a task —
    -- a calendar date (YYYY-MM-DD), no time and no zone, NULL for none (the
    -- normal state of an entry). No CHECK, for field-level LWW's sake; the
    -- reminder scheduler compares strings.
    due_date          TEXT,
    -- FR-30.12: who is to buy it — comments.assignee_user_id's shape for a
    -- task (FR-7.5), and like it the client's to set: invariant 3 concerns
    -- who acted, not whom a job is handed to. Nullable (nobody's in
    -- particular, the normal state) and free of a CHECK for field-level
    -- LWW's sake. The reminder asks it who hears about the entry.
    assignee_user_id  TEXT REFERENCES users(id),
    -- FR-7.16: trip_items.carried_over_at's twin — when closing the packing
    -- carried this entry to *at the destination*.
    carried_over_at   TEXT,
    -- FR-30.13: where the entry stands inside its heading, by hand; NULL for
    -- never placed, which reads before every placed line (ADR-083). Compared
    -- only inside one heading, so two headings may both count from 0; no
    -- CHECK and no UNIQUE, for field-level LWW's sake.
    position          INTEGER,
    -- FR-29.13: the idea it was made from — excursions.idea_id's shape.
    idea_id           TEXT REFERENCES ideas(id) ON DELETE SET NULL,
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc TEXT NOT NULL DEFAULT ''
);

-- ---------------------------------------------------------------------------
-- Excursions (FR-31, ADR-077): a small packing list inside a trip
-- ---------------------------------------------------------------------------

-- FR-31.1: a day hike or a hut night — its own list, packed on its own day.
-- The dates are calendar days (YYYY-MM-DD), both NULL while the day is not
-- known yet, equal for a one-day outing. No CHECK that the two are in order:
-- field-level LWW merges each alone, and two devices moving either end could
-- meet in a pair the CHECK refuses mid-merge (the client orders them on
-- write; a reader takes a reversed pair as its min and max).
CREATE TABLE excursions (
    id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    trip_id     TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    starts_on   TEXT,
    ends_on     TEXT,
    -- The Gruppe it was started from (FR-31.2), provenance for the screen's
    -- „aus Gruppe …" line only. No reference: nothing may keep a group from
    -- being deleted for the sake of a caption.
    source_template_id TEXT,
    -- FR-29.13: the idea it was made from (ADR-078) — a link on the result,
    -- never a list on the idea, so an idea may have several. An idea of its
    -- own trip only; one deleted before the row arrives costs the link.
    -- ON DELETE SET NULL: the result outlives the idea, and the idea it.
    idea_id     TEXT REFERENCES ideas(id) ON DELETE SET NULL,
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc TEXT NOT NULL DEFAULT ''
);

-- FR-31.3: who goes. A row per participant rather than a list column, so two
-- devices adding different people both win (ADR-073's reason for note_acks).
-- No rows means every traveller of the trip, so a traveller added to the trip
-- later is on an excursion nobody narrowed.
CREATE TABLE excursion_travelers (
    id           TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    trip_id      TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    excursion_id TEXT NOT NULL REFERENCES excursions(id) ON DELETE CASCADE,
    traveler_id  TEXT NOT NULL REFERENCES travelers(id) ON DELETE CASCADE,
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc TEXT NOT NULL DEFAULT ''
);

-- FR-31.4: one line of an excursion's list, with its **own** packed state —
-- the daypack is ticked on the morning of the hike whatever the suitcase said
-- weeks before (ADR-077). `trip_item_id` says where the thing comes from and
-- shares no tick with it; SET NULL, because a suitcase row taken off the trip
-- leaves the hike needing the thing all the same. Name and category are copied
-- as trip_items copies them, so the line reads without a join.
CREATE TABLE excursion_items (
    id                   TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    trip_id              TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    excursion_id         TEXT NOT NULL REFERENCES excursions(id) ON DELETE CASCADE,
    trip_item_id         TEXT REFERENCES trip_items(id) ON DELETE SET NULL,
    source_item_id       TEXT REFERENCES items(id),
    name                 TEXT NOT NULL,
    category_name        TEXT,
    assigned_traveler_id TEXT REFERENCES travelers(id) ON DELETE CASCADE,
    quantity             INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 0),
    packed_count         INTEGER NOT NULL DEFAULT 0
                         CHECK (packed_count >= 0 AND packed_count <= quantity),
    state                TEXT NOT NULL DEFAULT 'open'
                         CHECK (state IN ('open','partial','packed','skipped')),
    -- 'buy_local' is „vor Ort": the line is bought on the spot and never
    -- touches the trip's list; it is what M6's Vor-Ort list shows (FR-31.8).
    mode                 TEXT NOT NULL DEFAULT 'pack'
                         CHECK (mode IN ('pack','buy_local')),
    -- FR-31.8: when a vor-Ort line was bought, the tap's moment; NULL while
    -- it is still to buy. Nullable and free of a CHECK against `mode` for
    -- field-level LWW's sake, as trip_items.bought_from is.
    bought_at            TEXT,
    -- FR-31.7: the thing was not in the luggage when the excursion asked for
    -- it, because the suitcase was already closed. Stored rather than derived:
    -- it is a fact about that moment, which a later edit to the trip's list
    -- must not rewrite.
    not_in_luggage       INTEGER NOT NULL DEFAULT 0 CHECK (not_in_luggage IN (0,1)),
    -- FR-31.5: the line was made „für alle", so a participant who joins gets
    -- a row of it and one who leaves loses theirs. Stored rather than read off
    -- „every participant has a row": a set made for Andy and Sia by name reads
    -- the same, and only „für alle" should grow a row for a third person.
    for_all_participants INTEGER NOT NULL DEFAULT 0 CHECK (for_all_participants IN (0,1)),
    -- FR-30.13: trip_items.shopping_position's twin, for the line's place on
    -- M6's Vor-Ort list — not its place on the excursion's own list.
    shopping_position    INTEGER,
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc          TEXT NOT NULL DEFAULT ''
);

-- ---------------------------------------------------------------------------
-- The planner (§3.29, ADR-078): what the travellers might do on the trip
-- ---------------------------------------------------------------------------

-- FR-29.1: one idea — a title, and optionally a note, a link, one tag and
-- the rain-proof mark. The idea's further links are idea_links rows
-- (FR-29.22). The state is set by hand (FR-29.2); no vote moves it.
-- The link is rendered as an href, so a scheme other than http(s) is refused
-- here as well as by the client. The tag is a stable key of FR-29.10's closed
-- set, labelled by the client's catalogue. `author_id` is stamped by the
-- server on the insert (invariant 3); `created_at` is named by the client,
-- like comments.created_at, for the board's newest-first order.
CREATE TABLE ideas (
    id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    trip_id     TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    author_id   TEXT NOT NULL REFERENCES users(id),
    title       TEXT NOT NULL,
    note        TEXT,
    link        TEXT CHECK (link IS NULL OR link LIKE 'http://%' OR link LIKE 'https://%'),
    -- The list's order is the tag picker's (COLUMN_ENUMS).
    tag         TEXT CHECK (tag IS NULL OR tag IN ('hiking','swimming','culture','food','outing')),
    rain_proof  INTEGER NOT NULL DEFAULT 0 CHECK (rain_proof IN (0,1)),
    -- The list's order is the board's segments' (COLUMN_ENUMS).
    state       TEXT NOT NULL DEFAULT 'idea'
                CHECK (state IN ('idea','shortlisted','done','dropped')),
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc TEXT NOT NULL DEFAULT '',
    -- FR-29.14: the day an idea is planned on (YYYY-MM-DD) and, optionally,
    -- when on it (HH:MM). Nothing ties either to the trip's dates or to each
    -- other: field-level LWW merges each alone, and a CHECK refusing one would
    -- lose the user's choice. A reader treats a time without a day as none.
    planned_on  TEXT,
    planned_at  TEXT,
    -- FR-29.22: what the link is called on the idea; NULL shows its page's
    -- title or its site. The link itself stands first among the idea's links.
    link_label  TEXT
);

-- FR-29.13: an idea's delete looks up what came of it to unlink it.
CREATE INDEX idx_excursions_idea ON excursions(idea_id);
CREATE INDEX idx_comments_idea ON comments(idea_id);
CREATE INDEX idx_comments_day_entry ON comments(day_entry_id);
CREATE INDEX idx_shopping_entries_idea ON shopping_entries(idea_id);

-- FR-29.3: one person's vote on one idea. A row per (idea, person) rather than
-- a list on the idea, so two people voting at once both count — ADR-073's
-- reason for note_acks. Withdrawing sets `vote` to NULL rather than deleting
-- the row: field-level LWW never deletes. `user_id` is stamped by the server
-- on the insert, and only its own voter may change the row afterwards.
CREATE TABLE idea_votes (
    id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    trip_id     TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    idea_id     TEXT NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
    user_id     TEXT NOT NULL REFERENCES users(id),
    vote        TEXT CHECK (vote IS NULL OR vote IN ('up','down')),
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc TEXT NOT NULL DEFAULT '',
    UNIQUE (idea_id, user_id)
);

-- FR-29.4: the discussion of one idea. Its own table rather than a column on
-- `comments`, so that no reader of a trip's notes and tasks has to know that
-- ideas exist, and the planner module holds every row it shows (ADR-078).
CREATE TABLE idea_comments (
    id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    trip_id     TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    idea_id     TEXT NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
    author_id   TEXT NOT NULL REFERENCES users(id),
    body        TEXT NOT NULL,
    -- When the words were last changed, the client's clock like notes'
    -- comments.edited_at; NULL is never edited. Only the author may change them.
    edited_at   TEXT,
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc TEXT NOT NULL DEFAULT ''
);

-- FR-29.22: a further link on an idea, beside ideas.link. That column stays
-- the idea's link at position 0 (ADR-107); a further link's position may be
-- negative, so a link is moved before it without rewriting the idea. A row
-- per link rather than a list on the idea, so two people adding one at once
-- both keep theirs. Rendered as an href, hence the same CHECK as ideas.link.
CREATE TABLE idea_links (
    id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    trip_id     TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    idea_id     TEXT NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
    url         TEXT NOT NULL CHECK (url LIKE 'http://%' OR url LIKE 'https://%'),
    label       TEXT,
    position    INTEGER NOT NULL DEFAULT 1,
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc TEXT NOT NULL DEFAULT ''
);

-- FR-29.15: the day plan's own entries — what stands on a day of the trip
-- that is neither an idea, an excursion nor a task (a table booking). Its own
-- table, because such an entry has no votes, no thread and no state. Any
-- traveller may change one; `author_id` is stamped by the server.
CREATE TABLE day_entries (
    id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    trip_id     TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    author_id   TEXT NOT NULL REFERENCES users(id),
    -- FR-29.18: an entry, and the journey by public transport it may carry —
    -- `kind` is `connection` while it has legs. The legs are one JSON array —
    -- each leg `from`, `to`, `dep`, `arr` (local `YYYY-MM-DDTHH:MM`), `line`
    -- (empty for a walk) and, where the search or a link knew them, `mode`,
    -- `fromAt`, `toAt` and `via` (`[lat, lon]`) for its map — written whole
    -- by one person, never merged leg by leg. `link` is the provider's
    -- address it was read from, kept for the provider's own app (ADR-086).
    kind        TEXT NOT NULL DEFAULT 'note' CHECK (kind IN ('note', 'connection')),
    on_date     TEXT NOT NULL,
    at_time     TEXT,
    title       TEXT NOT NULL,
    note        TEXT,
    link        TEXT CHECK (link IS NULL OR link LIKE 'http://%' OR link LIKE 'https://%'),
    legs        TEXT CHECK (legs IS NULL OR json_valid(legs)),
    -- FR-29.18: the excursion a connection belongs to (its way there or
    -- back), the author's to choose; noteExcursion keeps it on an excursion of
    -- the trip. ON DELETE SET NULL: the connection outlives the excursion.
    excursion_id TEXT REFERENCES excursions(id) ON DELETE SET NULL,
    -- FR-29.18: which way it is on that excursion — there (`out`) or back
    -- (`back`); null for a connection of no excursion, or one listed beside
    -- the two. Two devices filling one slot apart both keep theirs.
    excursion_role TEXT CHECK (excursion_role IS NULL OR excursion_role IN ('out', 'back')),
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc TEXT NOT NULL DEFAULT ''
);

-- FR-29.15: whom a day-plan entry is for. A row per traveller, as
-- excursion_travelers keeps an excursion's, so two devices naming different
-- people both win. No rows means every traveller of the trip, so a traveller
-- added to the trip later is on every entry nobody narrowed.
CREATE TABLE day_entry_travelers (
    id           TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    trip_id      TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    day_entry_id TEXT NOT NULL REFERENCES day_entries(id) ON DELETE CASCADE,
    traveler_id  TEXT NOT NULL REFERENCES travelers(id) ON DELETE CASCADE,
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc TEXT NOT NULL DEFAULT ''
);

-- FR-29.5: one picture on an idea. The row syncs — which picture, its hash,
-- where it stands — and the bytes do not: they live in idea_image_bytes and
-- move over their own endpoints (ADR-002). A row is created only by the
-- upload, which is why a push may change `position` and nothing else. The
-- lowest position is the idea's cover; two rows on one position read in id
-- order, so a concurrent upload and reorder need no uniqueness to agree.
CREATE TABLE idea_images (
    id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    trip_id     TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    idea_id     TEXT NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
    image_hash  TEXT NOT NULL,
    position    INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc TEXT NOT NULL DEFAULT ''
);

-- FR-29.5: the bytes of one idea picture — outside the sync envelope, and
-- gone with their row. 500 KB, not item_images' 150 KB: an item photo answers
-- *which jacket*, an idea's has to show a place.
CREATE TABLE idea_image_bytes (
    image_id   TEXT PRIMARY KEY REFERENCES idea_images(id) ON DELETE CASCADE,
    image      BLOB NOT NULL,
    mime       TEXT NOT NULL DEFAULT 'image/jpeg' CHECK (mime = 'image/jpeg'),
    CHECK (length(image) <= 512000)                         -- FR-29.5: 500 KB
);

-- FR-29.17: one GPX track on an idea. The row syncs — what the uploading
-- device read from the file: the figures, and `line`, the track thinned to
-- at most 800 points as a polyline string (precision 5), which every screen
-- draws from — and the file itself does not: it lives in idea_track_gpx and
-- moves over its own endpoint (ADR-002, ADR-085). A row is created only by
-- the upload, so a push may change what a person sets — the name, the kind,
-- `with_kid`, the pauses and the place — and nothing the file says. The
-- heights are NULL for a file without any.
CREATE TABLE idea_tracks (
    id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    trip_id     TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    idea_id     TEXT NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
    name        TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
    file_name   TEXT NOT NULL CHECK (length(file_name) BETWEEN 1 AND 255),
    kind        TEXT NOT NULL DEFAULT 'hike' CHECK (kind IN ('hike','bike')),
    with_kid    INTEGER NOT NULL DEFAULT 0 CHECK (with_kid IN (0,1)),
    pause_min   INTEGER NOT NULL DEFAULT 0 CHECK (pause_min BETWEEN 0 AND 480),
    position    INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
    gpx_hash    TEXT NOT NULL,
    distance_m  INTEGER NOT NULL CHECK (distance_m >= 0),
    ascent_m    INTEGER CHECK (ascent_m IS NULL OR ascent_m >= 0),
    descent_m   INTEGER CHECK (descent_m IS NULL OR descent_m >= 0),
    max_ele_m   INTEGER,
    point_count INTEGER NOT NULL CHECK (point_count >= 2),
    line        TEXT NOT NULL CHECK (length(line) BETWEEN 1 AND 16000),
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc TEXT NOT NULL DEFAULT ''
);

-- FR-29.17: the GPX file of one track, as it was uploaded — outside the sync
-- envelope, and gone with its row. Read back only to be downloaded.
CREATE TABLE idea_track_gpx (
    track_id   TEXT PRIMARY KEY REFERENCES idea_tracks(id) ON DELETE CASCADE,
    gpx        BLOB NOT NULL,
    CHECK (length(gpx) <= 5242880)                          -- FR-29.17: 5 MB
);

-- FR-31.15: one GPX track on an excursion, and its file — an idea's track
-- (above) column for column but the excursion it hangs on. Two tables of
-- their own rather than one shared by both holders, so each half stays with
-- its feature (ADR-089).
CREATE TABLE excursion_tracks (
    id           TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    trip_id      TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    excursion_id TEXT NOT NULL REFERENCES excursions(id) ON DELETE CASCADE,
    name        TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
    file_name   TEXT NOT NULL CHECK (length(file_name) BETWEEN 1 AND 255),
    kind        TEXT NOT NULL DEFAULT 'hike' CHECK (kind IN ('hike','bike')),
    with_kid    INTEGER NOT NULL DEFAULT 0 CHECK (with_kid IN (0,1)),
    pause_min   INTEGER NOT NULL DEFAULT 0 CHECK (pause_min BETWEEN 0 AND 480),
    position    INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
    gpx_hash    TEXT NOT NULL,
    distance_m  INTEGER NOT NULL CHECK (distance_m >= 0),
    ascent_m    INTEGER CHECK (ascent_m IS NULL OR ascent_m >= 0),
    descent_m   INTEGER CHECK (descent_m IS NULL OR descent_m >= 0),
    max_ele_m   INTEGER,
    point_count INTEGER NOT NULL CHECK (point_count >= 2),
    line        TEXT NOT NULL CHECK (length(line) BETWEEN 1 AND 16000),
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc TEXT NOT NULL DEFAULT ''
);

CREATE TABLE excursion_track_gpx (
    track_id   TEXT PRIMARY KEY REFERENCES excursion_tracks(id) ON DELETE CASCADE,
    gpx        BLOB NOT NULL,
    CHECK (length(gpx) <= 5242880)                          -- FR-31.15: 5 MB
);

-- ---------------------------------------------------------------------------
-- Destination profiles (FR-13)
-- ---------------------------------------------------------------------------

-- FR-33.1: a meal of a trip's meal plan (§3.33, ADR-092) — a dish on a day,
-- in one of four slots, cooked or eaten out. A slot is a place on the day,
-- not a uniqueness rule: two devices planning the same dinner offline both
-- keep theirs. `on_date` and `at_time` are day_entries' shapes; no CHECK on
-- them for field-level LWW's sake.
CREATE TABLE meals (
    id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    trip_id     TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    on_date     TEXT NOT NULL,
    -- The list's order is the day's, and the meal plan's (COLUMN_ENUMS).
    slot        TEXT NOT NULL DEFAULT 'dinner'
                CHECK (slot IN ('breakfast', 'lunch', 'snack', 'dinner')),
    title       TEXT NOT NULL,
    kind        TEXT NOT NULL DEFAULT 'cook' CHECK (kind IN ('cook', 'out')),
    at_time     TEXT,
    note        TEXT,
    -- Eaten out: where — free text, a shortlisted idea's title copied in.
    place       TEXT,
    -- FR-33.8: who cooks it — shopping_entries.assignee_user_id's shape, the
    -- client's to set (invariant 3 concerns who acted).
    cook_user_id TEXT REFERENCES users(id),
    -- FR-33.6: the excursion a picnic is taken on, and when it went into
    -- that excursion's rucksack (NULL while not). ON DELETE SET NULL: the
    -- meal outlives the excursion; noteExcursion keeps it on the trip's own.
    excursion_id TEXT REFERENCES excursions(id) ON DELETE SET NULL,
    excursion_packed_at TEXT,
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc TEXT NOT NULL DEFAULT ''
);

-- FR-33.2: an ingredient of a meal, and a line of the trip's shopping list
-- by projection (FR-33.3) — never a copy in shopping_entries. The amount is
-- free text, as typed. The purchase record is FR-30.4's, stamped by the
-- server; `position` orders the meal's own list, `shopping_position` the
-- line's place on M6 (FR-30.13, ADR-083). The amount is summed on M6 only
-- (FR-33.14), never written back.
CREATE TABLE meal_ingredients (
    id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    trip_id     TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    meal_id     TEXT NOT NULL REFERENCES meals(id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    amount      TEXT,
    list        TEXT NOT NULL DEFAULT 'buy_local' CHECK (list IN ('buy_before', 'buy_local')),
    position    INTEGER,
    bought      INTEGER NOT NULL DEFAULT 0 CHECK (bought IN (0, 1)),
    bought_at         TEXT,
    bought_by_user_id TEXT REFERENCES users(id),
    shopping_position INTEGER,
    -- FR-33.13: fresh (1) or durable (0), set by hand; NULL until set, when
    -- the name's last setting on the device or the built-in list decides —
    -- a client-side rule (invariant 4), so the column only stores the choice.
    fresh       INTEGER CHECK (fresh IS NULL OR fresh IN (0, 1)),
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc TEXT NOT NULL DEFAULT ''
);

CREATE TABLE destination_profiles (               -- FR-13.2
    id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    series_id   TEXT NOT NULL UNIQUE REFERENCES trip_series(id) ON DELETE CASCADE,
    notes       TEXT,
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc TEXT NOT NULL DEFAULT ''
);

CREATE TABLE destination_checklist_items (        -- FR-13.3
    id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    profile_id  TEXT NOT NULL REFERENCES destination_profiles(id) ON DELETE CASCADE,
    label       TEXT NOT NULL,
    mode        TEXT NOT NULL DEFAULT 'buy_local'
                CHECK (mode IN ('pack','buy_before','buy_local')),
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc TEXT NOT NULL DEFAULT ''
);

-- FR-13.4: a task that belongs to the destination, not the luggage —
-- template_tasks' shape and reason (two devices, two tasks, no overwrite).
-- Writing the first one creates the profile lazily, as a note or a
-- checklist entry does.
CREATE TABLE destination_tasks (
    id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    profile_id  TEXT NOT NULL REFERENCES destination_profiles(id) ON DELETE CASCADE,
    task        TEXT NOT NULL,
    -- FR-13.4: a lead before the trip's start, or NULL for no due day —
    -- comments.lead_days' shape, FR-29.21's four leads and two longer ones.
    -- Free of a CHECK for field-level LWW's sake.
    lead_days   INTEGER,
    -- FR-13.4: an optional default assignee, applied only when they are a
    -- member of the trip a task materialises on (FR-7.5); a series has no
    -- roster of its own. G-8: Local and Single-User Mode store none.
    assignee_user_id TEXT REFERENCES users(id),
    field_hlcs TEXT NOT NULL DEFAULT '{}',  -- per-field HLC record (NFR-4.2a field-level LWW, ADR-022)
    updated_hlc TEXT NOT NULL DEFAULT ''
);

-- ---------------------------------------------------------------------------
-- Notifications (FR-6)
-- ---------------------------------------------------------------------------

CREATE TABLE notifications (
    id         TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    user_id    TEXT NOT NULL REFERENCES users(id),
    kind       TEXT NOT NULL,
    payload    TEXT NOT NULL CHECK (json_valid(payload)),          -- FR-6.3 deep link
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    read_at    TEXT
);

CREATE TABLE push_subscriptions (
    id         TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    user_id    TEXT NOT NULL REFERENCES users(id),
    endpoint   TEXT NOT NULL UNIQUE,
    p256dh     TEXT NOT NULL,
    auth       TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ---------------------------------------------------------------------------
-- Sync plumbing (NFR-4.2a, Sync_API_Spec)
-- ---------------------------------------------------------------------------

CREATE TABLE change_log (
    seq          INTEGER PRIMARY KEY AUTOINCREMENT,
    trip_id      TEXT REFERENCES trips(id) ON DELETE CASCADE,  -- NULL = master partition
    entity_table TEXT NOT NULL,
    entity_id    TEXT NOT NULL,
    deleted      INTEGER NOT NULL DEFAULT 0 CHECK (deleted IN (0,1)),
    hlc          TEXT NOT NULL
);

CREATE TABLE conflict_log (
    id            TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    trip_id       TEXT REFERENCES trips(id) ON DELETE CASCADE,  -- NULL = master partition
    entity_table  TEXT NOT NULL,
    entity_id     TEXT NOT NULL,
    field         TEXT NOT NULL,
    losing_value  TEXT,
    winning_value TEXT,
    -- The push that lost, and who pushed it: the mutation groups the
    -- entries one revert restores together (state+packed_count), the
    -- actor is the person to tell (NFR-4.2a audit and revert).
    mutation_id   TEXT NOT NULL,
    actor_user_id TEXT NOT NULL,
    resolved_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    reverted      INTEGER NOT NULL DEFAULT 0 CHECK (reverted IN (0,1))
);

-- Who took a packing claim from whom (FR-5.7). Its own table beside
-- conflict_log rather than a row in it (ADR-028): that one holds merge
-- losers, and one table for two unrelated kinds of event is how a log
-- stops being readable. item_name is stored rather than joined so the
-- record stays readable after the row it names is deleted.
CREATE TABLE lock_events (
    id           TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    trip_id      TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    trip_item_id TEXT NOT NULL,
    item_name    TEXT NOT NULL,
    from_user_id TEXT NOT NULL REFERENCES users(id),
    to_user_id   TEXT NOT NULL REFERENCES users(id),
    created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- Who changed what, and when (FR-32.1, ADR-084): one entry per write the
-- server applied, attributed to the account that pushed it. trip_id is the
-- trip the change is *about*, not the feed it travelled on — a trip's own
-- master-partition rows (its name and dates, its roster) belong in its log —
-- and NULL is the inventory. The names are stored rather than joined, like
-- lock_events.item_name, so an entry stays readable after its row is gone.
-- changes holds {"field": [before, after]} for every field the write
-- actually changed; a delete's holds what the row held, [before, null].
CREATE TABLE activity_log (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    trip_id       TEXT REFERENCES trips(id) ON DELETE CASCADE,  -- NULL = inventory
    entity_table  TEXT NOT NULL,
    entity_id     TEXT NOT NULL,
    op            TEXT NOT NULL CHECK (op IN ('insert', 'update', 'delete')),
    label         TEXT NOT NULL,
    subject       TEXT,
    changes       TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(changes)),
    actor_user_id TEXT NOT NULL,
    created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- Idempotency memo of the push endpoint, keyed per pushing user (C9c).
CREATE TABLE mutations (
    user_id     TEXT NOT NULL,     -- '' for a memo written before the per-user key
    mutation_id TEXT NOT NULL,
    outcome     TEXT NOT NULL,
    conflicts   TEXT,              -- JSON array of dropped fields
    seq         INTEGER NOT NULL DEFAULT 0,
    reason      TEXT,              -- why it was refused; NULL for any other outcome and an older memo
    PRIMARY KEY (user_id, mutation_id)
);

-- The cursor each device last pulled a feed to, and when (A2, ADR-110).
CREATE TABLE pull_positions (
    feed    TEXT NOT NULL,     -- trip id, '' for the master feed
    device  TEXT NOT NULL,     -- the device id of the puller's HLC
    cursor  INTEGER NOT NULL,  -- next_cursor of its last pull
    seen_at TEXT NOT NULL,     -- RFC 3339, UTC
    PRIMARY KEY (feed, device)
);

-- The highest tombstone seq the retention sweep purged per feed (A2, ADR-110).
CREATE TABLE feed_horizons (
    feed           TEXT PRIMARY KEY,  -- trip id, '' for the master feed
    purged_through INTEGER NOT NULL
);

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------

CREATE INDEX idx_change_log_master ON change_log (seq) WHERE trip_id IS NULL;
CREATE INDEX idx_change_log_trip   ON change_log (trip_id, seq);
-- The two hot conflict_log queries: the per-partition listing (trip_id = ?
-- for a trip, IS NULL for the master half, newest first) and the revert's
-- lookup of everything one push lost together.
CREATE INDEX idx_conflict_log_partition ON conflict_log (trip_id, resolved_at DESC, id);
CREATE INDEX idx_conflict_log_mutation  ON conflict_log (mutation_id, entity_table, entity_id);
-- The two activity listings, newest first: one trip's, and the inventory's.
CREATE INDEX idx_activity_log_trip      ON activity_log (trip_id, id) WHERE trip_id IS NOT NULL;
CREATE INDEX idx_activity_log_inventory ON activity_log (id) WHERE trip_id IS NULL;
CREATE INDEX idx_item_dependencies_main ON item_dependencies (depends_on_item_id);
CREATE INDEX idx_idea_comments_idea ON idea_comments (idea_id);
CREATE INDEX idx_idea_images_idea ON idea_images (idea_id);
CREATE INDEX idx_idea_links_idea ON idea_links (idea_id);
CREATE INDEX idx_day_entries_trip ON day_entries (trip_id, on_date);
CREATE INDEX idx_meals_trip ON meals (trip_id, on_date);
CREATE INDEX idx_meal_ingredients_meal ON meal_ingredients (meal_id);
CREATE INDEX idx_idea_tracks_idea ON idea_tracks (idea_id);
CREATE INDEX idx_day_entries_excursion ON day_entries(excursion_id);
CREATE INDEX idx_day_entry_travelers_entry ON day_entry_travelers (day_entry_id);
CREATE INDEX idx_excursion_tracks_excursion ON excursion_tracks (excursion_id);
CREATE INDEX idx_item_tags_tag ON item_tags (tag_id);
CREATE INDEX idx_lock_events_trip ON lock_events (trip_id, created_at DESC);
CREATE INDEX idx_notifications_user ON notifications (user_id, created_at DESC);
CREATE INDEX idx_push_subscriptions_user ON push_subscriptions (user_id);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_template_includes_included ON template_includes (included_template_id);
CREATE INDEX idx_template_item_tasks_position ON template_item_tasks (template_item_id);
CREATE INDEX idx_trip_applied_changes_trip ON trip_applied_changes (trip_id, created_at);
CREATE INDEX idx_trip_generated_positions_trip ON trip_generated_positions (trip_id);
CREATE INDEX idx_trip_items_trip   ON trip_items (trip_id);
-- FR-4.5: a trip has exactly one Owner. No client can reach the role
-- (authorizeMaster refuses every client-sent 'owner' and freezes the
-- creator's row), so this index can only ever catch a server bug — which
-- is what it is for.
CREATE UNIQUE INDEX idx_trip_members_owner ON trip_members (trip_id) WHERE role = 'owner';
CREATE INDEX idx_trip_template_sources_template ON trip_template_sources (template_id);
