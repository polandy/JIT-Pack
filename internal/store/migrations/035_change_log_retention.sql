-- 035 — A2, ADR-110: device pull positions and per-feed purge horizons; column comments in schema.sql.

CREATE TABLE pull_positions (
    feed    TEXT NOT NULL,
    device  TEXT NOT NULL,
    cursor  INTEGER NOT NULL,
    seen_at TEXT NOT NULL,
    PRIMARY KEY (feed, device)
);

CREATE TABLE feed_horizons (
    feed           TEXT PRIMARY KEY,
    purged_through INTEGER NOT NULL
);
