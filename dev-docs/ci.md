# CI — what runs where, and how to read it

The detail behind `CLAUDE.md`'s commands. `make ci` locally, the slow jobs on GitHub (owner's rule).

## Local: `make ci`

`make ci` mirrors the CI jobs 1:1 — gofmt, build, vet, race tests, coverage gates, golangci-lint, client
lint/build/vitest, plus the `client-cli` build, which only runs here. It prints one line per target and a failing
target's output in full; `make ci V=1` streams everything. Budget ~80 s cold and ~30 s warm on an idle 16-core machine;
**read the load average before trusting a timing** — a parallel session has turned a 100 s vitest run into 370 s.

**The start-up bundle has a budget**: `scripts/bundle-size-gate.mjs` sums the gzip size of the entry chunk and every
chunk it imports statically — what a cold start downloads — against `BUDGET_GZIP_KB` (A5). Code first needed later
goes behind `import()` (the German catalogue, leaflet); the budget is raised only by hand, in review. It took the slot
of the former line-width gate for `dev-docs/` (E8: a new gate only in exchange for one that held a convention), so the
120-character wrap is now a convention held by review.

`e2e`, `visual`, `docker-build` and the coverage profile are excluded from `make ci` on purpose: `make e2e`/`visual`
need docker and a built bundle (ADR-013), and `visual-update` rewrites baselines. `make all` runs everything.

## Remote: `make ci-remote`

Pushes the branch, dispatches `ci.yml`, waits quietly and prints the job verdicts — and, when red, only what failed.
**The e2e jobs skip `workflow_dispatch`**: they are a pull-request and push-to-main signal, not a per-`ci-remote` one;
`visual` and `docker-build` still run there.

**`e2e` and `visual` skip a diff that touches no app input** (`scripts/diff-scope.mjs` — a path its list does not name
runs them, so a new source location costs a run, never a missed regression), and **a pull request inside one feature
module runs e2e on one leg** (ADR-079; `--grep "@<module>|@smoke"`, locally `make e2e-module M=planner`).
`whatsnew.md` is built into the app (G-25) but counts as Markdown there, so a change to it alone skips both. No case
reads its text (each serves its own release), and `docker-build` still builds it in.

## Reading a red run

`node scripts/ci-failures.mjs [<run-id> | --pr <n>]` — the failing assertions and their source lines, without the image
pulls and attachment banners around them. `gh run view --log-failed` only when that is not enough.

**A red e2e leg is the diff until proved otherwise.** A rerun without a diagnosis pays for the run twice and teaches
nothing; fix a real flake at its cause (a missing signal in the production code), never with a wait.

## The e2e legs

The leg counts are a measurement, not a constant — `scripts/e2e-matrix.mjs` (ADR-091: each browser sharded on its own
axis; a pull request runs WebKit on `@smoke|@webkit` only, `main` both engines in full — or WebKit alone on a reused
push, see "Workflows and branch protection"). A growing suite makes them
stale silently, so when e2e feels slow read the per-leg times of a recent run first. **A single run cannot resolve a
leg-count change**: the runners' variance is the size of every effect worth chasing (log: 'Three CI levers, two
measured worse than nothing and one disproved').

## Workflows and branch protection

`.github/`: `ci.yml` (changes, go, go-lint, client-build, client-test ×2, client, format, visual, e2e ×N, e2e-single,
e2e-server, docker-build, release-gate, dependabot-merge), `docker.yml` (image to ghcr.io on `v*` tags, ADR-043),
`release.yml`
(release-please, authenticated with a GitHub App token from the secrets `RELEASE_APP_ID` and `RELEASE_APP_PRIVATE_KEY`
so its PR and tag trigger CI and `docker.yml`; no `GITHUB_TOKEN` fallback). A `concurrency` group supersedes a
superseded **pull-request** run; a push to main is never cancelled.

**A push to main may reuse its pull request's run** (`scripts/ci-tree-reuse.mjs`, decided by the `changes` job). It
then runs `changes`, `go` (refreshes the Go cache pull requests read, and is one real check on every main commit),
`docker-build` (only a push writes the layer cache) and the six WebKit legs (a pull request runs a subset of WebKit);
`go-lint`, `format`, `client-build`, `client-test`, `client`, `visual`, `e2e-single`, `e2e-server` and the Chromium
legs are skipped. The conditions, all of them: the commit is the merge of exactly one pull request into main; its git
tree is the tree of that pull request's head; that head contains the commit's parent; and the newest `pull_request` run
of `ci.yml` on the head is green, with no job skipped except `release-gate` and `dependabot-merge`, and ran the whole
pull-request matrix (so never after a module-only pull request or one that touched no app input). Anything else,
including an API error or a `gh` call over 30 seconds, is a full run.

`release-gate` runs on the release pull request alone and is red while main has no green full run
(`scripts/release-gate.mjs`): from main's current tip it walks back over at most 20 commits, passes on the first whose
push run is green and executed the e2e legs, and refuses if it first meets a commit whose run is red, unfinished or
missing. A reused run may pass it: it is green only if every WebKit leg passed on main, and it exists only if every
other suite passed on the identical tree, which together is every case of a full run.
**The verdict is a snapshot**, since nothing re-runs the job when main moves: **re-run it right before merging
the release PR.** The two refusals without a verdict differ:

- `CI run not finished`: release-please updates its PR while main's run for the new commit is still going. Re-run the
  job once that run has finished.
- `no CI run on main`: a Dependabot merge starts no push run, so waiting does not help. Merge a change that gets a full
  run; the newer green run then settles the walk before it reaches that commit.

It is not a required check.
Every job carries a `timeout-minutes` of about two to three times its slowest recent run, so a hung step fails in
minutes instead of holding a runner for six hours; re-measure (`gh api …/runs/<id>/jobs`) before raising one.
`docker-build` reads its layers from the Actions cache (`type=gha`, scope `docker-build`), so the dependency layers are
rebuilt only when a lockfile moves; only a push to main writes that cache, so pull requests never evict the npm and Go
caches from the repository's 10 GB.

**`client` is a sum, not a job**: `client-build` runs the lints, the gates and the production build, `client-test` runs
vitest in two shards, and `client` only turns their results into the one name branch protection requires — so the
shard count is one line in the matrix. The e2e and visual jobs pull the Playwright image in the background while
`client-setup` installs and builds (the `playwright-image` input), so the pull is off the leg's critical path.

**`main` is protected**: required checks `go`, `go-lint`, `client`, `format` (ADR-040), `docker-build`; no force-push
or deletion, linear history, admins not exempt, no review approvals required. `e2e` and `visual` are deliberately
**not** required (a sharded matrix would need every leg named; `dependabot-merge` waits for them). If a required check
wedges: `gh api -X DELETE repos/polandy/JIT-Pack/branches/main/protection`, merge, re-apply.

The CI `format` job *checks* gofmt and prettier (ADR-040): run `make fmt` before pushing if `make ci` complains.

## Dependabot

The Playwright pair is bumped by hand, in one PR: `@playwright/test` in `client/` (`package.json` and its lockfile),
which Dependabot ignores, and the image digest with `PLAYWRIGHT_VERSION` in `scripts/playwright-image.sh`. TypeScript
majors are ignored too and bumped by hand. A `docker` or `docker-compose` update lands as `fix(deps): …`, so a
base-image update produces a release; a Dependabot auto-merge starts no push run, so release-please picks it up only
with the next push to `main`. The weekly `docker` check has failed with a registry 429; it needs a registry credential
as a Dependabot secret, which only the owner can add.

## `docker-build` authenticates to public ECR

The Dockerfile's three base images are pulled from `public.ecr.aws`, which throttles anonymous pulls per shared
runner IP; a job that pulls on every push/PR exhausts that pool and goes red with a 429 (ADR-102). Both
`docker-build` (`ci.yml`) and the release build (`docker.yml`) authenticate first, via
`aws-actions/configure-aws-credentials` and GitHub's OIDC token — no stored AWS key.

**One-time AWS-side setup** (the repo owner's AWS account; nothing here runs in CI until this exists):

1. Create an IAM OIDC identity provider for `https://token.actions.githubusercontent.com` (audience
   `sts.amazonaws.com`), unless the account already has one.
2. Create an IAM role (e.g. `jitpack-ci-ecr-public`) whose trust policy allows
   `sts:AssumeRoleWithWebIdentity` from that provider, conditioned on
   `token.actions.githubusercontent.com:sub` equal to `repo:polandy/JIT-Pack:*` — scoped to this repository only.
3. Attach a policy granting that role `ecr-public:GetAuthorizationToken` and `sts:GetServiceBearerToken` (both
   needed by `aws ecr-public get-login-password`), and nothing else.
4. In the repo's Settings → Secrets and variables → Actions → **Variables**, add `AWS_ECR_PUBLIC_ROLE_ARN` with
   that role's ARN. It is a repo *variable*, not a secret — the ARN grants nothing by itself, only the trust
   policy above does.

Both steps carry `if: vars.AWS_ECR_PUBLIC_ROLE_ARN != ''`: until that variable is set, they are skipped and the
pull stays anonymous, exactly as it is today — a release tag pushed before the owner's AWS setup still builds,
it just keeps the 429 risk this change exists to remove. The rate-limit fix only takes effect once the variable
is set; an unset variable is a silent no-op, not a failure, and not a regression from today's behaviour.

`aws-region` is hardcoded to `us-east-1` in both workflows: Amazon ECR Public is a single-region service, so this
is a fact about AWS, not a per-deployment setting.
