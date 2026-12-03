-- 034 — C9c: the push endpoint's idempotency memo is keyed per user, so one
-- account's mutation_id never answers another account's push as a
-- duplicate. Memos written before keep user_id '' and still answer a replay
-- of their own mutation. The comments on the columns live in schema.sql
-- (ADR-067 driver 4).

CREATE TABLE mutations_per_user (
    user_id     TEXT NOT NULL,
    mutation_id TEXT NOT NULL,
    outcome     TEXT NOT NULL,
    conflicts   TEXT,
    seq         INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, mutation_id)
);

INSERT INTO mutations_per_user (user_id, mutation_id, outcome, conflicts, seq)
SELECT '', mutation_id, outcome, conflicts, seq FROM mutations;

DROP TABLE mutations;
ALTER TABLE mutations_per_user RENAME TO mutations;
