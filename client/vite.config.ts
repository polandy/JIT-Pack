import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath, URL } from 'node:url'

import { defineConfig, type Plugin, type ResolvedConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'

import { E2E_API_PORT } from './e2e/backendPort'
import { RELEASE_ELEMENT_ID, releaseBlock } from './src/lib/release'

// The backend the e2e `single` project boots (playwright.config.ts). The
// port is named once in e2e/backendPort.ts so the two files cannot drift.
const E2E_API_TARGET = `http://localhost:${E2E_API_PORT}`

/**
 * The Settings "About" section (M17) shows what actually got built, not
 * package.json's unmaintained "0.0.0" — release-please tags the real
 * version (release-type: go), so `git describe` names it. This runs in a
 * checkout that has `.git` (a dev machine, `npm run build`, the CI `client`
 * job); the root Dockerfile's client stage does not (only `client/` is in
 * its build context, ADR-043), so it passes APP_VERSION/APP_COMMIT as build
 * args instead — read here as env vars, which take priority so a release
 * image never falls back to "dev".
 */
function gitCommand(args: string[]): string | undefined {
  try {
    return execFileSync('git', args, { cwd: fileURLToPath(new URL('.', import.meta.url)) })
      .toString()
      .trim()
  } catch {
    return undefined
  }
}

const appVersion =
  process.env.APP_VERSION || gitCommand(['describe', '--tags', '--always', '--dirty']) || 'dev'
const appCommit = (
  process.env.APP_COMMIT ||
  gitCommand(['rev-parse', '--short=8', 'HEAD']) ||
  'unknown'
).slice(0, 8)

/** Writes the release into `index.html` (G-25): the version above and the text of `whatsnew.md`. */
function releaseData(): Plugin {
  const text = fileURLToPath(new URL('../whatsnew.md', import.meta.url))
  return {
    name: 'jitpack-release',
    transformIndexHtml: () => [
      {
        tag: 'script',
        attrs: { type: 'application/json', id: RELEASE_ELEMENT_ID },
        children: releaseBlock({ version: appVersion, whatsNew: readFileSync(text, 'utf8') }),
        injectTo: 'head',
      },
    ],
  }
}

/**
 * Injects the app-shell precache manifest into the built service worker
 * (NFR-4.13, ADR-019): every file the build emitted, plus a content hash
 * naming the version, prepended to dist/sw.js as the globals the worker
 * reads. Hand-rolled rather than vite-plugin-pwa — the tradeoff is ADR-019.
 */
function swPrecache(): Plugin {
  let config: ResolvedConfig
  return {
    name: 'jitpack-sw-precache',
    apply: 'build',
    configResolved(resolved) {
      config = resolved
    },
    // closeBundle runs after the bundle *and* the public/ copy are on disk,
    // which is what makes sw.js and the icons visible here.
    closeBundle() {
      const outDir = join(config.root, config.build.outDir)
      const files: string[] = []
      const walk = (dir: string) => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
          const path = join(dir, entry.name)
          if (entry.isDirectory()) walk(path)
          else files.push(path)
        }
      }
      walk(outDir)

      const swPath = join(outDir, 'sw.js')
      const urls = files
        .filter((file) => file !== swPath)
        .map((file) => '/' + relative(outDir, file).split('\\').join('/'))
        .sort()

      // Hash the contents, not the names: public/ files (favicon, manifest)
      // change without renaming, and the version must change with them.
      const hash = createHash('sha256')
      for (const url of urls) {
        hash.update(url)
        hash.update(readFileSync(join(outDir, url)))
      }
      const version = hash.digest('hex').slice(0, 12)

      const prologue =
        `self.__JITPACK_PRECACHE = ${JSON.stringify(urls)};\n` +
        `self.__JITPACK_VERSION = ${JSON.stringify(version)};\n`
      writeFileSync(swPath, prologue + readFileSync(swPath, 'utf8'))
      config.logger.info(`jitpack-sw-precache: ${urls.length} files, version ${version}`)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue(), vueDevTools(), releaseData(), swPrecache()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
    __APP_COMMIT__: JSON.stringify(appCommit),
  },
  build: {
    /*
     * No `modulepreload` hints, in the HTML or injected before a lazy route.
     * Under the shell worker a hint is a second way to a chunk the module
     * loader fetches anyway, and a start that loses the preload to an abort
     * waits on it for good: no error, main.ts never runs, the page stays
     * blank. The worker's cache is the speed-up the hints were for. See
     * ADR-019.
     */
    modulePreload: false,
    rolldownOptions: {
      output: {
        // Vendor chunks change only on a dependency bump, so a release leaves them cached (A5).
        codeSplitting: {
          groups: [
            { name: 'vendor-ionic', test: /node_modules[\\/](@ionic|ionicons)[\\/]/ },
            {
              name: 'vendor-vue',
              test: /node_modules[\\/](@vue|vue|vue-router|pinia)[\\/]/,
              priority: 1,
            },
          ],
        },
      },
    },
  },
  /*
   * `vite preview` is the server the Playwright suite drives. The API sets
   * no CORS headers — same-origin is a hard requirement of every real
   * deployment (see src/config.ts) — so the backend-backed e2e project
   * reaches its jitpackd *through* the preview origin, standing in for the
   * one process that serves both in production (ADR-043): /api and /health
   * proxied, /ws upgraded. Harmless to the backend-free projects: Local Mode never
   * requests these paths, so the proxy target's absence is never observed.
   */
  preview: {
    proxy: {
      // Not the string shorthand: that rewrites `Host`, which the server compares with `Origin` (FR-17.2).
      '/api': { target: E2E_API_TARGET },
      '/health': { target: E2E_API_TARGET },
      '/ws': { target: E2E_API_TARGET, ws: true },
    },
  },
})
