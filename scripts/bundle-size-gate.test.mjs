// The start-up closure bundle-size-gate measures (A5). `node --test scripts/`.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { entryOf, startupClosure } from './bundle-size-gate.mjs'

const files = {
  'assets/index-a.js': `import{a}from"./vendor-vue-b.js";import"./i18n-c.js";const de=()=>import("./de-d.js");`,
  'assets/vendor-vue-b.js': `export{a};`,
  'assets/i18n-c.js': `import{a}from"./vendor-vue-b.js";export*from"./util-e.js";`,
  'assets/util-e.js': `export const x=1`,
  'assets/de-d.js': `import"./german-only-f.js";`,
  'assets/german-only-f.js': ``,
}
const read = (path) => files[path]

test('the entry is the module script index.html loads', () => {
  const html = `<link rel="manifest" href="/manifest.webmanifest"><script type="module" crossorigin src="/assets/index-a.js"></script>`
  assert.equal(entryOf(html), 'assets/index-a.js')
})

test('the closure follows static imports and re-exports, each chunk once', () => {
  assert.deepEqual(startupClosure('assets/index-a.js', read).sort(), [
    'assets/i18n-c.js',
    'assets/index-a.js',
    'assets/util-e.js',
    'assets/vendor-vue-b.js',
  ])
})

test('a chunk reached only by import() is not start-up code, nor what it imports', () => {
  const closure = startupClosure('assets/index-a.js', read)
  assert.ok(!closure.includes('assets/de-d.js'))
  assert.ok(!closure.includes('assets/german-only-f.js'))
})
