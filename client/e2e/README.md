# E2E tests (Playwright)

Headless-browser tests driving the **built** client. This file is the on-ramp:
how to run one, what vocabulary to write it in, and the conventions that are
binding. Two neighbours:

- [`dev-docs/ui-test-spec/`](../../dev-docs/ui-test-spec/README.md) — what
  the suite is _supposed_ to cover, one file per screen, with the traceability matrix.
- [`dev-docs/e2e-ledger/`](../../dev-docs/e2e-ledger/README.md) — the ledger of what it
  **actually** covers (`status.md`), and what is owed. Its narratives are one file per
  month, each opening with an index; grep the index lines and open only what they name.

## Run it

Every command builds `client/dist` first, because the Playwright config's
`webServer` is `vite preview` and it serves that directory. All of them run
inside the pinned Playwright image (`scripts/e2e.sh`), which is what makes them
work on this NixOS host — see [Why a container](#why-a-container).

```bash
make e2e                                       # everything: chromium + webkit
make client-build && scripts/e2e.sh -g "E2E-M5-05"        # one case, by id
make client-build && scripts/e2e.sh packing-list.spec.ts  # one file
make client-build && scripts/e2e.sh --project=chromium    # one browser
make e2e-single                                # the Single-User project (§2.2)
make e2e-server                                # the multi-identity project (§2.3)
```

Anything after `scripts/e2e.sh` is passed straight to `playwright test`, so its
own flags work — `--repeat-each=8` to hunt a flake, `--workers=1` to read a
serial failure. The run is headless; what you read afterwards is the HTML
report in `client/playwright-report/` and the trace it keeps for every failure.

Reach for the **make targets** for the two backend-backed projects rather than
driving `scripts/e2e.sh` yourself: they also build `jitpackd-e2e` at the repo
root (CGO-free, so the container can run it off the mount) and set the
`E2E_BACKEND` / `E2E_SERVER` flags that put those projects into the config's
project list at all.

The container has a network namespace of its own: the preview server, the
backends and the browser all live in it, so two worktrees can run the suite at
once. Never give it `--network host` — Chromium would then see every interface
another container adds or drops on the host, and cancel the page's chunk
requests in flight with `net::ERR_NETWORK_CHANGED` (a blank start, or a lazy
route that never opens). `E2E_PORT` and its siblings remain for a run on the
host itself.

### The full suite runs on CI, not on the maintainer's machine

Owner, 2026-08-15. Chromium _and_ WebKit over the whole suite is several
minutes of full CPU on a machine somebody is also using, and CI runs it on
every push anyway, so a local run is duplicated work that only delays the
answer. Push, then read `gh pr checks <PR>`.

What stays local, because it is seconds and the feedback loop is the point:
rendering a handful of screenshots for the eyeball pass, and running the _one_
spec file while proving a new case red-then-green. **A timing measured here is
worth nothing without the load average** — a parallel session has been measured
turning a 100 s run into 370 s.

Note the `e2e` job is deliberately **not** a required check on `main` (see
CLAUDE.md), so read its result rather than assuming it gates the merge.

### Why a container

Playwright's downloaded browsers are generic-linux, dynamically-linked binaries
that NixOS can't launch (`stub-ld`); nixpkgs' `playwright-driver.browsers` does
not ship `chrome-headless-shell`, which is what Playwright actually launches, so
that route fails at browser launch on every test. CI (ubuntu-latest) is
unaffected — the container is also what keeps the WebKit system libraries out of
the runner, which was **1124 s of a 1776 s job** when they were installed per
run.

`scripts/e2e.sh` pins the image to the exact `@playwright/test` version in
`package-lock.json` and refuses to start on a mismatch, because the symptom
otherwise is "Executable doesn't exist". It passes `--user`/`HOME` so the run
leaves no root-owned `test-results/` behind, which `git worktree remove` would
refuse to clean up.

### Visual baselines are a different script

`make visual` / `make visual-update` go through `scripts/visual.sh`, which pins
the image **by digest** rather than by version (ADR-013): local and CI must
render in the same userland, which a tag cannot guarantee.

`--update-snapshots` rewrites only the baselines whose diff is over the
per-image tolerance — `maxDiffPixelRatio: 0.002` in `playwright.config.ts`, so
about 650 pixels of the 390×844 mobile shot — and says nothing about the rest. A
layout change that stays under it leaves `make visual` green _and_ reports
nothing to write, which has twice hidden a real defect; most recently three
segment labels truncated at 390 px. When you changed a layout and the baselines
do not move, force them and look at the picture:

```bash
scripts/visual.sh --update-snapshots=all -g "trips"    # the screens you touched
```

## The helpers — write your case in this vocabulary

`helpers/` is **the only place a shared step is written**. Write it there and
import it; `scripts/e2e-helpers-gate.mjs` (in `make ci` and the CI client job)
refuses the visible-page selector spelled out anywhere else, and refuses a
re-declaration of nine named helpers — **nine of the fifty below**, so
the gate is a floor and not a guarantee. Writing this catalogue found the gap
it leaves: `group-to-trip.spec.ts` carried its own `addToGroup`, identical to
the shared one minus the leading `writesLanded`, which is the settle-step drift
the gate's own docblock describes. The reason is not tidiness: before the gate the selector had
fifteen copies under three names, `fillIonic` seven and `createItem` four, and
the copies had already drifted in _which_ settle step they waited for. Two
copies of one navigation sequence are how the M9 unit lost a wait, and no e2e
job can see it — both copies run, both pass, until one of them stops.

| Module                     | Drives                         | Exports                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `helpers/page.ts`          | any screen                     | `visiblePage` (the one live `.ion-page`), `writesLanded` (the device has every write it made — the wait before any `page.goto` that follows one), `useReducedMotion`, `DESKTOP_BREAKPOINT`, `expectFiguresPaired` (two figures read as one: same ring, aligned side by side or stacked, no sentence cut short), `SUBPIXEL_NOISE_PX` (the slack for comparing two rendered lengths)                                                           |
| `helpers/ionic.ts`         | any form                       | `fillIonic`, `chooseInSelect`, `setDateField`, `setDateRange`                                                                                                                                                                                                                                                                                                                                                                                |
| `helpers/trips.ts`         | M2 list, M3 wizard, composer   | `createTripViaWizard`, `createTripFollowingGroup`, `openTripFromList`, `expectTripOpen`, `openQuickAdd`, `addInComposer` (any typed add in M4/M6/M8 — through the create sheet when the name is new, FR-24.11), `confirmCreateSheet`, `createItemSheet`, `exactSuggestion`, `tripAction`/`tripActions`/`TRIP_ACTION`, `expectTripActionOffered`/`…Absent`, `openTripRowMenu`, `chooseTripRowAction`, `tripRowMenuActions`, `TRIP_ROW_ACTION` |
| `helpers/m4.ts`            | M4 packing list                | `tripWithRows`, `startTrip`, `packRow`, `row`, `openRowMenu`, `chooseInRowMenu`, `assignTraveler`, `openForWhom`, `lightTraveler`, `setMemberInM5`, `openTripTasks`, `addOwnTask`, `scrollPackList` (a wheel over the list, which since FR-21.17's gesture rule is the only scroll the head answers), `packListOffset`                                                                                                                       |
| `helpers/templates.ts`     | M7 list, M8 editor, M10 editor | `createTemplate`, `addPosition`, `includeGroup`, `addToGroup`, `createMasterItem`, `backToTemplateList`                                                                                                                                                                                                                                                                                                                                      |
| `helpers/m9.ts`            | M9 inventory                   | `createItem`, `backToInventory`, `closeTagManager` (waits out the sheet's focus trap)                                                                                                                                                                                                                                                                                                                                                        |
| `helpers/containers.ts`    | M11 luggage                    | `openLuggage`, `createContainer`, `assignToContainer`, `closeContainerSheet`                                                                                                                                                                                                                                                                                                                                                                 |
| `helpers/create.ts`        | a screen's create control      | `createControl` (the ＋ FAB, or from 1200 px the head's button), `expectOneCreateControl`, `createsAtBothWidths`, `isWideFrame`, `WIDE_FRAME_MIN_WIDTH`                                                                                                                                                                                                                                                                                      |
| `helpers/cards.ts`         | M6, M25, M27's list            | `expectRowsInCards` (every row in a card on the 16 px gutter, nothing past the page's edge, at five widths), `unfoldsInPlace`                                                                                                                                                                                                                                                                                                                |
| `helpers/heldAnimation.ts` | any Ionic animation            | `holdAnimations`, `releaseAnimations`, `SLIDING` (a modal, an action sheet or a page held halfway)                                                                                                                                                                                                                                                                                                                                           |
| `helpers/whatsNew.ts`      | G-25, any release              | `serveRelease` (the version and text the page is served as), `newsSection`, `seedSeen`, `seenVersion`                                                                                                                                                                                                                                                                                                                                        |
| `serverMode.ts`            | the `server` project           | `bootPage`, `watchSubscribed` (the socket is subscribed, not merely open), `quickAddItem`, `packItem`, `uniq`                                                                                                                                                                                                                                                                                                                                |
| `server/fixtures.ts`       | the `server` project           | `loginAs`, `shareWith`, `ACCOUNT_NAMES` (six mock-IdP accounts)                                                                                                                                                                                                                                                                                                                                                                              |

`fixtures.ts` re-exports `page`, `ionic`, `templates`, `trips` and `containers`,
so those come from `'./fixtures'` along with `test`/`expect`. **`m4.ts` and
`m9.ts` are not re-exported** — import them by path, as every spec that uses
them does.

`fixtures.ts` itself owns the two things that are about the _run_ rather than
about a screen: `seedMode` (writes `jitpack_mode`, `jitpack_server_url`,
`jitpack_theme`, `jitpack_locale` before boot, the same keys the app writes) and
the automatic `oneLivePage` check (ADR-012: the outlet shows exactly one page
after every case).

`routes.ts` and `fabAnchors.ts` re-export `src/router/paths` and
`src/lib/fabAnchors` — use `PATH.trips` and `FAB_ANCHOR.m4` rather than
retyping a URL or an id, so a rename in the app breaks the suite at compile
time instead of at runtime.

## Conventions

Binding. This is their one home — the ledger links here rather than restating
them.

- **`data-testid` only.** Never text or CSS-class selectors. Adding the missing
  testids to a component is part of writing the case, and the attribute is the
  contract: renaming one is a breaking change to the suite.
- **Assert what is rendered, never only the URL.** Scope to `visiblePage(page)`.
  Four navigation defects were found by hand while both screen suites were
  green, every one of them keeping `expect(page).toHaveURL(...)` green — the
  address moved and the screen did not.
- **Cover the global patterns, not only your screen.** Reaching a screen,
  leaving it, and what the app bar shows afterwards live in `global-nav.spec.ts`.
- **No sleeps, ever.** `expect` retries on its own; assert the outcome, never
  wait a fixed time for it. If a case can only pass by waiting and hoping, the
  fault is in the production code — give it a deterministic seam. `writesLanded`
  exists because E2E-M4-32 needed to know when the data was actually on disk.
- **Never the real clock where it shows.** Whatever a case renders or decides
  from today — a day counter, _„in 28 days"_, which day the plan opens on —
  either counts from the browser's own day (`browserDay`) or sets it:
  `setClock(page, '2026-10-05T09:00:00+02:00')` before `page.goto` starts the
  browser's clock at that instant and lets it run, so the write path's timers
  still see time pass. The visual suite sets it for every baseline
  (`BASELINE_NOW`); a picture holding today's date is a picture that goes stale
  by itself. Unit specs inject the clock (`lib/clock.ts`, `orchestrator.now`/`today`),
  which every screen reads (`clockSeam.spec.ts`).
  Two rules read today without showing it, so a fixed date is green until the
  day it passes: an excursion whose last day is gone folds behind the past
  toggle (FR-31.10), and a trip whose end date is gone stops following its
  groups (`followsGroups` — no offer, no FR-27.4 consequence). A case on
  either path sets the clock; a shared fixture carries no date at all
  (`M4_TRIP`, `PER_PERSON_TRIP`). A date nothing compares with today — a
  label, an import's year — needs neither.
- **Navigation waits for the outbox, and you get that for free.** `page.goto`
  and `page.reload` are wrapped by the `page` fixture: they settle the device's
  writes before leaving the screen. A write is on the device once the outbox
  has it, and the reload that proves it persisted used to race that persist —
  green on an idle machine, red on a loaded shard, and red at the assertion
  rather than at the navigation. Two cases were repaired one at a time before
  the rule moved into the fixture. When a case's _subject_ is a reload landing
  mid-write, say so with `navigateWhileWriting(page, url)` from
  `helpers/navigation.ts`; nothing needs it today. `writesLanded` stays for the
  other job — waiting before an assertion that reads persisted state.
- **Geometry is read in one `evaluate`, never box by box.** Where two elements
  sit relative to each other is one question, and `boundingBox()` per element
  answers it at several moments: a page that is still settling hands back
  positions that never coexisted. `expectFiguresPaired` compared rings 1.7 px
  apart that way on one machine while CI agreed — a property of the two hosts,
  not of the layout. Take every rectangle in a single pass and compare the
  numbers afterwards.
- **Two rendered lengths are never compared bare.** On a page still sliding in,
  a box laid out at 34 px measures 33.99998 (E2E-M10-21, red on `main`): float
  rounding at a fractional offset, not a smaller box. Give `<=`, `>=` and
  equality of sizes or edges the slack of `SUBPIXEL_NOISE_PX`, which is below the
  smallest step a browser lays out in, so a real difference still fails.
- **"Stable" is not settled under a Vue `<Transition>`.** An entering element
  sits at its `-enter-from` state for a double animation frame before it moves,
  which Playwright's two-frame stability check reads as done; its hit check
  covers only the press's first event, so a click begun there comes up on
  whatever slid under it and is silently lost. Where a transition pushes a
  control a case then presses, the component says when it stands
  (`useTransitionSettled` in `composables/shared/transitionSettled.ts`, `data-settled`) and the
  case waits on that — `connectionTaken(sheet)` for the day entry's connection
  (E2E-M27-18 lost its save on a 3-frames-a-second WebKit runner).
- **A sheet takes no press before it has arrived, and you get that for free.**
  The same trap as above, for every Ionic modal and action sheet: visible from
  the first frame, at rest for a moment, then sliding under the pointer. The
  `context` fixture makes everything inside one unhittable from Ionic's
  `WillPresent` to its `DidPresent` (`sheetsArriveFirst` in `fixtures.ts`,
  held by `sheet-arrival.spec.ts`), so a `click()` waits by itself. It covers
  presses only: a case that types, sends a key or measures a box still waits
  for `data-presented`, and two boxes to be compared are read in one `evaluate`. `page.mouse` has no retry, so its press on an arriving
  sheet is simply lost: tap a point with `click({ position })`, and `hover()`
  the grip before a drag.
- **Seed through the app, not around it** (spec §2.4). `createTripViaWizard` and
  friends. A fast path that writes rows directly is allowed only for `server`
  preconditions that are not themselves under test.
- **Ionic inputs need `.locator('input')`.** `getByTestId('x')` resolves the
  `<ion-input>` host; the fillable element is the `<input>` inside it — or use
  `fillIonic`.
- **Never assert `toBeEnabled()` on an `ion-button`.** They are custom elements,
  not native controls, so Playwright reports them enabled even when they are
  visibly disabled: the assertion passes unconditionally and proves nothing.
  Assert `toHaveAttribute('aria-disabled', 'true')` for the blocked state, and
  prove the unblocked one by clicking and asserting what changed.
- **A `row-*` locator is always scoped.** `QuantityStepper` renders
  `row-check`/`row-minus`/`row-plus` for M4's rows, M5's packing block and M8
  alike — the ids name the _control_, which is right. While M5 is open the list
  behind it is still painted, so an unscoped `getByTestId('row-check')` is
  genuinely ambiguous. Scope to `m5-sheet` or `m4-row-<name>`, never to the page.
- **A uuid in a DOM `id` is not always a missing testid.** `ItemDetailSheet`'s
  note articles carry `id="comment-<uuid>"` because that is production's own
  scroll target for the G-4 `?comment=` deep link. The addressable handle sits
  beside it as `m5-note-<body>`.
- **An archived trip takes two clicks.** _Finish trip_ opens the closing pass;
  **`m4-pass-finish` is what archives** (FR-9.3). Since 2026-09-25 the trip's
  properties and lifecycle steps are M2's alone (`m2-menu-edit`, `m2-menu-start`,
  `m2-menu-archive`): `tripAction(page, 'start' | 'archive' | 'edit')` takes the
  case there from the open trip and back, so every case needing an archived trip
  still goes `tripAction('start')` → `tripAction('archive')` → `m4-pass-finish`.
  Skipping the pass without marking anything is a supported path.
- **A selection's bar is the app bar** (G-20): `mN-selbar`, `mN-select-count`,
  `mN-select-all` and `mN-select-exit` live outside the router outlet, so they
  are reached from `page`, never from `visiblePage(page)`.
- **A case id in a title is a coverage claim.** `scripts/case-id-gate.mjs`
  refuses a duplicate definition; when two collided, the loser is struck through
  in the ledger in place and says where its promise went, never renumbered.
  It also holds each live spec entry and each traceability id to a title id or a named carrier
  (spec file or carrying case); the known gaps sit in `scripts/case-id-gaps.json` and only shrink.
- **Tags:** `@smoke`, `@local`, `@single`, `@server`, `@webkit`, plus `@mNN` per
  screen. Run a slice with `scripts/e2e.sh --grep @local`.
- **`@webkit` marks a case whose subject is an engine difference** — one that
  has met WebKit behaving unlike Chromium in the app, not one that is merely
  slow there. A pull request runs WebKit on `@smoke|@webkit` alone and `main`
  runs everything in both engines (ADR-091), so when `main` goes red on a
  WebKit-only failure, the case that caught it earns the tag.
- **A feature module's cases carry its name as a tag** (`@shopping`, `@planner`):
  every case under `e2e/<module>/`, and every case elsewhere that opens the
  module's trip view, switcher entry or dashboard card. CI runs a pull request that
  stays inside one module as `--grep "@<module>|@smoke"` on one leg (ADR-079),
  so an untagged case would simply not run there; `module-boundary-gate.mjs`
  refuses one. `@smoke` is the packing floor that rides along — keep it small.
  Locally: `make e2e-module M=planner`.
- **One unit per PR.** Two PRs that each add cases collide on the same
  `data-testid` names and the same helpers, and git merges both cleanly while
  the suite breaks. After merging `main` into a long-lived branch, re-check that
  the testids and helper names you added are still unique.

### The trap that costs an hour: the behaviour projects run at desktop width

Below the wide frame's 1200 px (ADR-114), which has no app bar and no FAB on
M2 and M4: a case about the wide frame sets its own viewport
(`desktop-wide.spec.ts`, `WIDE_FRAME_MIN_WIDTH` in `helpers/trips.ts`).

`chromium` and `webkit` use the `Desktop Chrome`/`Desktop Safari` device
profiles at 1100×720 (`BEHAVIOUR_VIEWPORT`) — above the 900 px
`DESKTOP_BREAKPOINT`, where `TabBar` is `display: none` and `NavRail` takes
over. Both are always in the DOM, so a case that leaves a screen by clicking
`tab-items` does not fail fast: it times out after 60 s on an element that
_resolves_ and is never visible, in both browsers.

Leave the screen the way the app does at that width — a drill-down and back out
through the `header-back` chevron (ADR-011) — or click the rail's own
`rail-<anchor>`. A case that genuinely needs the bar calls `setViewportSize`
with a phone size first, as `global-nav.spec.ts` does. That size is a per-spec
constant today and the suite holds six different ones, some of them deliberate
(a _short_ viewport tests overflow, a 430 px one tests a large phone); read the
neighbouring cases before copying a number.

## Layout

- `fixtures.ts` — `test`/`expect`, `seedMode`, `oneLivePage`, and the re-exports
  above.
- `helpers/` — one module per seam; the table above is the catalogue.
- `planner/`, `meals/`, `shopping/` — a feature module's cases, and in `<module>/helpers/` the helpers only its
  surface needs (`planner/helpers/m28.ts`, `m29.ts`, `timetable.ts`; `meals/helpers/m31.ts`). A spec outside the
  module that imports one tags every case `@<module>` (`module-boundary-gate.mjs`), because CI runs a diff to those
  helpers on the module's leg alone (ADR-079).
- `serverMode.ts`, `server/` — the `server` project: a real `jitpackd` in OIDC
  mode against the mock IdP in `server/mockIdp.mjs`, two browser contexts logged
  in as two accounts. Its files land on two workers against one backend, so **an account a case changes is
  logged in by that file alone, and one whose notification it waits for by that case alone** (`mockIdp.mjs` names
  whose each one is): a notification is addressed to the account, the top of the screen shows one toast at a time
  (G-23), and a notice nobody dismissed is shown again on the next load — so a parallel file's notice, or an earlier
  case's, stands in front of the one waited for (E2E-M28-11, E2E-M6-37, E2E-G3-02). A waiting case also dismisses
  its notices (`dismissNotice`, `server/fixtures.ts`), so that a repeated run does not meet its own.
- `single/` — the `single` project: a real Single-User `jitpackd` behind the
  preview proxy, auth bypassed.
- `smoke.spec.ts` — the backend-free floor: M19 mode selection plus the Local
  Mode dashboard. Proves the harness works end to end.
- `trip-creation.spec.ts` — M3 in Local Mode, and the origin of
  `createTripViaWizard`: the seed helper every later unit uses to get a trip
  without injecting rows.

**The suite is type-checked** (`client/tsconfig.e2e.json`, referenced from
`tsconfig.json`, so `npm run build` covers it). Until 2026-09-03 it was in no
project at all, and a typo in a spec — a renamed helper, a dropped argument —
surfaced only when Playwright reached that line, in a container, minutes later.
Adding it found five undefined-index bugs and a helper that would have walked
the date picker towards `NaN`. `prettier` covers this directory for the same
reason.
