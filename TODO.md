# Todo / roadmap

One line per item, newest at the end. A finished item is deleted.

## Open

- Generate the client's cascade edges (`cascadeParents` in the `RowSpec`s) from `tables_registry.go` via `make wire`, as `tables.ts` already is; today `cascade.spec.ts` holds them to `schema.sql` and the conformance corpus to the store (review plan A3 follow-up).
- Wide frame (ADR-114) follow-ups: the other FAB screens (M7, M9, M6, M25, M28 …) register their FAB as a `primary` head action from 1200 px; a desktop pass over the trip views other than M4; the mockup's `/` shortcut that opens the search.
- G-2: the sync detail sheet lists the changes that were not sent, with send again, discard, copy all and send all again, each with its Playwright case and the G-2 text in dev-docs/ui-spec/global-patterns.md; Sync-API 5.1 still says no screen lists them.
- After a login change in another tab, the open page still shows the first account's rows, pulls with the new account's token, and its row cache stays active, so it can write into the cache the new login has claimed.
- G-2: the indicator says *Synced* at start until the first drain, for as long as a hanging storage open takes (8 s deadline).
- Sync push: the server answers `duplicate` for a replay whose recorded outcome was a refusal; the answer should carry the recorded outcome and reason. Until then the client judges by the pulled row and sets aside what that does not show (Sync-API §5.1).
- Unconfirmed changes (Sync-API §5.1), two rare cases in `client/src/sync/unconfirmedChanges.ts` (`note`, `judgeRest`): an edit answered `duplicate` is forgotten once a later delete of the row is queued instead of accepted; a delete refused as `out_of_scope` with a lost answer, of a row the trip never held, is taken as applied.
