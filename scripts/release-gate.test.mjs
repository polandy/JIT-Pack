// The release pull request's gate. `node --test scripts/`.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { COMMIT_LIMIT, decide } from './release-gate.mjs'

const full = (sha) => ({ sha, run: { conclusion: 'success', e2eRan: true } })
const withoutE2e = (sha) => ({ sha, run: { conclusion: 'success', e2eRan: false } })

test('the newest commit has a green full run: ok', () => {
  assert.deepEqual(decide([full('aaa')]), { ok: true, sha: 'aaa' })
})

test('docs-only commits on top of a green full run: ok', () => {
  assert.deepEqual(decide([withoutE2e('aaa'), withoutE2e('bbb'), full('ccc')]), { ok: true, sha: 'ccc' })
})

test('a red run before any full run: refused, names the sha', () => {
  const got = decide([
    withoutE2e('aaa'),
    { sha: 'bbb', run: { conclusion: 'failure', e2eRan: false } },
    full('ccc'),
  ])
  assert.equal(got.ok, false)
  assert.equal(got.sha, 'bbb')
  assert.match(got.reason, /failure/)
})

test('a commit whose run has not finished: refused', () => {
  const got = decide([{ sha: 'aaa', run: null }, full('bbb')])
  assert.equal(got.ok, false)
  assert.equal(got.sha, 'aaa')
  assert.match(got.reason, /no finished/)
})

test('twenty runs without e2e: refused', () => {
  const got = decide(Array.from({ length: COMMIT_LIMIT }, (_, i) => withoutE2e(`sha${i}`)))
  assert.equal(COMMIT_LIMIT, 20)
  assert.deepEqual(got, { ok: false, reason: 'no full run in the last 20 commits' })
})
