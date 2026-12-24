# Copy from

One row per recurring kind of change: copy the file named, test it like its neighbour, then run the command.
The paths are under the table. `-` means nothing beyond `make ci`.
`make ci` runs no Playwright: an e2e case is proved by the PR's run or `make ci-remote`.

| Kind of change | Copy this | Its test | Then run |
|---|---|---|---|
| an entry in a screen's overflow menu | [`setHeaderActions`][menu], `overflow: true` | the screen's spec | - |
| a create action | [`m4-add`][add] (`primary: true`, [API][api]), [`m4-fab`][fab] | [wide][wide], [M4-36][m436] | - |
| an action on a trip | [`tripRowActions`][acts], [`TRIP_ACTION_VIEW`][view] | [rule][actst], [e2e][list] | - |
| a route inside a trip | [flat table][router], [`tripSubPath`][paths]; `meta.parent` required | [back][back] | - |
| a pure rule | a file in [`domain/`][domain] | a spec in [`__tests__/`][dtest] | `make client-purity` |
| a file download | [`saveText`][save] | [export spec][saved] | - |
| a synced column | see [A synced column](#a-synced-column) | [Go][migt], [client][regt] | `make wire` |
| a server refusal message at start-up | the `says` table of [`TestOpen_RefusesWhatItCannotPlace`][refuse] | same | - |
| a log line asserted in a test | [JSON handler, `decodeLogLine`][log] | same | - |
| a jitpackd subcommand | [`token.go`][token], dispatched in [`main.go`][main] | [`token_test.go`][tokent] | - |
| a touch target measured in e2e | [`reach()`][reach], as [E2E-G6-04][g604] uses it | same | - |
| a Playwright case for one screen | [README][e2e], that screen's spec (a module: `client/e2e/<module>/`) | - | [1] |
| UI copy | `client/src/i18n/messages/<area>/`; a module: `client/src/<module>/i18n/` | [surface][surface] | - |
| a check script | [`bundle-size-gate.mjs`][bundle] | [`bundle-size-gate.test.mjs`][bundlet] | [2] |

[1] `make e2e-module M=<module>` for a module's cases.
[2] Only in exchange for an old gate, named in the same PR ([CODING_PRINCIPLES](CODING_PRINCIPLES.md) §6).
Name both the script and its test in the `Makefile` and in `.github/workflows/ci.yml`, or they never run.
UI copy is always a pair, `en.ts` and `de.ts`. A trip action to copy is `exportTrip`.

## A synced column

Use `make new-column` once it exists. Until then, follow commit `74988abb`, which added
[migration 033][m033]:

1. [`schema.sql`][schema], the migration, [`tables_registry.go`][reg]
2. [`types/domain.ts`][types], [`sync/rows.ts`][rows], [`sync/tableRegistry.ts`][treg]
3. the mutation file, there [`sync/mutations/tasks.ts`][mut]

## Three rules to know first

1. [`scripts/file-size-budget.txt`][size]: never raise a number or add a line. When a listed file gets shorter,
   lower its number to the exact length; at 800 or fewer, delete its line. Growth goes to a new file.
   A feature that touches a file over 1000 lines takes one part out of it in the same PR (CODING_PRINCIPLES §3).
2. A new e2e case id needs its line in [`ui-test-spec/`](ui-test-spec/README.md) and in
   [`e2e-ledger/status.md`](e2e-ledger/status.md).
3. Bundle size: the budget in [`scripts/bundle-size-gate.mjs`][bundle] is raised only by the owner, by hand in
   review. Load a heavy part with `import()`.

[menu]: ../client/src/views/trips/PackingListPage.vue#L359-L435
[add]: ../client/src/views/trips/PackingListPage.vue#L385-L391
[api]: ../client/src/composables/shared/useHeaderActions.ts
[m436]: ../client/e2e/packing-list.spec.ts#L105
[fab]: ../client/src/views/trips/PackingListPage.vue#L764-L775
[wide]: ../client/e2e/desktop-wide.spec.ts
[acts]: ../client/src/domain/trips.ts#L129
[actst]: ../client/src/domain/__tests__/trips.spec.ts#L126
[view]: ../client/src/views/trips/TripListPage.vue#L567
[list]: ../client/e2e/trip-list.spec.ts
[router]: ../client/src/router/index.ts
[paths]: ../client/src/router/paths.ts
[back]: ../client/src/router/__tests__/backTarget.spec.ts
[domain]: ../client/src/domain
[dtest]: ../client/src/domain/__tests__
[save]: ../client/src/lib/download.ts
[saved]: ../client/src/composables/__tests__/tripExport.spec.ts
[migt]: ../internal/store/migrate_test.go
[regt]: ../client/src/sync/__tests__/tableRegistry.spec.ts
[refuse]: ../internal/store/migrate_test.go#L110
[log]: ../internal/api/request_logging_internal_test.go#L36
[token]: ../cmd/jitpackd/token.go
[main]: ../cmd/jitpackd/main.go#L55
[tokent]: ../cmd/jitpackd/token_test.go
[reach]: ../client/e2e/helpers/reach.ts
[g604]: ../client/e2e/packing-list.spec.ts#L214
[e2e]: ../client/e2e/README.md
[surface]: ../client/src/__tests__/surface.spec.ts
[bundlet]: ../scripts/bundle-size-gate.test.mjs
[m033]: ../internal/store/migrations/033_task_day_entry_anchor.sql
[schema]: ../internal/store/schema.sql
[reg]: ../internal/store/tables_registry.go
[types]: ../client/src/types/domain.ts
[rows]: ../client/src/sync/rows.ts
[treg]: ../client/src/sync/tableRegistry.ts
[mut]: ../client/src/sync/mutations/tasks.ts
[size]: ../scripts/file-size-budget.txt
[bundle]: ../scripts/bundle-size-gate.mjs
