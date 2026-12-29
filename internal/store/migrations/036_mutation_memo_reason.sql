-- 036 — Sync-API P-5: the idempotency memo keeps why a mutation was refused, so a
-- replay can say it again. Memos written before keep none; column comments in schema.sql.

ALTER TABLE mutations ADD COLUMN reason TEXT;
