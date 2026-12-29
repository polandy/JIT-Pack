# Local mirror of the CI pipeline (.github/workflows/ci.yml).
# Each target maps 1:1 to a CI job or step, so a green `make ci` predicts a
# green pipeline. When you change a job in ci.yml, change its target here.
# Two divergences: the `test` target says why it differs, and `client-cli` has no
# CI step at all (stricter here than there — it guards ADR-025).
.PHONY: ci ci-remote pins log-index whatsnew file-size case-ids e2e-helpers testids wire wire-check proxy-host build vet fmt fmt-check test cover tidy-check go-lint \
        client client-deps client-lint client-tokens client-marks client-purity client-layers client-modules client-build client-bundle-size client-test client-fmt \
        e2e e2e-module e2e-single e2e-server visual visual-update docker-build all

## --- toolchain -------------------------------------------------------------
# `mise.toml` is the one place the toolchain is pinned. But CLAUDE.md points
# people at `make ci` as the check to trust before finishing a change, and that
# promise has to hold from a plain shell in a fresh clone — not only inside a
# shell where `mise activate` has already run. So: use the tools directly when
# they are on PATH, otherwise route each recipe through `mise exec`, and fail
# with an instruction rather than a bare `go: No such file or directory`.
#
# The failure is deliberately at parse time, which costs `make docker-build` its
# former independence from the Go toolchain. Deferring it into the recipes would
# be worse: `fmt-check` reads its assertion out of a command substitution, so a
# tool that fails inside `$(...)` yields empty output and the target would pass
# while checking nothing.
TOOLS := go gofmt golangci-lint node npm
MISSING := $(strip $(foreach t,$(TOOLS),$(if $(shell command -v $(t) 2>/dev/null),,$(t))))

ifeq ($(MISSING),)
  RUN :=
else ifneq ($(shell command -v mise 2>/dev/null),)
  RUN := mise exec --
else
  $(error toolchain not found ($(MISSING)) and mise is not installed. \
Install mise from https://mise.jdx.dev, then run `mise install` in this \
directory — mise.toml pins the versions CI uses)
endif

# Everything CI checks that runs fast and needs no browser or docker daemon.
# `e2e` (Playwright browsers) and `docker-build` (needs dockerd) are separate
# on purpose — run them explicitly when you touch the client UI or the image.
CI_TARGETS := pins log-index whatsnew file-size case-ids e2e-helpers testids no-sleep wire-check proxy-host fmt-check test tidy-check go-lint client

# One line per target, and a failing target's output in full (see the
# script's header for why). `make ci V=1` streams everything instead.
ifeq ($(V),1)
ci: $(CI_TARGETS)
else
ci:
	@MAKE="$(MAKE)" ./scripts/ci-quiet.sh $(CI_TARGETS)
endif

# Cheap and first: the toolchain majors are named in three files each, and a
# disagreement is invisible to every other check (see the script's header).
pins:
	@./scripts/toolchain-pins-gate.sh

# Beside it for the same reason: the implementation log's index is read
# instead of the log, so a section missing from it is unreachable — and
# nothing else can see that. The same gate holds the ADRs' status
# vocabulary and refuses a pointer to a folded ADR amendment; those rules
# have a test of their own.
log-index:
	@$(RUN) node --test scripts/log-index-gate.test.mjs
	@$(RUN) node scripts/log-index-gate.mjs

# And beside that: the release text people see after an update
# (dev-docs/whatsnew.md). CI runs both from the client's unit suite, without the
# base comparison: its checkout holds no base commit.
whatsnew:
	@$(RUN) node --test scripts/whatsnew-gate.test.mjs
	@$(RUN) node scripts/whatsnew-gate.mjs --base origin/main

# And beside that: a source file grows forty well-placed lines at a time and is
# only ever too long in hindsight. The files already over the limit are held to
# their length in scripts/file-size-budget.txt, which only ever shrinks.
file-size:
	@$(RUN) node scripts/file-size-gate.mjs

# And beside that: a case id that means two things turns a green test into
# coverage of a promise nothing asserts, and every automatic signal moves the
# reassuring way while it happens.
case-ids:
	@$(RUN) node --test scripts/case-id-gate.test.mjs
	@$(RUN) node scripts/case-id-gate.mjs

# And beside that again: a spec that re-declares a shared e2e helper gets a
# copy that drifts in its waits, and a drifted wait fails as a flake naming
# no cause (fifteen copies of one selector, seven of `fillIonic`).
e2e-helpers:
	@$(RUN) node scripts/e2e-helpers-gate.mjs

# And once more: a locator that finds nothing usually fails loudly, but an
# *absence* asserted against an id the app never declared is green forever.
testids:
	@$(RUN) node scripts/testid-gate.mjs

# And last of that family: a test that waits on the wall clock passes for a
# reason nothing states, and goes on passing after the behaviour under it is
# gone. Every other check here is watching that test pass (see the script for
# the two spellings it reads, and the ones it cannot).
no-sleep:
	@$(RUN) node scripts/no-sleep-gate.mjs

# The client's wire types are generated, so a Go-side change that the client
# has not followed is a red build rather than a hand-test later (ADR-026).
wire-check:
	@$(RUN) ./scripts/wire-contract-gate.sh

# Regenerate them after changing internal/api/wire*.go.
wire:
	@$(RUN) go run ./cmd/wiregen

# And beside those: the browser's Host header must reach the backend
# with its port, or the WebSocket handshake is refused while every REST
# call stays green — a failure no other check can see (see the script).
proxy-host:
	@$(RUN) node scripts/proxy-host-gate.mjs

# The full set, including the two slow jobs.
all: ci e2e docker-build

# The same full set, but on GitHub's machines rather than this one. Pushes the
# current branch, dispatches the CI workflow against it and waits for the
# verdict -- no pull request needed. Prefer this over `make all` for the jobs
# that want docker and a browser; see the script's header.
ci-remote:
	@./scripts/ci-remote.sh

## --- go job ---------------------------------------------------------------
# NOT `./...`: client/node_modules ships Go source (the npm package `flatted`
# vendors a Go implementation), and `go test ./...` picks it up as soon as the
# client dependencies are installed — dragging overall coverage below the gate.
# CI never sees it because its go job runs on a fresh checkout, which is
# exactly the local/CI divergence this Makefile exists to prevent.
GO_PKGS := ./cmd/... ./internal/...

# `make test` runs the suite twice: under the race detector, then plain. A
# timing-sensitive case can keep up under `-race`'s slower scheduling and hang
# without it, so the plain pass is what catches a hang; the per-package limit
# makes it fail by name, not at the job's. The whole plain pass takes seconds.
GO_PLAIN_TIMEOUT := 60s

build:
	$(RUN) go build $(GO_PKGS)

vet:
	$(RUN) go vet $(GO_PKGS)

# `gofmt -l` exits 0 even when files need formatting, so the emptiness of its
# output is the actual assertion. Since ADR-040 the CI `format` job asserts the
# same thing rather than fixing it, so this is the check that keeps that job
# from being the first place anyone hears about it. `make fmt` is the fix.
fmt-check:
	@test -z "$$($(RUN) gofmt -l cmd internal)" || \
		{ echo "gofmt needed:"; $(RUN) gofmt -l cmd internal; exit 1; }

fmt: $(CLIENT_DEPS)
	$(RUN) gofmt -w cmd internal
	cd client && $(RUN) npm run format

# The one place this file deliberately does *not* mirror its CI job: CI passes
# `-count=1` to the race pass, this does not, so Go's test cache answers for a
# package whose inputs have not moved. That is sound rather than a shortcut —
# the cache key is the package's own content plus its dependencies, flags and
# the files and env the test read, so a hit means this exact run already happened; the tests
# here are hermetic (in-memory SQLite, no network, no wall clock), which is the
# condition under which that guarantee holds. A cached run still writes a
# byte-identical coverage profile, so `cover` below is checking real numbers
# and not a stale file.
#
# It matters because `make ci` is run repeatedly while iterating, and without
# the cache a session working on the client re-runs the whole race suite each
# time to be told nothing. CI keeps `-count=1`: a fresh runner has a cold
# cache anyway, so it costs nothing there and keeps the pipeline's verdict
# independent of any cache. The plain pass keeps `-count=1` here as well: it
# hunts timing-sensitive hangs, which a cache hit would hide, and takes seconds.
test: build vet
	$(RUN) go test $(GO_PKGS) -race -coverprofile=coverage.txt
	$(RUN) go test $(GO_PKGS) -count=1 -timeout=$(GO_PLAIN_TIMEOUT)
	@$(MAKE) --no-print-directory cover

# Thresholds live in the script, shared with the ci.yml `go` job. It shells out
# to `go tool cover`, so it needs the toolchain on PATH like any other target.
cover:
	@$(RUN) ./scripts/coverage-gate.sh coverage.txt

# The version is pinned in mise.toml and must match the golangci-lint-action
# `version:` in .github/workflows/ci.yml — a local lint running a different
# major version is worse than no local lint.
# `config verify` first, because the action runs it and `run` does not: an
# option of the wrong *shape* (a string where the schema wants a list) is
# tolerated by `run` and fails the CI job — which is exactly the kind of
# drift this target exists to catch before the push.
go-lint:
	$(RUN) golangci-lint config verify
	$(RUN) golangci-lint run $(GO_PKGS)

# Unlike the targets above, `go mod tidy` takes no package list, so it also
# scans client/node_modules. Today the Go source in there imports only the
# standard library and nothing leaks into go.mod; if that ever changes, this
# target is where it will show up.
tidy-check:
	$(RUN) go mod tidy
	git diff --exit-code go.mod go.sum

## --- client job -----------------------------------------------------------
# CI lints without --fix; the package scripts fix in place. Check, don't fix,
# so the local run fails on the same things CI does.
client: client-lint client-fmt client-tokens client-marks client-purity client-layers client-modules client-refresh client-build client-cli client-devcode client-bundle-size client-test

# `npm ci` is CI's first client step. Locally it only needs to rerun when the
# lockfile moved, so hang it off the stamp npm itself writes — otherwise every
# target pays a full reinstall. Without this the npx calls below silently fetch
# a *different* tool version from the registry and lint something else than CI.
CLIENT_DEPS := client/node_modules/.package-lock.json

$(CLIENT_DEPS): client/package-lock.json
	cd client && $(RUN) npm ci
	@touch $@

client-deps: $(CLIENT_DEPS)

client-lint: $(CLIENT_DEPS)
	cd client && $(RUN) npx oxlint .
	cd client && $(RUN) npx eslint .

# Invariant 9b: the three token tables own colour, type and shape; a view
# that decides one for itself is an error. Node built-ins only, so unlike
# every other client target it needs no install.
client-tokens:
	$(RUN) node scripts/design-tokens-gate.mjs

# FR-28.6: the curated mark index, the font subset and the CSS unicode-range
# are one decision expressed in three files. Node built-ins only, like the
# gate above.
client-marks:
	$(RUN) node scripts/mark-font-gate.mjs

# Invariant 4: the pure rules in client/src/domain never import the layers that
# call them, type-only imports included. Node built-ins only, like the two gates
# above.
client-purity:
	$(RUN) node scripts/domain-purity-gate.mjs

# ADR-096: every file under client/src sits in a layer named by its path and
# imports only from its own layer or the ones before it. Node built-ins only.
client-layers:
	$(RUN) node scripts/layer-gate.mjs

# FR-30.3 / ADR-066: a feature module (client/src/shopping/) and the packing
# code never import each other; only the composition root reaches into a
# module, and its e2e cases carry its tag. Beside it, the test of the CI
# `changes` job's diff classification (ADR-079) and its e2e legs (ADR-091).
# Node built-ins only.
client-modules:
	$(RUN) node scripts/module-boundary-gate.mjs
	$(RUN) node --test scripts/diff-scope.test.mjs scripts/e2e-matrix.test.mjs scripts/ci-failures.test.mjs scripts/release-gate.test.mjs scripts/ci-tree-reuse.test.mjs

# A pull-to-refresh that reports success without fetching is worse than an
# absent one. Node built-ins only, like the three gates above.
client-refresh:
	$(RUN) node scripts/refresher-gate.mjs

client-build: $(CLIENT_DEPS)
	cd client && $(RUN) npm run build

# The FR-18.7 import command is built from the same sources as the app and is
# the only consumer of `client/src/domain/portableImport.ts` outside it — if it
# stops building, the one-implementation rule (ADR-025) has quietly broken.
client-cli: $(CLIENT_DEPS)
	cd client && $(RUN) npm run build:cli

# After client-build: it reads what the build actually emitted. The
# prerequisite is what makes that true — `make -j` guarantees nothing about
# ordering, and a standalone `make client-devcode` would otherwise read
# whatever stale (or missing) dist/ happened to be lying around.
client-devcode: client-build
	$(RUN) node scripts/dev-code-gate.mjs

# After client-build for the same reason: it measures the start-up chunks the build emitted (A5).
client-bundle-size: client-build
	$(RUN) node --test scripts/bundle-size-gate.test.mjs
	$(RUN) node scripts/bundle-size-gate.mjs

client-test: $(CLIENT_DEPS)
	cd client && $(RUN) npx vitest run

client-fmt: $(CLIENT_DEPS)
	cd client && $(RUN) npx prettier --check --experimental-cli src/ e2e/

## --- visual baselines (ADR-013) -------------------------------------------
# The invocation lives in scripts/visual.sh, which CI calls directly: a
# GitHub runner has no golangci-lint and no mise, so `make` there fails on
# the parse-time toolchain guard above before any recipe runs — on a tool
# the baselines do not use. Same two-callers reasoning as
# scripts/coverage-gate.sh.
#
# Excluded from `make ci` and from `npm run test:e2e`: a baseline check
# belongs to the review loop, not to every test run.
visual: client-build
	scripts/visual.sh

# Rewrites every baseline. The resulting image diff is the review — an
# intended visual change should be visible in the PR that causes it.
visual-update: client-build
	scripts/visual.sh --update-snapshots

## --- e2e job --------------------------------------------------------------
# Needs docker and a built bundle: scripts/e2e.sh runs the suite inside the
# pinned Playwright image, so the browsers and their system libraries come
# with the image rather than being installed. Vite preview serves client/dist
# from inside the container, in the container's own network namespace.
#
# That also makes this target usable on a NixOS host, where a downloaded
# Chromium does not run at all.
e2e: client-build
	scripts/e2e.sh --project=chromium --project=webkit

# The selection CI runs for a diff that stays inside one feature module
# (ADR-079): the module's tagged cases and the `@smoke` set. `M` names the
# module (scripts/modules.mjs), e.g. `make e2e-module M=planner`.
e2e-module: client-build
	@test -n "$(M)" || { echo "usage: make e2e-module M=<module>" >&2; exit 2; }
	scripts/e2e.sh --grep "@$(M)|@smoke"

# The backend-backed cases (UI-Test-Spec §2.2, mode `single`): a real
# Single-User jitpackd behind the preview proxy. The binary is built here on
# the host — CGO-free, so the container runs it off the repo mount.
# CGO_ENABLED=0 is load-bearing, not habit: a host-toolchain cgo build links
# the host's dynamic loader path, which does not exist inside the container —
# the failure is a misleading "../jitpackd-e2e: not found" (exit 127) from
# the shell, on a file that is plainly there.
e2e-single: client-build
	CGO_ENABLED=0 $(RUN) go build -o jitpackd-e2e ./cmd/jitpackd
	E2E_BACKEND=1 scripts/e2e.sh --project=single

# The multi-identity cases (UI-Test-Spec §2.3, mode `server`): the same
# binary, this time in OIDC mode against the mock IdP in client/e2e/server/,
# with two browser contexts logged in as two different accounts. Separate
# from `e2e-single` because the two backends are separate processes with
# mutually exclusive configurations — Single-User bypasses auth entirely.
e2e-server: client-build
	CGO_ENABLED=0 $(RUN) go build -o jitpackd-e2e ./cmd/jitpackd
	E2E_SERVER=1 scripts/e2e.sh --project=server

## --- docker-build job -----------------------------------------------------
# Left out of `ci` because it needs a running docker daemon.
docker-build:
	docker build -t jitpack-ci .
	./scripts/docker-smoke.sh jitpack-ci
