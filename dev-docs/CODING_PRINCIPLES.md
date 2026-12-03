# CODING_PRINCIPLES.md — „JIT-Pack"

**Status:** Binding for all code in this project.
**Precedence:** These principles > convenience. Deviations require a written note in the PR/commit.

---

## 1. Non-Negotiables (agreed baseline)

1. **Test-first:** Every behavior starts as a failing test that reads as its specification. Implementation follows until
   green, then refactor. No production code without a driving test.
2. **Readability over cleverness:** Code is written for the next reader. If a construct needs explanation, rewrite it
   before commenting it.
3. **English everywhere:** Identifiers, tests, commit messages, docs.
4. **Comments only when necessary:** A comment justifies *why*, never *what*. Godoc comments on exported symbols are the
   exception and are mandatory (Go convention). No commented-out code.
5. **Clear responsibilities:** Every package has one reason to exist and one reason to change. Dependencies point inward
   (see §3); no package reaches "sideways" into a sibling's internals.
6. **No magic strings or numbers.** A literal that is *compared against*, *switched on*, or repeated across files is
   named once as a constant and referenced everywhere after — in Go and in TypeScript alike. The full rule and what
   counts as an exception is §4a.

## 2. Tests

* **Naming as specification:** `TestMerge_PackedBeatsPackingNow_RegardlessOfHLC`,
  `TestPull_TombstonesIncludedUntilArchive`. A failing test name alone must tell you which rule broke (FR/NFR reference
  in the test body where applicable).
* **Table-driven tests** with named cases and `t.Run` subtests are the default for domain logic.
* **Test pyramid:**
  * *Unit* — merge algorithm, HLC, instantiation/dedup: pure functions, no I/O, exhaustive cases.
  * *Integration* — repositories and sync endpoints against a **real in-memory SQLite** (`:memory:`), never mocks of the
    database.
  * *End-to-end* — the walking-skeleton scenario: two simulated clients, concurrent offline edits, convergence per
    NFR-4.2a.
* **Coverage:** the thresholds are CLAUDE.md invariant 7 and live once, in `scripts/coverage-gate.sh`, shared by
  `make cover` and the CI `go` job. Coverage is a smoke detector, not a goal.
* **Always run with `-race`, and once without.** `make test` and `make ci` run both passes over `GO_PKGS` — never
  `go test ./...` (CLAUDE.md §Commands); the plain pass, with a per-package timeout, catches a hang that `-race`'s
  slower scheduling hides.
* **Standard library testing only** (`testing`, `httptest`); a tiny diff helper (`go-cmp`) is allowed. No mocking
  frameworks — use hand-written fakes behind small interfaces.
* Tests are deterministic: fake clock injected (`Clock` interface), seeded randomness, no sleeps — synchronization via
  channels.

## 3. Architecture & Package Layout

```
cmd/jitpackd/                main: wiring only (flags/env, DI, serve) — no logic
internal/sync/               HLC, merge algorithm, change-log semantics — zero I/O deps
internal/wiregen/            the wire contract turned into the client's TypeScript — zero I/O deps
internal/linkpreview/        what a web page says about itself (FR-29.16, FR-29.18) — imports nothing internal
internal/store/              SQLite repositories; the only package importing database/sql
internal/store/schema.sql    the whole schema, always current (//go:embed, ADR-067)
internal/notify/             who is notified of what (FR-6.2, FR-7.11), the rows, Web Push delivery (ADR-099)
internal/api/                HTTP handlers, WebSocket hub, auth middleware; wire*.go is the contract
internal/webui/              serves the built client beside the API on one origin (ADR-043) — stdlib only
```

The client's layers, each importing only from itself and those before it, with no exception (ADR-096;
`scripts/layer-gate.mjs`, which also refuses a file in no layer and a package its layer avoids, as the table below
says). A feature module (`shopping/`, `planner/`, `meals/`) sits beside `views/` and reaches the kernel's code through
`kernel/`, `composables/shared/` and `domain/shared/` alone. Its `i18n/` and `types.ts` are vocabulary, its `domain/`
rules, and its `rows.ts` declares its tables' codecs, which its store hands the kernel on its sinks (ADR-066). The
rule directories (`domain/`, a module's `domain/`) read only `types/`, `api/`, `domain/` and their module's
`types.ts` (`scripts/domain-purity-gate.mjs`); `domain/shared/`, the rules a module reads too, reads only itself and
the vocabulary (ADR-097). A port a module's rules read keeps its shape in `domain/shared/` and only its `InjectionKey`
in `kernel/`, and a port a rule is handed (`ImportMutations`) is declared by the rule, its option shapes in `types/`.
The composition root — `App.vue`, `featureModules.ts`, `main.ts`, `router/index.ts` and the dev seed in `dev/` — may
import every layer and is imported by none.

**The kernel carries at most three feature modules** — `shopping/`, `planner/` and `meals/` (owner, 2026-12-02). The
kernel still names them in its bridges (`kernel/mealContext.ts`, `kernel/ideaBridge.ts`, ADR-097), so a fourth would
touch every one of them: a new feature goes into the kernel or one of the three. Only when a fourth module is really
due are the bridges generalised into a registration contract, as part of that work and not in advance.

```
client/src/types, api, i18n, theme, assets, router/paths   the vocabulary: wire types, words, tokens, URLs
client/src/domain/           entities, state machine, generation/analytics — pure, no I/O
                             `shared/` holds what a module reads too: calendar, due day, track, port shapes
client/src/lib/              pure helpers above domain: wording, facts, formatting — no vue, router, pinia, Ionic or .vue
client/src/auth/             the OIDC tokens and their refresh — the wire's words and the clock only
client/src/sync/             the client's half of the wire: the HTTP client, HLC, the change builder, the write funnel,
                             row codecs, the durable outbox and the WebSocket — no vue, router, pinia or Ionic
client/src/local/            Local Mode's own storage: the row store, backup, export reminder
client/src/notifications, pwa, router, mode.ts, config.ts   the app's edges: Web Push, the service worker, the
                             navigation guards, the mode it runs in and the server it talks to
client/src/kernel/           the ports the kernel and a module meet through, and the adapters that fill them
client/src/stores/           pinia stores: the rows a device holds
client/src/app/              the use cases: action groups the orchestrator and the CLI share — no components, no Ionic
client/src/composables/      reactive glue: the orchestrator's Vue facade, Ionic controllers, screen-level state;
                             `shared/` holds what a module may mount
client/src/components/       components; `global/` holds what a module may mount (a subsystem in its
                             own subfolder, e.g. `track/`); `shell/` is the frame's own — only `App.vue`
                             and the shell import it
client/src/views/            screens
```

* **Dependency rule:** CLAUDE.md invariant 1. The leaves import nothing internal so the riskiest packages stay
  trivially unit-testable; `webui` takes the API prefixes as parameters rather than importing the handler. The portable
  format is the client's alone (ADR-025), so no Go leaf carries it. `cmd/jitpackd/dependencies_test.go` holds it on
  `go list -deps`, with the two rules of the layout above: `database/sql` only in `store`, the four leaves on the
  standard library alone. A new internal package needs a row there.
* `client/src/sync/` is **not** a pure leaf the way Go's `internal/sync` is — the name is shared, the rule is not. It
  holds what the client needs to speak the sync protocol: that includes an IndexedDB adapter for the outbox queue, the
  socket and the builder for the optimistic twin of a write — none of it reactive, which is why it lives here rather
  than under `composables/`, where nothing that declines Vue's reactivity belongs. It lives
  there rather than in `client/src/local/` because that directory means *Local Mode*, and the outbox exists only in the
  mode that has a server. `client/src/domain/` sits below it: a rule hands back domain values and `sync/` encodes
  them as columns (`trackSettingsColumns` beside `trackSettingsChanges`).
* The pure domain rules deliberately live in `client/src/domain/` rather than an `internal/domain/`: Local Mode runs
  with no backend, so generation, dependency resolution, analytics and review have to execute on the client to exist in
  that mode at all.
* **Accept interfaces, return structs.** Interfaces are declared where they are *consumed*, kept small (1–3 methods).
* **Testability is an architectural acceptance criterion, not a property tests add later.** Where a new behaviour lands
  is decided by where its driving test can live: decision logic goes into pure functions a table-driven unit test can
  state exhaustively; I/O stays at the edges (handlers and repositories thin, calling into the logic rather than
  containing it); every external effect enters through a small consumer-side interface with a hand-written fake behind
  it; time, randomness and completion are injected seams, never ambient. The test pyramid in §2 is the consequence: if a
  rule can only be asserted by standing up HTTP + database + goroutines, that is not a call for a bigger integration
  test — the cut is wrong, and the rule moves out until a unit test can reach it. (`internal/sync` and
  `internal/wiregen` are the proof: zero-dependency leaves precisely so their risk is trivially testable.)
* **No ordering races in production code.** A behaviour must not depend on which of two asynchronous
  things completes first — a response against a listener's registration, an event against its subscriber, a child's
  mount against its parent's. No test can pin that ordering, so the case reads as flaky and the defect is blamed on
  whatever changed last. The fix is a seam in the
  implementation, never a wait or a retry in the test: make the thing a **state** rather than a one-shot **event** — a
  latch, a settled flag, a replay on subscribe — so a consumer that arrives late still sees it, and write the unit case
  *"a subscriber attached after the fact is still reached"*. In Vue specifically, children's `onMounted` run before the
  parent's, so anything a child can trigger is wired in the parent's *setup*, never after an `await` in its `onMounted`
  (`onSessionEnded` in `client/src/auth/refresh.ts` is the shape). This is the production-side twin of §2's ban on
  timing-dependent tests.
* **A source file stays within 800 lines** — Go, and `.ts`/`.vue` under `client/src`; specs and generated files
  aside. Past that it holds several decisions, and every change reads all of them. `scripts/file-size-gate.mjs` is a
  ratchet: the files over the limit are named in `scripts/file-size-budget.txt` at their length, may only shrink (the
  budget is lowered with them), and the list takes no new entries — growth goes into a new file.
  **A feature that touches a file over 1000 lines takes one part out of it in the same PR** — a composable or a child
  component — so the long files shrink as they are worked on, never in a clean-up campaign of their own.
* **No global state.** Everything enters through constructors (`New…`); `main` is the only place that wires.
* Config exclusively via environment variables (PRD Section 2, declarative), parsed once at startup into a typed
  `Config` struct with validation.

## 4. Go Conventions (standard, enforced by tooling)

* `gofmt`/`goimports` mandatory; CI fails on diff.
* `golangci-lint` with: `govet`, `errcheck`, `staticcheck`, `ineffassign`, `unused`, and `goconst` (§4a).
* Naming: MixedCaps, no underscores; no stuttering (`sync.Merge`, not `sync.SyncMerge`); short receiver names; package
  names short, lowercase, singular, never `util`/`common`/`helpers`.
* `context.Context` is the first parameter of anything that does I/O or can block; contexts are never stored in structs.
* Errors: wrap with `fmt.Errorf("…: %w", err)`; sentinel errors as `var ErrTripNotFound = errors.New(…)` in the owning
  package; check with `errors.Is/As`. **No panics** outside `main` startup; no `_ =` swallowing except where the
  linter-annotated reason is stated.
* Zero values useful where cheap; constructors where invariants exist.
* `defer` for all cleanup, immediately after acquisition.
* Concurrency: share memory by communicating; every goroutine has a defined owner and shutdown path (context
  cancellation); no naked `go func()` in handlers.
* Logging: `log/slog`, structured key-value, levels `debug/info/warn/error`; never log secrets, JWTs, tokens or row
  contents. `internal/api`'s `withLogging` middleware carries method, route and a generated `request_id` on every
  request's context; `authed` adds `caller` once it knows who is asking. `logger(ctx)` reads it back, falling back
  to `slog.Default()` outside a request (ARCH-08b).

## 4a. Named Constants — no magic strings or numbers

The point is not tidiness. A literal that several places must agree on is a
contract with no compiler behind it: mistype `"trip_intems"` in one of five
switches and nothing fails to build — the case is simply never taken, and the
symptom surfaces far away as a row that quietly never syncs.

**A literal must be named when it is:**

* **compared against or switched on** — table names, statuses, modes, kinds,
  event types, storage keys, route names, CSS class names read back in a test;
* **repeated across files**, even twice;
* **a threshold or limit with a reason** — `150 * 1024` is a magic number,
  `MaxItemImageBytes` carries the reason (FR-22, invariant 6) and the ADR
  pointer with it;
* **an index or offset with meaning** — `position == 0` is the *primary* tag
  (FR-24.2), so it is `PrimaryTagPosition`.

**A literal may stay a literal when it is:**

* used exactly once, at the only place that can care — a struct-tag name, a
  SQL fragment inside the one query that owns it;
* self-evident arithmetic identity (`0`, `1`, `-1` as counters or steps),
  where naming it would say less than the expression already does;
* a test's expected value: a test states its expectation *literally* on
  purpose, so that a wrong constant in production code is visible as a
  mismatch rather than hidden behind the same symbol on both sides;
* a **serialization key** — a JSON or YAML field name in a payload literal, a
  struct tag, or a claim lookup. It *is* the wire contract rather than a
  comparison against one: it is fixed by `Sync_API_Spec_v1.3.md` (or by the
  OIDC spec) and verified against that document, and a Go constant sitting
  between the code and the shape it implements hides the very thing a reader
  came to check. A key that is *read back out* of a decoded map to branch on
  is a comparison again, and is named.

**Where the constant lives:** with the concept it names, in the package that
owns it, exported only if another package legitimately compares against it —
`store.TableTripItems` is exported because `internal/api` switches on the same
names. Never a `constants.go` grab-bag: that is a package with no reason to
exist (§1.5).

**Enforcement:** `goconst` in `golangci-lint` fails a Go string literal
repeated three times or more, with the serialization-key carve-out configured
explicitly in `.golangci.yml`. That is a floor, not the rule — it counts
repetitions and cannot see the single-occurrence `switch` the rule above
still names. On the client there is no equivalent worth enabling
(`no-magic-numbers` fires on one-off view geometry far more often than on a
threshold that carries a reason), so TypeScript is held to §4a by review —
except for the one class that *is* gated: colours, type and shape, which
`scripts/design-tokens-gate.mjs` rejects as raw values (invariant 9/9b) — in
every notation, because a rule that knows only the spellings that were in use
when it was written is a rule about spelling rather than about colour.

*Why (FR-27.4):* a switch on bare table names, spread over five places in two
packages, means adding a table by finding all five by grep — and a sixth place
that should have had a case is invisible. Named, "did I catch every switch?" is
a compile-time question.

## 5. Dependencies (footprint-guarded)

* **Standard library first.** Every new module requires a one-line justification in `go.mod` comment form.
* The direct dependencies, as `go.mod` has them: `modernc.org/sqlite` (pure Go, keeps the static binary CGO-free),
  `github.com/golang-jwt/jwt/v5`, `github.com/coder/websocket`, `github.com/SherClockHolmes/webpush-go` (VAPID signing
  for FR-6.2). Tests use the standard library alone — `go-cmp` is *permitted* by the rule above and has not been needed.
  Router: `net/http` `ServeMux` (Go ≥ 1.22 patterns suffice).
* No ORM. SQL lives as named constants next to the repository that uses it.
* **Everything resolves to an exact version verified by hash** (CLAUDE.md invariant 8): npm via `package-lock.json`,
  Go via `go.sum`, Docker base images by `@sha256:` digest, GitHub Actions by full commit SHA with the tag as a comment.
  Never a bare tag. Dependabot updates the digests, **except where a version is also a toolchain decision — then it is
  made by hand**, because CI compiles through `setup-node`/`setup-go`, not the build image. A **node** major is named in
  the root `Dockerfile`, `mise.toml` and every `node-version:` in `ci.yml`; a **Go** major in the `Dockerfile`,
  `mise.toml`, `go.mod` and the `golangci-lint` pins in `mise.toml` and `ci.yml`. `scripts/toolchain-pins-gate.sh`
  compares them (Dependabot's majors arrive red on purpose); whether a linter is new enough for the go directive is
  judged by `make ci` running it. **The Playwright image** in `scripts/playwright-image.sh` is bumped by hand
  (Dependabot cannot see shell scripts, and a bump rewrites every visual baseline — ADR-013); both scripts check it
  against `@playwright/test` in the lockfile.

## 6. Workflow

* **Cycle:** red (test as spec) → green (simplest passing code) → refactor (with tests green). Commits may follow this
  rhythm; each commit compiles and passes tests.
* Commit messages: imperative mood, ≤ 72-char subject, body explains *why*; reference spec IDs (`FR-5.4`, `NFR-4.2a`)
  when implementing them.
* Spec traceability: domain rules carry their FR/NFR ID in the godoc of the implementing function and in the test name —
  greppable in both directions.
* **Output hygiene** — what a session writes is generated once and re-read on every later turn: change an existing
  file with a targeted edit, never by rewriting it whole; an analysis run more than once (a transcript tally, a ledger
  count) is a script under `scripts/` called by name, not a heredoc retyped each session; a mechanical session (a
  rename sweep, a merge and clean-up, a ledger update) runs at a lower reasoning effort.
* **The process is frozen at its current weight** (owner, 2026-12-02). A new gate — a script under `scripts/`, a CI
  job, a `make ci` target — comes only in exchange for retiring an old one, named in the same PR. An ADR is written only
  for a real trade-off: options weighed, one chosen at a cost; a feature's description belongs in its spec. Dependency
  updates arrive once a week, one grouped Dependabot PR per ecosystem (`.github/dependabot.yml`).
* Definition of Done per feature: tests green with `-race`, lint clean, coverage thresholds met, godoc on exported
  symbols, no TODO without an issue reference.

---

*Amendments to this document are themselves test-first: propose, discuss, commit.*
