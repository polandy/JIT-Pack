import os from 'node:os'
import path from 'node:path'

import { defineConfig, devices } from '@playwright/test'

import { E2E_API_PORT, E2E_IDP_PORT, E2E_SERVER_API_PORT } from './e2e/backendPort'

/**
 * Playwright E2E configuration for the JIT-Pack client.
 *
 * Scope, modes, and per-case coverage are specified in
 * dev-docs/ui-test-spec/ — this file is only the runner wiring.
 *
 * The suite drives the *built* client (`vite preview`) in a headless
 * browser. Chromium and WebKit both run; WebKit is deliberate — the
 * installed PWA on iOS runs in WebKit, so it must stay green.
 *
 * Run modes (spec §2) are selected per-test via localStorage seeding
 * (see e2e/fixtures.ts), not via separate builds: the client is one
 * artifact whose behaviour is decided by `jitpack_mode` /
 * `jitpack_server_url`.
 *
 * Backend-backed coverage (spec §2.2, mode `single`): the `single` project
 * below boots a real `jitpackd` in Single-User configuration and drives the
 * client in its `server` mode against it. It exists only when
 * `E2E_BACKEND=1`, because it needs the Go binary prebuilt at the repo root
 * (`go build -o jitpackd-e2e ./cmd/jitpackd`) — a prerequisite the default
 * run and the CI shard legs do not have. How many legs those are is `ci.yml`'s
 * measurement to keep; a copy here would go stale with no signal.
 *
 * Multi-identity coverage (spec §2.3, mode `server`) is the `server` project:
 * a second jitpackd, in OIDC mode against the mock IdP in `e2e/server/`, with
 * its own `vite preview` in front of it. Two backends rather than one because
 * the two configurations are mutually exclusive in one process — Single-User
 * bypasses auth entirely — and two previews because the client reaches its
 * server same-origin, so each backend needs its own origin. Gated on
 * `E2E_SERVER` for the same reason `single` is gated: the binary.
 */

/**
 * The width the concept prototype is drawn at, and the one every design
 * decision in it was made against. Baselines guard it first (ADR-013).
 */
const MOBILE_VIEWPORT = { width: 390, height: 844 }

/** The behaviour suite's window, inside the rail band where its cases were written; ADR-114's wide frame has its own. */
const BEHAVIOUR_VIEWPORT = { width: 1100, height: 720 }

const PORT = Number(process.env.E2E_PORT ?? 4173)
const BASE_URL = `http://localhost:${PORT}`

/**
 * The backend-backed project (`single`). Gated on E2E_BACKEND because both
 * halves — the extra webServer entry and the project itself — need the
 * prebuilt Go binary; without the gate every bare `playwright test` (the CI
 * shard legs included) would fail on a missing prerequisite instead of simply
 * not running these tests.
 */
const BACKEND = !!process.env.E2E_BACKEND

/** The multi-user project's own gate — see the note above. */
const MULTI_USER = !!process.env.E2E_SERVER

/** The preview origin the `server` project drives, in front of that backend. */
const SERVER_PORT = Number(process.env.E2E_SERVER_PORT ?? 4174)
const SERVER_BASE_URL = `http://localhost:${SERVER_PORT}`

/**
 * The confidential-client credentials the broker and the mock IdP share.
 * Test material by construction: the IdP that honours them is started by
 * this file and lives for the run.
 */
const OIDC_CLIENT_ID = 'jitpack-e2e'
const OIDC_CLIENT_SECRET = 'jitpack-e2e-secret'
const SESSION_SECRET = 'jitpack-e2e-session-secret'

/**
 * Alice is the instance admin (FR-23.1) — the address matches the mock IdP's
 * `alice` account, which is what the admin cases will need when they land.
 */
const ADMIN_EMAILS = 'alice@example.test'

/**
 * Where jitpackd listens — named once in e2e/backendPort.ts, shared with
 * `vite.config.ts`'s preview proxy target: the client reaches the backend
 * through the preview origin because the API is same-origin-only (no CORS
 * headers, deliberately; see client/src/config.ts).
 */
const API_PORT = E2E_API_PORT

/** The backend-backed specs, in one place for the three projects that name them. */
const BACKEND_SPECS = '**/single/**'

/**
 * The multi-identity specs, likewise named once. Spelled out to the file
 * rather than to the directory: `e2e/server/` also holds the harness's own
 * `.mjs` modules, and a directory-wide `testMatch` hands those to the
 * runner as tests.
 */
const SERVER_SPECS = '**/server/*.spec.ts'

export default defineConfig({
  testDir: './e2e',
  // Fail the build if test.only is committed.
  forbidOnly: !!process.env.CI,
  /*
   * Zero, on CI as locally (T-8). A retry does not tell you a
   * test is flaky; it tells you the second run passed. Against a suite whose
   * `single` and `server` projects share one database per run, and whose
   * Local Mode projects share one browser profile per worker, a retry is
   * worse than uninformative — the second attempt starts from the state the
   * first one left, so a genuine ordering defect is *converted* into a green
   * run. The ledger reached that conclusion itself (dev-docs/e2e-ledger/),
   * and the working agreement's "no ordering races in production code" is
   * the rule this setting was quietly exempting the suite from.
   *
   * A red run is the point. What it costs is a triage each time, which is
   * what a flake was always costing anyway — just later, and to somebody who
   * no longer had the context.
   */
  retries: 0,
  // Parallel by default; the backend-backed suites that need a shared
  // server will opt into serial execution per-project when they land.
  fullyParallel: true,
  /*
   * Chosen, not inherited. Playwright's 30 s default is nobody's pick, and
   * measurement shows the suite living against it: on WebKit with 2 workers,
   * 16 of 123 tests take 20 s or more and the slowest passing one takes
   * 31.9 s. That is not a suite that is too slow, it is a budget set below the
   * work: the §2.4 units build their world through the UI (M7 -> M8 -> M3)
   * because that is what makes them worth having, and on WebKit that costs
   * real seconds.
   *
   * A budget exists to bound a hang, not to police legitimate work, so this
   * is roughly 2x the measured worst case under load. The cost is stated
   * rather than hidden: a genuinely hung test takes a minute to say so.
   */
  timeout: 60_000,
  reporter: process.env.CI
    ? [['html', { open: 'never' }], ['github']]
    : [['html', { open: 'never' }], ['list']],

  use: {
    baseURL: BASE_URL,
    /*
     * There is no retry, so a trace has to be kept from the run that
     * failed or there is none at all — and a failure nobody can
     * replay is what makes an intermittent one get labelled "flaky" instead
     * of being read.
     */
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
    screenshot: 'only-on-failure',
    /*
     * The device the family actually holds. The container defaults to
     * en-US/UTC, which would make every date the suite renders a US date and
     * every "today" a UTC one — the FR-27.4 boundary is a *date*
     * comparison, so a run just after midnight in Zurich was reading
     * yesterday.
     *
     * The app *language* is deliberately not left to this: `resolveLocale`
     * falls back to `navigator.languages`, so a German device would flip the
     * whole UI and every English assertion with it. `seed()` pins
     * `jitpack_locale` instead, which is also what a real user's choice does —
     * the device's language and the app's are two separate facts, and the app
     * owns the second one.
     */
    locale: 'de-CH',
    timezoneId: 'Europe/Zurich',
  },

  projects: [
    /*
     * The behaviour projects ignore the baselines explicitly. Per project,
     * not globally: a global `testIgnore` also hides the file from the
     * visual projects below, which then find nothing to run — and report
     * that as an error rather than as a pass, which is how this was caught.
     */
    {
      name: 'chromium',
      testIgnore: ['**/visual.spec.ts', BACKEND_SPECS, SERVER_SPECS],
      /*
       * The worker is blocked here too, and `pwa-offline.spec.ts` — the one
       * file whose subject it is — allows it back. Under Playwright a start
       * the worker answers from its cache now and then loses one static
       * module import to `net::ERR_ABORTED`, with no error and no retry, so
       * main.ts never runs and the case times out on a blank page — most
       * often E2E-FLOW-09, the case with the most `goto`s, and with no module
       * preload in the document (E2E-PWA-07). A case about packing gains
       * nothing from the worker but that lottery.
       */
      use: { ...devices['Desktop Chrome'], viewport: BEHAVIOUR_VIEWPORT, serviceWorkers: 'block' },
    },
    {
      name: 'webkit',
      testIgnore: ['**/visual.spec.ts', BACKEND_SPECS, SERVER_SPECS],
      /*
       * `pwa-offline.spec.ts` already documents why: "Playwright's
       * service-worker support is Chromium's" — under WebKit it registers,
       * but `updatefound`/`controller` do not reliably reflect a fresh
       * context. The app boots `registerAppServiceWorker()` unconditionally
       * in a production build (which is what e2e drives), so every WebKit
       * case — not just the PWA ones — was exposed to a spurious
       * `swUpdateReady` flip and the FR-19.7 banner it renders, stealing
       * whatever click was in flight underneath it. WebKit never exercised
       * real SW behaviour anyway — that project is chromium-only — so
       * blocking registration here removes the artifact at its source.
       * dev-docs/e2e-ledger/: "a WebKit case lost its click to the FR-19.7
       * banner".
       */
      use: { ...devices['Desktop Safari'], viewport: BEHAVIOUR_VIEWPORT, serviceWorkers: 'block' },
    },
    /*
     * Backend-backed cases (UI-Test-Spec §2.2, mode `single`): a real
     * jitpackd, the client in `server` mode. One backend **per run**, not
     * per worker — decided, not defaulted: the same-origin requirement
     * routes every context through the preview proxy, whose target port is
     * fixed when this config loads, and the multi-context convergence cases
     * need one shared server anyway. Isolation is therefore per-test data
     * (unique trip names) on a database that is fresh per run — which cannot
     * cover the one account every file shares, so the project runs on one
     * worker. `fullyParallel: false` alone only orders the cases inside a file.
     *
     * Chromium only, deliberately: the surface under test is the sync wire
     * (queue, WebSocket, merge), not the rendering engine — the screens
     * themselves keep their WebKit coverage in the `local` units. WebKit
     * joins when this project grows real per-screen server cases.
     */
    ...(BACKEND
      ? [
          {
            name: 'single',
            testMatch: BACKEND_SPECS,
            fullyParallel: false,
            workers: 1,
            use: { ...devices['Desktop Chrome'], viewport: BEHAVIOUR_VIEWPORT },
          },
        ]
      : []),
    /*
     * Multi-identity cases (UI-Test-Spec §2.3, mode `server`): a real
     * jitpackd in OIDC mode, a mock IdP behind it, and two browser contexts
     * logged in as *different* accounts. This is the only project where
     * "whose name is on the row" can be asserted at all.
     *
     * `fullyParallel: false` orders the cases inside a file; the files still
     * run side by side against the one backend, so an account a file changes is
     * logged in by that file alone (`e2e/server/mockIdp.mjs`). Chromium only —
     * what is under test is identity and the wire, not a rendering engine.
     */
    ...(MULTI_USER
      ? [
          {
            name: 'server',
            testMatch: SERVER_SPECS,
            fullyParallel: false,
            use: {
              ...devices['Desktop Chrome'],
              viewport: BEHAVIOUR_VIEWPORT,
              baseURL: SERVER_BASE_URL,
            },
          },
        ]
      : []),
    /*
     * Visual baselines (ADR-013), invoked by `make visual`, which supplies
     * `--project=visual-*`. The behaviour runs — the CI legs and `make e2e` —
     * name `--project=chromium`/`webkit` instead, because a bare
     * `playwright test` runs every project here, these included.
     *
     * Chromium only, and inside the digest-pinned Playwright image on
     * both sides, so local and CI render in the same userland. The
     * reasoning, and the costs, are in ADR-013.
     *
     * The spec itself declares `reducedMotion` — see the note there for
     * why that is load-bearing rather than tidy.
     */
    {
      name: 'visual-mobile',
      testMatch: '**/visual.spec.ts',
      use: { ...devices['Desktop Chrome'], viewport: MOBILE_VIEWPORT },
    },
    {
      name: 'visual-desktop',
      testMatch: '**/visual.spec.ts',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } },
    },
    // The wide frame on a large monitor, for the two screens that lay out differently there (ADR-114).
    {
      name: 'visual-wide',
      testMatch: '**/visual.spec.ts',
      grep: /E2E-VIS-(02|11):/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1920, height: 900 } },
    },
  ],

  /*
   * Baselines are pixel data, so the tolerances are the whole contract.
   * A pixel budget rather than `threshold` alone: a handful of antialiased
   * edge pixels is not a design change, and a suite that calls it one gets
   * ignored within a week (ADR-013, driver 1).
   *
   * **The owner's budget is `maxDiffPixelRatio: 0.002` of the phone, and a
   * ratio is not the same promise at two viewports.** 0.002 of the 390×844
   * phone is 658 px; of the 1280×900 desktop it is 2304, so the same change
   * would have to be three and a half times larger to be seen there — moving
   * M4's control across the row fails the mobile shot and passes the desktop
   * one. The number below is that mobile budget written as pixels so it
   * means one thing on both — the tolerance the owner chose, applied evenly.
   *
   * The consequence is stated rather than hidden: **this
   * gate catches layout changes, not small ones** — a change of a few
   * hundred pixels is caught by looking at the render, which is what the
   * working agreement already requires of a UI PR.
   *
   * **`threshold: 0` (ADR-048).** Playwright's default per-pixel tolerance
   * is 0.2 in YIQ space, and that is not a small number: replacing the whole
   * palette — every plane, every accent, both flavours — stays green against
   * the *old* baselines, and even `--update-snapshots` rewrites nothing,
   * because no token pair moves more than 0.018 of the 0.04 the threshold
   * allows. A gate whose stated job is "a token change that moves a surface
   * shows up as a diff" (E2E-VIS-01) could not see the largest token change
   * there is. So a pixel is different when it is different, and the ratio
   * above is the only slack — which the pinned container makes safe, since
   * it renders the same bytes run after run (ADR-013).
   */
  expect: {
    toHaveScreenshot: {
      maxDiffPixels: 658,
      threshold: 0,
      animations: 'disabled',
      // Ionic's tap ripple and the pack-out are both mid-flight artefacts
      // that would make every run differ from every other.
      caret: 'hide',
    },
  },

  // Build once, then serve the static bundle. `vite preview` needs a
  // prior `npm run build`; CI builds the client in an earlier step.
  webServer: [
    {
      // --bypass-lock: Vite 8.4 refuses a second `vite preview` in the same
      // project, and the `server` project runs two on purpose (below).
      command: `npm run preview -- --port ${PORT} --strictPort --bypass-lock`,
      url: BASE_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    /*
     * The Single-User jitpackd behind the preview proxy (see the `single`
     * project note above). The binary is CGO-free, so the one built on the
     * runner works inside the Playwright container too (the repo mount puts
     * it at ../jitpackd-e2e from here).
     *
     * The database is a temp file unique per run: `reuseExistingServer` is
     * false on purpose, so a stale server from an earlier run is an explicit
     * port error rather than a silent source of leftover state — the same
     * reason CI never reuses the preview.
     */
    ...(BACKEND
      ? [
          {
            command: '../jitpackd-e2e',
            url: `http://localhost:${API_PORT}/health`,
            reuseExistingServer: false,
            timeout: 30_000,
            env: {
              JITPACK_LISTEN: `localhost:${API_PORT}`,
              JITPACK_DB_PATH: path.join(os.tmpdir(), `jitpackd-e2e-${Date.now()}.db`),
              JITPACK_SINGLE_USER: 'true',
              JITPACK_LOCAL_USER_ID: 'e2e-local',
              // FR-21.9: the whole `single` project runs with a currency
              // named, so any screen that renders an amount and does not
              // carry it is a red case rather than a quiet omission.
              JITPACK_CURRENCY: 'CHF',
            },
          },
        ]
      : []),
    /*
     * The multi-user stack: `e2e/server/backend.mjs` starts the mock IdP and
     * only then jitpackd (the ordering note is there), and a second
     * `vite preview` fronts it. The preview learns its proxy target from
     * `E2E_API_PORT` in *its own* environment — vite.config.ts reads the
     * variable per process, which is what lets two previews point at two
     * different backends without a second config file.
     */
    ...(MULTI_USER
      ? [
          {
            command: 'node e2e/server/backend.mjs',
            url: `http://localhost:${E2E_SERVER_API_PORT}/health`,
            reuseExistingServer: false,
            timeout: 30_000,
            env: {
              E2E_IDP_PORT: String(E2E_IDP_PORT),
              E2E_SERVER_API_PORT: String(E2E_SERVER_API_PORT),
              E2E_OIDC_CLIENT_ID: OIDC_CLIENT_ID,
              E2E_OIDC_CLIENT_SECRET: OIDC_CLIENT_SECRET,
              E2E_SESSION_SECRET: SESSION_SECRET,
              E2E_ADMIN_EMAILS: ADMIN_EMAILS,
              E2E_SERVER_DB_PATH: path.join(os.tmpdir(), `jitpackd-e2e-server-${Date.now()}.db`),
              E2E_JITPACKD: path.join('..', 'jitpackd-e2e'),
            },
          },
          {
            command: `npm run preview -- --port ${SERVER_PORT} --strictPort --bypass-lock`,
            url: SERVER_BASE_URL,
            reuseExistingServer: !process.env.CI,
            timeout: 120_000,
            env: { E2E_API_PORT: String(E2E_SERVER_API_PORT) },
          },
        ]
      : []),
  ],
})
