# ADR-113: The client ships as a PWA — installed web app vs. a Capacitor native shell

**Status:** Accepted
**Related:** ADR-006 (superseded: Vue 3 inside a planned Capacitor shell), ADR-019 (app-shell service worker), ADR-005
(Web Push), ADR-043 (one container serves the client), NFR-4.11, NFR-4.3, §3.19 (Local Mode)

**Decision Drivers (in priority order):**
1. One artifact for every device: what the container serves is what the phone runs, with no build per platform and no
   store review between a fix and the family's phones (ADR-043).
2. Maintenance a small team can carry (NFR-4.3): no native toolchain, signing keys or store accounts to keep alive.
3. What the family's phones need offline is already in the web platform: an installed app with its own icon, a service
   worker that starts it without network (ADR-019), IndexedDB for Local Mode and the row cache, and Web Push (ADR-005).

---

## Considered Options

### Option A — PWA: the web build, installed from the browser *(recommended, accepted)*

The Vue 3 + Ionic client (ADR-006's framework choice stands) is served by the container and installed through
`manifest.webmanifest` (`display: standalone`) with `public/sw.js` as its service worker. Nothing is built per platform.

**Pros**
- The only client that exists today; nothing to add.
- A release reaches every installed device on its next start; no store, no review, no second version in the field.
- Playwright on Chromium and WebKit covers what the phones run, so the suite is the coverage vehicle without a device
  farm.

**Cons**
- Storage on iOS stays evictable: the browser decides, and the app can only ask (`navigator.storage.persist`) and warn
  (NFR-4.11's persistence warning). A native shell's app-scoped storage would not need the warning.
- Web Push on iOS reaches only an app installed to the home screen; a tab in Safari gets none.
- No presence in an app store; installing is a browser menu step the manual has to explain.

### Option B — Capacitor native shell around the same web build

ADR-006's plan: wrap the web build in Capacitor for iOS and Android, PKCE through an in-app browser.

**Pros**
- Durable app-scoped storage and native push without the home-screen precondition.
- Store presence and the install path users know.

**Cons**
- Two platform toolchains, signing and store accounts for a family-sized audience; every release waits on review.
- A second runtime to test: the WebView approximates WebKit but is not the browser the suite drives.
- Planned since ADR-006 and never started; no line of the client depends on it.

---

## Decision Matrix

| Driver | Weight | A: PWA | B: Capacitor |
|---|---|---|---|
| One artifact, no store between fix and phone | 3 | 3 — the container is the release | 1 — a build and a review per platform |
| Maintenance a small team carries | 2 | 3 — nothing beyond the web build | 1 — two toolchains and their accounts |
| Offline and push on the family's phones | 2 | 2 — evictable storage, home-screen push on iOS | 3 — app-scoped storage, native push |
| **Total** | | **19** | **11** |

---

## Decision

The client ships as a PWA only: the container serves it, the browser installs it, and no native shell is built or
planned. ADR-006 is superseded; its framework choice (Vue 3 with Ionic) carries on in this record.

## Consequences

**Positive**
- One build, one test target per engine, one release path.
- The specs no longer describe a shell that does not exist.

**Negative / accepted costs**
- iOS storage stays evictable, so the persistence warning and the export reminder (NFR-4.11, ADR-045) stay load-bearing.
- iOS users must install to the home screen to receive push; the manual says so.

**Neutral**
- PKCE stays the sign-in flow; it runs in the browser as it always has.

## Revisit Trigger

A device the family uses loses something the PWA depends on — Web Push for installed apps, or storage that survives a
week without opening the app — and the browser offers no replacement.
