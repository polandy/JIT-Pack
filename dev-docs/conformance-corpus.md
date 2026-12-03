# Conformance corpus

The server's store and the client's Local Mode apply the same mutations, and each has its own code for doing so: Go's
write pipeline and `tableSpecs.cascades` beside SQLite's `ON DELETE CASCADE` on one side, the write funnel, the stores
and `cascade.ts` on the other. The corpus is the one set of cases both run, so a rule that changes on one side fails
the other side's runner until both agree.

## Where it lives

- The cases: `internal/store/testdata/conformance/*.json`, one file per concern (`cascade.json`, `merge.json`).
- The Go runner: `internal/store/conformance_test.go` — a fresh store per case, rows inserted as SQL, mutations
  through `ApplyMutation`/`ApplyMasterMutation`, rows read back with `SELECT *`.
- The TS runner: `client/src/sync/__tests__/conformance.spec.ts` — the real stores, the write funnel and a delete's
  `cascadeChanges`, routed to the stores as the orchestrator routes Local Mode's changes.

## A case

```json
{
  "name": "a deleted meal takes its ingredients and leaves the other meal's",
  "spec": "Sync-API §4",
  "rows": [{ "table": "meals", "id": "meal-1", "row": { "trip_id": "t1", "on_date": "2026-07-11", "title": "Risotto" } }],
  "mutations": [{ "partition": "trip", "op": "delete", "table": "meals", "id": "meal-1", "hlc": "0000000009000-0000-aaaaaaaa" }],
  "expect": [{ "table": "meals", "id": "meal-1", "row": null }]
}
```

- `rows` are the start state, in schema column names; every NOT NULL column the schema has no default for is given.
  The file's `actor` is the one user the Go runner creates; a case references it wherever a row names a user.
- `mutations` run in order; `partition` is `trip` or `master`, and a trip mutation finds its trip in its fields'
  `trip_id`, else in the start row's.
- `expect` names a row's columns as a subset, or `null` for a row that must be gone. A boolean equals SQLite's `0`/`1`.
- `"only": "go"` keeps a case off the client, with the reason in `why`. Today that is every case of a stale or
  concurrent write: Local Mode has one writer, so field clocks never decide anything there.

## What it does not hold

- **An upsert of a row the device does not hold.** The server inserts it; the client's funnel drops it, since
  re-creating a row somebody deleted would resurrect it. Both are right for their side.
- **`ON DELETE SET NULL`.** The server nulls the reference, the client keeps it dangling, and its readers treat a gone
  origin as none — so a case asserts the row survives, never the column.
