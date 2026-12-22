// The release pull request's gate. `node --test scripts/`.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { COMMIT_LIMIT, decide, main, runOf, walk } from './release-gate.mjs'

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

test('a commit whose run has not finished: refused, says to re-run', () => {
  const got = decide([{ sha: 'aaa', run: { conclusion: null, e2eRan: false } }, full('bbb')])
  assert.equal(got.ok, false)
  assert.equal(got.sha, 'aaa')
  assert.match(got.reason, /not finished.*re-run/)
})

test('a commit without any CI run: refused, says only a newer full run helps', () => {
  const got = decide([{ sha: 'aaa', run: null }, full('bbb')])
  assert.equal(got.ok, false)
  assert.equal(got.sha, 'aaa')
  assert.match(got.reason, /no CI run.*newer full run on main/)
})

test('twenty runs without e2e: refused', () => {
  const got = decide(Array.from({ length: COMMIT_LIMIT }, (_, i) => withoutE2e(`sha${i}`)))
  assert.equal(COMMIT_LIMIT, 20)
  assert.deepEqual(got, { ok: false, reason: 'no full run in the last 20 commits' })
})

const CI = '.github/workflows/ci.yml'
const ciRun = (id, conclusion = 'success', status = 'completed') => ({ id, path: CI, status, conclusion })
const webkit = (conclusion = 'success') => [{ name: 'e2e (webkit-1)', conclusion }]

// What GitHub answers: main's commits newest first, the push runs per sha, the jobs per run id.
const github = ({ commits = [], runs = {}, jobs = {} }) => ({
  [`repos/o/r/commits?sha=main&per_page=${COMMIT_LIMIT}`]: commits.map((sha) => ({ sha })),
  ...Object.fromEntries(
    commits.map((sha) => [`repos/o/r/actions/runs?head_sha=${sha}&event=push`, { workflow_runs: runs[sha] ?? [] }]),
  ),
  ...Object.fromEntries(
    Object.entries(jobs).map(([id, list]) => [`repos/o/r/actions/runs/${id}/jobs?per_page=100`, { jobs: list }]),
  ),
})

const fake = (answers) => (path) => {
  assert.ok(path in answers, `unexpected request: ${path}`)
  return answers[path]
}

const oneRun = (run, jobs) => runOf(fake(github({ commits: ['aaa'], runs: { aaa: [run] }, jobs })), 'o/r', 'aaa')

test('runOf: a green run that executed webkit-1 is a full run', () => {
  assert.deepEqual(oneRun(ciRun(1), { 1: webkit() }), { conclusion: 'success', e2eRan: true })
})

test('runOf: another workflow is not CI, however green', () => {
  const other = { ...ciRun(2), path: '.github/workflows/release.yml' }
  const api = fake(github({ commits: ['aaa'], runs: { aaa: [other, ciRun(1, 'failure')] } }))
  assert.deepEqual(runOf(api, 'o/r', 'aaa'), { conclusion: 'failure', e2eRan: false })
})

test('runOf: a job a pull request run also has does not make a full run', () => {
  const jobs = { 1: [{ name: 'e2e (chromium-1)', conclusion: 'success' }] }
  assert.equal(oneRun(ciRun(1), jobs).e2eRan, false)
})

test('runOf: a skipped webkit-1 job does not make a full run', () => {
  assert.equal(oneRun(ciRun(1), { 1: webkit('skipped') }).e2eRan, false)
})

test('runOf: an unfinished run has no conclusion yet', () => {
  assert.deepEqual(oneRun(ciRun(1, null, 'in_progress')), { conclusion: null, e2eRan: false })
  // The status decides: a conclusion on a run still going is not yet a verdict.
  assert.equal(oneRun(ciRun(1, 'success', 'in_progress')).conclusion, null)
})

test('runOf: a commit without a CI run is null', () => {
  assert.equal(runOf(fake(github({ commits: ['aaa'] })), 'o/r', 'aaa'), null)
})

test('the walk starts at the branch tip and goes back to the full run', () => {
  const answers = github({
    commits: ['tip', 'old', 'older'],
    runs: { tip: [ciRun(1)], old: [ciRun(2)] },
    jobs: { 1: [], 2: webkit() },
  })
  // 'older' has a full history behind it that must not be asked for once 'old' has settled it.
  delete answers['repos/o/r/actions/runs?head_sha=older&event=push']
  assert.deepEqual(walk(fake(answers), 'o/r', 'main'), { ok: true, sha: 'old' })
})

test('the walk names the tip when no commit settles it', () => {
  const commits = ['tip', 'old']
  const api = fake(github({ commits, runs: { tip: [ciRun(1)], old: [ciRun(2)] }, jobs: { 1: [], 2: [] } }))
  assert.deepEqual(walk(api, 'o/r', 'main'), { ok: false, sha: 'tip', reason: 'no full run in the last 20 commits' })
})

const green = github({ commits: ['tip'], runs: { tip: [ciRun(1)] }, jobs: { 1: webkit() } })
const red = github({ commits: ['tip'], runs: { tip: [ciRun(1, 'failure')] } })

test('main: one line, exit code 0 on green and 1 on refusal', () => {
  const lines = []
  const run = (answers) => main(['main'], { GITHUB_REPOSITORY: 'o/r' }, fake(answers), (line) => lines.push(line))
  assert.equal(run(green), 0)
  assert.equal(run(red), 1)
  assert.deepEqual(lines, [
    'release-gate: ok tip: full run green\n',
    'release-gate: refused tip: CI run ended in failure\n',
  ])
})

test('main: without a branch or repository it throws rather than passes', () => {
  assert.throws(() => main([], { GITHUB_REPOSITORY: 'o/r' }, fake(green)), /usage/)
  assert.throws(() => main(['main'], {}, fake(green)), /usage/)
})

// The one case through a real process: the job reads the exit status, not main's return value.
test('the script exits with the verdict, asking through gh', (t) => {
  const bin = mkdtempSync(join(tmpdir(), 'release-gate-'))
  t.after(() => rmSync(bin, { recursive: true, force: true }))
  const gh = join(bin, 'gh')
  const answer = 'process.stdout.write(JSON.stringify(JSON.parse(process.env.ANSWERS)[process.argv[3]]))'
  writeFileSync(gh, `#!/usr/bin/env node\n${answer}\n`)
  chmodSync(gh, 0o755)
  const script = fileURLToPath(new URL('./release-gate.mjs', import.meta.url))
  const status = (answers) =>
    spawnSync(process.execPath, [script, 'main'], {
      env: {
        ...process.env,
        PATH: `${bin}${delimiter}${process.env.PATH}`,
        GITHUB_REPOSITORY: 'o/r',
        ANSWERS: JSON.stringify(answers),
      },
    }).status
  assert.equal(status(green), 0)
  assert.equal(status(red), 1)
})
