// Whether a push to main may reuse its pull request's green run. `node --test scripts/`.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { ghReader, main, reuseVerdict } from './ci-tree-reuse.mjs'

const REPO = 'o/r'
const SHA = 'a'.repeat(40)
const HEAD = 'b'.repeat(40)
const TREE = 'c'.repeat(40)
const PARENT = 'f'.repeat(40)
const RUN = 20

const PULLS = `repos/${REPO}/commits/${SHA}/pulls?per_page=100`
const COMMIT = `repos/${REPO}/git/commits/${SHA}`
const HEAD_COMMIT = `repos/${REPO}/git/commits/${HEAD}`
const RUNS = `repos/${REPO}/actions/workflows/ci.yml/runs?head_sha=${HEAD}&event=pull_request&per_page=100`
const COMPARE = `repos/${REPO}/compare/${PARENT}...${HEAD}`
const jobsOf = (id) => `repos/${REPO}/actions/runs/${id}/jobs?filter=latest&per_page=100`

const pull = (over = {}) => ({
  merged_at: '2026-12-22T19:13:06Z',
  merge_commit_sha: SHA,
  base: { ref: 'main' },
  head: { sha: HEAD },
  ...over,
})
const run = (id, conclusion = 'success', status = 'completed') => ({
  id,
  status,
  conclusion,
  event: 'pull_request',
  head_sha: HEAD,
})
const job = (name, conclusion = 'success') => ({ name, conclusion })
const fullJobs = () => [job('go'), job('e2e (chromium-1)'), job('e2e (webkit-subset)'), job('e2e-server')]
const jobList = (jobs) => ({ total_count: jobs.length, jobs })

// What GitHub answers for a merged pull request whose run proved the tree; a case replaces one answer.
const answers = (over = {}) => ({
  [PULLS]: [pull()],
  [COMMIT]: { tree: { sha: TREE }, parents: [{ sha: PARENT }] },
  [COMPARE]: { behind_by: 0 },
  [HEAD_COMMIT]: { tree: { sha: TREE } },
  [RUNS]: { workflow_runs: [run(RUN)] },
  [jobsOf(RUN)]: jobList(fullJobs()),
  ...over,
})

const fake = (table) => (path) => {
  assert.ok(path in table, `unexpected request: ${path}`)
  return table[path]
}
const verdict = (over) => reuseVerdict(REPO, SHA, fake(answers(over)))

const assertReuse = (got) => assert.equal(got.reuse, true, got.reason)
const assertFull = (got, reason) => {
  assert.equal(got.reuse, false, got.reason)
  assert.match(got.reason, reason)
}

test('same tree and a green run: reuse', () => {
  assertReuse(verdict())
})

test('same tree and a red run: full', () => {
  assertFull(verdict({ [RUNS]: { workflow_runs: [run(RUN, 'failure')] } }), /run 20 is completed\/failure/)
})

test('same tree and a pending run: full', () => {
  assertFull(verdict({ [RUNS]: { workflow_runs: [run(RUN, null, 'in_progress')] } }), /run 20 is in_progress/)
})

test('the newest run is red, an older one green: full', () => {
  const runs = [run(10), run(RUN, 'failure')]
  assertFull(verdict({ [RUNS]: { workflow_runs: runs } }), /run 20 is completed\/failure/)
})

test('the newest run is green, an older one red: reuse', () => {
  assertReuse(verdict({ [RUNS]: { workflow_runs: [run(10, 'failure'), run(RUN)] } }))
})

// The API answers newest first; the verdict must not depend on the order it arrives in.
test('newest first: a red newest run is full, a green newest run is reuse', () => {
  const red = [run(RUN, 'failure'), run(10)]
  assertFull(verdict({ [RUNS]: { workflow_runs: red } }), /run 20 is completed\/failure/)
  assertReuse(verdict({ [RUNS]: { workflow_runs: [run(RUN), run(10, 'failure')] } }))
})

test('a cancelled run: full', () => {
  assertFull(verdict({ [RUNS]: { workflow_runs: [run(RUN, 'cancelled')] } }), /run 20 is completed\/cancelled/)
})

test('a green run with a cancelled job: full', () => {
  const jobs = [...fullJobs(), job('visual', 'cancelled')]
  assertFull(verdict({ [jobsOf(RUN)]: jobList(jobs) }), /job visual is cancelled/)
})

for (const name of ['release-gate', 'dependabot-merge']) {
  test(`${name} failed: full`, () => {
    const jobs = [...fullJobs(), job(name, 'failure')]
    assertFull(verdict({ [jobsOf(RUN)]: jobList(jobs) }), new RegExp(`job ${name} is failure`))
  })
}

test('the pull request is not merged: full', () => {
  assertFull(verdict({ [PULLS]: [pull({ merged_at: null })] }), /0 merged pull requests/)
})

// A pull request run tests the head merged into the base of that moment, not the parent main got.
test('the head contains the parent of the merge commit: reuse', () => {
  assertReuse(verdict({ [COMPARE]: { behind_by: 0 } }))
})

test('the head lacks commits of the parent: full', () => {
  assertFull(verdict({ [COMPARE]: { behind_by: 1 } }), /lacks 1 commits of the merge's parent/)
})

test('the parent is the first one the commit names', () => {
  const merge = { tree: { sha: TREE }, parents: [{ sha: PARENT }, { sha: 'e'.repeat(40) }] }
  assertReuse(verdict({ [COMMIT]: merge }))
})

test('no behind_by or no parent: full', () => {
  for (const answer of [{}, { behind_by: null }, { behind_by: '0' }]) {
    assertFull(verdict({ [COMPARE]: answer }), /behind_by is missing/)
  }
  for (const parents of [undefined, [], [{}]]) {
    assertFull(verdict({ [COMMIT]: { tree: { sha: TREE }, parents } }), /parents\[0\]\.sha is missing/)
  }
})

test('every gh call is given 30 seconds', () => {
  const calls = []
  const read = ghReader((file, args, options) => {
    calls.push({ file, args, options })
    return '{}'
  })
  assert.deepEqual(read('repos/o/r'), {})
  assert.equal(calls[0].file, 'gh')
  assert.deepEqual(calls[0].args, ['api', 'repos/o/r'])
  assert.equal(calls[0].options.timeout, 30_000)
  // gh cannot outlive the limit by ignoring the default signal.
  assert.equal(calls[0].options.killSignal, 'SIGKILL')
})

test('a gh call that times out: full', () => {
  const read = ghReader(() => {
    throw Object.assign(new Error('spawnSync gh ETIMEDOUT'), { code: 'ETIMEDOUT' })
  })
  assertFull(reuseVerdict(REPO, SHA, read), /ETIMEDOUT/)
})

test('a green run with a skipped job: full', () => {
  const jobs = [...fullJobs(), job('visual', 'skipped')]
  assertFull(verdict({ [jobsOf(RUN)]: jobList(jobs) }), /job visual is skipped/)
})

test('different tree: full', () => {
  assertFull(verdict({ [HEAD_COMMIT]: { tree: { sha: 'd'.repeat(40) } } }), /tree differs/)
})

test('no pull request: full', () => {
  assertFull(verdict({ [PULLS]: [] }), /0 merged pull requests/)
})

test('two merged pull requests: full', () => {
  assertFull(verdict({ [PULLS]: [pull(), pull()] }), /2 merged pull requests/)
})

test('the pull request was merged as another commit: full', () => {
  assertFull(verdict({ [PULLS]: [pull({ merge_commit_sha: 'e'.repeat(40) })] }), /0 merged pull requests/)
})

test('the pull request went into another branch: full', () => {
  assertFull(verdict({ [PULLS]: [pull({ base: { ref: 'release' } })] }), /0 merged pull requests/)
})

test('no ci run on the head: full', () => {
  assertFull(verdict({ [RUNS]: { workflow_runs: [] } }), /no pull_request run/)
  const foreign = [{ ...run(RUN), head_sha: SHA }, { ...run(RUN + 1), event: 'workflow_dispatch' }]
  assertFull(verdict({ [RUNS]: { workflow_runs: foreign } }), /no pull_request run/)
})

test('more jobs than one page: full', () => {
  assertFull(verdict({ [jobsOf(RUN)]: { total_count: 101, jobs: fullJobs() } }), /4 of 101 jobs/)
  assertFull(verdict({ [jobsOf(RUN)]: jobList([]) }), /0 of 0 jobs/)
})

for (const [call, path] of Object.entries({
  pulls: PULLS,
  commit: COMMIT,
  'head commit': HEAD_COMMIT,
  compare: COMPARE,
  runs: RUNS,
  jobs: jobsOf(RUN),
})) {
  test(`API error: full (${call})`, () => {
    const read = fake(answers())
    const got = reuseVerdict(REPO, SHA, (asked) => {
      if (asked === path) throw new Error(`Command failed: gh api ${asked}\nHTTP 502`)
      return read(asked)
    })
    assertFull(got, /^Command failed: gh api [^\n]*$/)
    assert.ok(got.reason.endsWith(path))
  })
}

test('malformed JSON: full', () => {
  assertFull(reuseVerdict(REPO, SHA, () => JSON.parse('<html>')), /JSON/)
})

test('a field is missing: full', () => {
  assertFull(verdict({ [PULLS]: { message: 'Not Found' } }), /pull request list is missing/)
  assertFull(verdict({ [PULLS]: [pull({ head: {} })] }), /head\.sha is missing/)
  // Two absent trees are equal to each other, which must not read as the same tree.
  assertFull(verdict({ [COMMIT]: {}, [HEAD_COMMIT]: {} }), /tree\.sha is missing/)
  assertFull(verdict({ [HEAD_COMMIT]: { tree: { sha: '' } } }), /tree\.sha is missing/)
  assertFull(verdict({ [RUNS]: {} }), /workflow_runs is missing/)
  assertFull(verdict({ [RUNS]: { workflow_runs: [{ ...run(RUN), id: undefined }] } }), /run id is missing/)
  assertFull(verdict({ [jobsOf(RUN)]: { total_count: 1 } }), /jobs is missing/)
  assertFull(
    verdict({ [jobsOf(RUN)]: jobList([...fullJobs(), { name: 'go' }]) }),
    /job go is undefined/,
  )
})

const printed = (args, read = fake(answers())) => {
  const lines = []
  const code = main(args, read, (line) => lines.push(line))
  return { code, out: lines.join('') }
}

test('the command line exits 0 on reuse and says why in one line', () => {
  const { code, out } = printed([REPO, SHA])
  assert.equal(code, 0)
  assert.match(out, new RegExp(`^ci-tree-reuse: reuse ${SHA}: [^\\n]+\\n$`))
})

test('the command line exits 1 on a full run', () => {
  const { code, out } = printed([REPO, SHA], fake(answers({ [PULLS]: [] })))
  assert.equal(code, 1)
  assert.match(out, new RegExp(`^ci-tree-reuse: full run ${SHA}: [^\\n]+\\n$`))
})

test('no commit argument: full', () => {
  const script = fileURLToPath(new URL('./ci-tree-reuse.mjs', import.meta.url))
  for (const args of [[], [REPO], [REPO, '']]) {
    const got = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' })
    assert.equal(got.status, 1, got.stderr)
    assert.match(got.stdout, /^ci-tree-reuse: full run .*: usage: /)
  }
})

test('release-gate and dependabot-merge skipped: reuse', () => {
  const jobs = [...fullJobs(), job('release-gate', 'skipped'), job('dependabot-merge', 'skipped')]
  assertReuse(verdict({ [jobsOf(RUN)]: jobList(jobs) }))
})

test('a module-only pull request without the webkit-subset leg: full', () => {
  const jobs = [job('go'), job('e2e (planner)'), job('e2e-server')]
  assertFull(verdict({ [jobsOf(RUN)]: jobList(jobs) }), /no green e2e \(webkit-subset\)/)
})

test('a pull request that skipped e2e and visual: full', () => {
  const jobs = [job('go'), job('e2e', 'skipped'), job('visual', 'skipped')]
  assertFull(verdict({ [jobsOf(RUN)]: jobList(jobs) }), /job e2e is skipped/)
})
