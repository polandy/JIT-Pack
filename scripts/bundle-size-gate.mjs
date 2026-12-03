// Holds what a cold start downloads — the entry chunk and every chunk it imports statically — to a gzip budget (A5).
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

// Raised only by hand in review; the measured size and the headroom left are printed on every run.
export const BUDGET_GZIP_KB = 525

const STATIC_IMPORT = /(?:import|export)\s*(?:[^'"();]*?from\s*)?["']\.\/([^"']+\.js)["']/g

/** The module script index.html loads, as a path below dist/. */
export function entryOf(html) {
  const match = html.match(/<script type="module"[^>]*\ssrc="\/(assets\/[^"]+\.js)"/)
  if (!match) throw new Error('bundle-size-gate: index.html loads no module script')
  return match[1]
}

/** The entry and every chunk reachable from it through static imports; `import()` targets are left out. */
export function startupClosure(entry, read) {
  const seen = new Set()
  const queue = [entry]
  while (queue.length) {
    const path = queue.pop()
    if (seen.has(path)) continue
    seen.add(path)
    for (const match of read(path).matchAll(STATIC_IMPORT)) queue.push(`assets/${match[1]}`)
  }
  return [...seen]
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // `make client` runs from the repository root, the CI client job from `client/`.
  const dist = join(resolve(process.cwd().endsWith('client') ? '.' : 'client'), 'dist')
  const read = (path) => readFileSync(join(dist, path), 'utf8')
  const closure = startupClosure(entryOf(read('index.html')), read)
  const sizes = closure.map((path) => ({ path, gzip: gzipSync(readFileSync(join(dist, path)), { level: 9 }).length }))
  const totalKB = sizes.reduce((sum, { gzip }) => sum + gzip, 0) / 1024
  if (totalKB > BUDGET_GZIP_KB) {
    console.error(`bundle-size-gate: start-up code is ${totalKB.toFixed(1)} KB gzip, over the ${BUDGET_GZIP_KB} KB budget`)
    for (const { path, gzip } of sizes.sort((a, b) => b.gzip - a.gzip).slice(0, 8)) {
      console.error(`  ${(gzip / 1024).toFixed(1).padStart(7)} KB  ${path}`)
    }
    console.error('\nLoad the new code with import() where it is first needed, or raise the budget in review.')
    process.exit(1)
  }
  console.log(
    `bundle-size-gate: ok — ${closure.length} start-up chunks, ${totalKB.toFixed(1)} of ${BUDGET_GZIP_KB} KB gzip`,
  )
}
