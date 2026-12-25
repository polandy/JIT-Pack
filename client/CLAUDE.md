# CLAUDE.md — the client (`client/`)

The detail of the root `CLAUDE.md`'s rules that only the client has to know. The root file still holds every invariant
in short form; this one is what you need open while changing code below `client/`.

## Invariant 9 — colors, type and icons come from token tables

**Colors come from one token table** — `client/src/theme/palette.css` (`--ct-*`, the *Bergluft* palette, ADR-048: Nacht
dark default, Tag behind `jitpack-day`). Ionic's variables consume those tokens; no parallel color system and no
hard-coded color — **not even as `var(--x, #fallback)`**. One written exception: the §3.28 item mark's glyphs paint
their own colours (ADR-021; confined by FR-28.5/G-15 and `markRendering.spec.ts`). Above the palette sit the **role
anchors** (`--jp-brand`, `--jp-action`, `--jp-done`, G-11/FR-21.7): a component asks for the role. **Type comes from
`client/src/theme/typography.css`** (`--jp-text-*` scale, `.jp-*` role classes): a view never sets its own
`font-family`, `font-size`, `font-weight` or `letter-spacing`. **A screen's name is a role too** — `.jp-page-title`,
rendered once by the frame's `PageHead` from the head each screen registers (G-9, ADR-050); the app bar names no page
except on a scrolled trip view (G-1, ADR-116): there a view registers through `useTripFrame` and wraps its content in
`TripContent`, never `setHeaderTitle` and a bare `IonContent`.
**Icons have their own scale** (`--jp-icon-*`): `font-size` on an `ion-icon` is a glyph box, not a text size (G-13,
FR-21.5/21.6). How a screen is laid out and behaves is decided in `dev-docs/design-concept.md`; read the section of the
component you change.

## Invariant 9b — shape comes from a third table, enforced by a gate

`client/src/theme/surfaces.css` (`--jp-r*` radius scale, three elevation casts, `.jp-card`, `--jp-sheet-inset` applied
by `SheetModal`). Depth is a role: **page → card → sunken**, `--jp-surface-*`; Ionic's background variables resolve
through them. Elevation is one geometry cast in the flavour's ink (offsets in `surfaces.css`, ink in `palette.css`).
`scripts/design-tokens-gate.mjs` rejects a raw colour (in every notation), raw type declaration, raw `border-radius`
length or raw `box-shadow` in `client/src` outside the three theme files. Five carve-outs, by rule not allowlist: a
`color-mix()` whose colour arguments are all `var(--…)`/`transparent`/`currentColor`; `50%`; a `0 0 0 <n>px` ring;
`letter-spacing: 0`/`normal`; SVG text (font-size is an attribute in the template). **Why this exists:** a card can pass
every colour rule and still be the colour of the page behind it — only a rendered pixel can tell you (G-14, FR-21.8).

## The kernel's catalogue is split by area

`client/src/i18n/messages/<area>/en.ts` and `de.ts` — `shared`, `inventory`, `templates`, `packing`, `trips`,
`tasks`, `dashboard`, `excursions`, `tracks`, `settings`, `sync` — assembled by `messages/en.ts`/`de.ts`, which change
only when an area is added. A key goes
into the area its prefix belongs to; a copy change reads that one pair, not the whole catalogue. Each `de.ts` is typed
against its `en.ts`, so a key missing in German fails the type check in the file it is missing from.

## Vitest

- **A spec declares its own environment.** Default is `node`; a spec whose subject touches `localStorage`, `document`
  or `window` carries a `// @vitest-environment jsdom` docblock **even if the suite is green without it** — production
  code reading a DOM global inside a `try` takes the `catch` under `node` and the spec passes against the error path.
- **The globals come from one harness**, `client/src/__tests__/harness.ts` (`installHarness()` in `beforeEach`):
  pinia, `fetch`, `WebSocket`, response builders. It stubs `localStorage` only under `node`. A spec owns anything
  bespoke and stubs after the call.
- **`public/sw.js` cannot import the app**: `notifications/__tests__/workerBody.spec.ts` holds its sentence choice to
  `messages.ts`, `workerWire.spec.ts` its push-body names to the generated `WebPushMessage` and notification words.
- **Every export and every i18n key has a reader outside specs and e2e**, or is named with a reason —
  `client/src/__tests__/surface.spec.ts` (ARCH-31), the client's equivalent of `internal/store/surface_test.go`.

## Playwright — a UI change ships a *running* case (owner's rule)

- Cover the global patterns, not only the screen at hand — `client/e2e/global-nav.spec.ts` owns navigation and app-bar
  behaviour.
- Assert what is *rendered*, never only the URL; scope to `ion-router-outlet > .ion-page:not(.ion-page-hidden)`.
- Never a `waitForTimeout`. If nothing observable exists to wait on, that absence is the defect: give the production
  code a signal.
- `client/e2e/README.md` is the on-ramp and holds the rest of the conventions.

## The dev seed

The dev build's M2 empty state carries *„Beispieldaten anlegen (Dev)"*, seeding the master partition
(`client/src/dev/sampleMaster.ts`) and then the sample trip (`sampleTrip.ts`). Standing rule (owner's): **new
master-data features extend that seed**. It is dev-only, writes through the orchestrator's own actions, and is **not
Demo Mode** (removed). The guard is `import.meta.env.DEV` **around the dynamic import**, never a `v-if` on the trigger
(that hides the button and ships the code); `scripts/dev-code-gate.mjs` fails the build if a dev module reaches
`dist`.

## The layers — where a new file goes

`domain → lib → auth → sync → local → edges → kernel → stores → app → composables → components → views`, each
importing only leftwards, with no exception (ADR-096; the table with each layer's role is `CODING_PRINCIPLES.md` §3).
`scripts/layer-gate.mjs` holds the order, refuses a file in no layer and the packages a layer avoids (`vue`, router,
pinia and Ionic in `lib/` and `sync/`, Ionic in `app/`). Decide by what the file imports:

- a rule with no I/O → `domain/`, into `domain/shared/` if a module reads it too (the calendar, a due day, a track) —
  that subtree reads only itself and the vocabulary (ADR-097); a pure helper that words or formats → `lib/` (no `vue`,
  Ionic or router there);
- a use case the orchestrator and the CLI share → `app/` (an action group in `app/actions/`, which the orchestrator
  hands out whole under a namespace named after the file — ADR-098);
- a contract between the kernel and a module, or the adapter that fills one → `kernel/` — its shape in `domain/shared/`
  when a module's rules read it (`dayPlanLine.ts` beside `kernel/dayPlanSources.ts`), only the `InjectionKey` here;
- anything reactive or an Ionic controller → `composables/`, into `composables/shared/` if a module mounts it;
- a rule handed a collaborator declares the port it consumes (`ImportMutations` in `domain/portableImport.ts`), its
  option shapes in `types/`, and the caller satisfies it structurally — never `ReturnType<typeof …>` from above;
- the frame's own parts (app bar, rail, tab bar, page head, banners, sync indicator) → `components/shell/`, which only
  `App.vue` and the shell itself import; shared UI a module may mount → `components/global/` (a subsystem in its own
  subfolder, like `track/`); a component that picks one value is a `…Picker`, one that picks a set a `…Chooser`.

## The kernel and its feature modules

**Kernel area or feature module?** A kernel area shares rows with packing — it writes or reads `trip_items`, renders
as M4's row or feeds M4's view model; a feature module owns tables only it writes and meets the kernel only through
contracts in `kernel/` and the rules in `domain/shared/` (ADR-097, after ADR-071). Tasks and excursions are kernel
areas; an excursion's parts live in `views/trips/excursion/` beside its pages, its rules in
`domain/excursion{Lines,Suitcase,Schedule}.ts`; a task's parts in `views/trips/tasks/` beside M25, its rules in
`domain/task*.ts` and `domain/tripTasks.ts`.

- `client/src/domain` — the pure client-side rules: quantities, template instantiation, dependencies, containers,
  analytics, review, clone, spreadsheet import, the portable format (`portable.ts`, `portableImport.ts`), members. No
  I/O, exhaustively unit-tested. This is where a Go `internal/domain` ended up, deliberately (invariant 4).
- `client/src/shopping` — the first **feature module** (FR-30.3, ADR-066): its own store, actions and M6, its e2e cases
  in `client/e2e/shopping/`. It and the packing code never import each other; they meet through kernel contracts
  (`kernel/shoppingSources.ts`, `sync/featureModule.ts`, `kernel/tripCards.ts`, `kernel/activityReaders.ts`,
  `kernel/dayPlanSources.ts`). `scripts/module-boundary-gate.mjs` holds both directions.
- `client/src/planner` — the second feature module (§3.29, ADR-078): ideas, votes, their discussion, pictures and GPX
  tracks and the day plan's entries in tables of its own, M28 and M29, its pure rules in `planner/domain/` (held by
  `domain-purity-gate.mjs` too), its e2e cases in `client/e2e/planner/`.
- `client/src/meals` — the third (§3.33, ADR-092): meals and their ingredients, M31 and the one meal sheet the shell
  mounts, its rules in `meals/domain/`. It reads the trip through `kernel/mealContext.ts` and reaches M6, M29, M27
  and M1 through `kernel/shoppingSources.ts`, `kernel/dayPlanSources.ts`, `kernel/excursionExtraLines.ts` and
  `kernel/tripCards.ts`.
- **A module's rows live in the module** — its entity types in `<m>/types.ts` (vocabulary, so its rules read them),
  its codecs and `RowSpec`s in `<m>/rows.ts`, handed to the kernel on its store's sinks (`specifiedSinks`). The
  kernel's `KERNEL_TABLE_SPECS` names none of a module's tables; `src/__tests__/moduleRows.spec.ts` holds every
  `TABLE.*` specified exactly once across both (ADR-066).
- **A module registers in one shape** — `<m>/index.ts` exports a `FeatureModule`: its `featureStore` and a
  `contribute(host)` naming its share of every kernel contract (`kernel/moduleContribution.ts`). `featureModules.ts`
  lists the modules; `App.vue` folds them with the kernel's own adapters (`kernel/kernelPorts.ts`) and names no module.
  A list every contributor adds to is read from the host lazily, never from another module (ADR-066).
- **A module's words live in the module** — `client/src/<m>/i18n/en.ts`/`de.ts`, read by `t()` through
  `i18n/index.ts`, so a copy change stays a module-only diff (ADR-079). A key only the module reads goes
  there; one the kernel reads too stays in `i18n/messages/`. The boundary gate holds it.
- **A module's e2e lives in the module** — its cases in `client/e2e/<m>/`, its helpers in `client/e2e/<m>/helpers/`
  (`planner/helpers/m28.ts`, `meals/helpers/m31.ts`), so a change to either stays a module-only diff (ADR-079). A spec
  elsewhere that imports them tags every case `@<m>`; the boundary gate holds it.

## Invariant 4 in full — generation runs client-side

Template instantiation, dependency resolution, quantity suggestions, analytics, review, cloning and import live in
`client/src/domain` because **Local Mode has no server** and must keep every one. **And there is only one of each**
(ADR-008 driver 2, ADR-025): the Go side no longer knows the portable format exists; `GET /me/export.json` and
`GET /trips/{id}/export.csv` stay because neither has a client twin. Anything outside the browser that needs these
rules runs *this* code (the FR-18.7 import command is a Node program over `domain/portableImport.ts`). **A rule must
never be reachable only through a Vue composable**, and **the arrow never turns round**: a `client/src/domain` module
imports `types/`, `api/` and its own siblings — an allowlist — and never Vue, `vue-router`, `pinia` or Ionic, type-only
imports included, without exception. `scripts/domain-purity-gate.mjs` holds the direction.
