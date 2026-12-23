/**
 * Decides whether a push to main may reuse its pull request's run.
 *
 * The rule: the commit is the merge of exactly one pull request into main, its
 * git tree is the tree of that pull request's head, the head contains the
 * commit's parent, and the newest `pull_request` run of CI on that head is green
 * and ran the whole pull-request matrix. Anything else, including any doubt, is
 * a full run.
 *
 * The parent is asked for because, without required up-to-date branches, a pull
 * request run may have tested a base that main no longer held.
 *
 * The run and its jobs are read rather than a list of check names, so a new job
 * or shard is covered without an edit here; two jobs (release-gate,
 * dependabot-merge) may be skipped.
 *
 * Usage: `node scripts/ci-tree-reuse.mjs <owner/repo> <commit>`, the commit as a
 * full sha, with a token for `gh`. Prints one line and exits 0 on reuse, 1 on a
 * full run. Node built-ins only, so that it runs on the bare runner.
 */
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

/** The workflow whose pull request run counts. */
const CI_WORKFLOW_FILE = 'ci.yml'

/** The branch whose pushes may reuse a run. */
const BASE_BRANCH = 'main'

/** The event whose run proves a tree. */
const PROVING_EVENT = 'pull_request'

/** These run on the release pull request and on Dependabot's alone. */
const SKIPPABLE_JOBS = new Set(['release-gate', 'dependabot-merge'])

/** Only a pull request that ran the whole pull-request matrix has this job (e2e-matrix.mjs). */
const MARKER_JOB = 'e2e (webkit-subset)'

/** The one page read; a run with more jobs than this is a full run. */
const PAGE_SIZE = 100

/** How long one `gh` call may take; six of them fit inside the calling job's limit. */
const GH_TIMEOUT_MS = 30_000

const full = (reason) => ({ reuse: false, reason })

/** `value` if the answer carries it, else a throw that ends in a full run. */
function required(value, name, isValid = (v) => typeof v === 'string' && v !== '') {
  if (!isValid(value)) throw new Error(`${name} is missing`)
  return value
}

const list = (value, name) => required(value, name, Array.isArray)

function decide(repo, sha, read) {
  const pulls = list(read(`repos/${repo}/commits/${sha}/pulls?per_page=${PAGE_SIZE}`), 'pull request list')
  const merged = pulls.filter((p) => p.merged_at && p.merge_commit_sha === sha && p.base?.ref === BASE_BRANCH)
  if (merged.length !== 1) return full(`${merged.length} merged pull requests into ${BASE_BRANCH} made this commit`)

  const head = required(merged[0].head?.sha, 'head.sha')
  const commitOf = (commit) => read(`repos/${repo}/git/commits/${commit}`)
  const treeOf = (commit) => required(commit.tree?.sha, 'tree.sha')
  const merge = commitOf(sha)
  if (treeOf(merge) !== treeOf(commitOf(head))) return full(`tree differs from the pull request head ${head}`)

  const parent = required(merge.parents?.[0]?.sha, 'parents[0].sha')
  const behind = required(read(`repos/${repo}/compare/${parent}...${head}`).behind_by, 'behind_by', Number.isInteger)
  if (behind !== 0) return full(`head ${head} lacks ${behind} commits of the merge's parent ${parent}`)

  const answer = read(
    `repos/${repo}/actions/workflows/${CI_WORKFLOW_FILE}/runs?head_sha=${head}&event=${PROVING_EVENT}&per_page=${PAGE_SIZE}`,
  )
  const runs = list(answer.workflow_runs, 'workflow_runs').filter(
    (r) => r.head_sha === head && r.event === PROVING_EVENT,
  )
  if (runs.length === 0) return full(`no ${PROVING_EVENT} run of ${CI_WORKFLOW_FILE} on ${head}`)
  for (const r of runs) required(r.id, 'run id', Number.isInteger)
  const run = runs.reduce((newest, r) => (r.id > newest.id ? r : newest))
  if (run.status !== 'completed' || run.conclusion !== 'success') {
    const state = run.status === 'completed' ? `completed/${run.conclusion}` : run.status
    return full(`newest run ${run.id} is ${state}`)
  }

  const page = read(`repos/${repo}/actions/runs/${run.id}/jobs?filter=latest&per_page=${PAGE_SIZE}`)
  const jobs = list(page.jobs, 'jobs')
  if (jobs.length === 0 || page.total_count !== jobs.length) {
    return full(`run ${run.id}: received ${jobs.length} of ${page.total_count} jobs`)
  }
  const unproven = jobs.find(
    (j) => j.conclusion !== 'success' && !(j.conclusion === 'skipped' && SKIPPABLE_JOBS.has(j.name)),
  )
  if (unproven) return full(`run ${run.id}: job ${unproven.name} is ${unproven.conclusion}`)
  if (!jobs.some((j) => j.name === MARKER_JOB && j.conclusion === 'success')) {
    return full(`run ${run.id} has no green ${MARKER_JOB}: not the whole pull-request matrix`)
  }
  return { reuse: true, reason: `run ${run.id} proved the same tree on ${head}` }
}

/**
 * The verdict for one commit of main. `read` returns the parsed JSON of one
 * GitHub REST path or throws. No waiting and no retry: a failure is a full run.
 *
 * @param {string} repo `owner/name`
 * @param {string} sha the full commit sha
 * @param {(path: string) => any} read
 * @returns {{ reuse: boolean, reason: string }}
 */
export function reuseVerdict(repo, sha, read) {
  try {
    return decide(repo, sha, read)
  } catch (error) {
    // The first line alone: gh appends its stderr, and the verdict is one line.
    return full(String(error?.message ?? error).split('\n')[0])
  }
}

/** A `read` over `gh api`; a call past the limit throws. */
export const ghReader =
  (exec = execFileSync) =>
  (path) =>
    JSON.parse(
      exec('gh', ['api', path], {
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
        timeout: GH_TIMEOUT_MS,
        killSignal: 'SIGKILL',
      }),
    )

/** Prints the verdict and returns the exit code: 0 is reuse. */
export function main([repo, sha], read, print) {
  const { reuse, reason } =
    repo && sha ? reuseVerdict(repo, sha, read) : full('usage: ci-tree-reuse.mjs <owner/repo> <commit>')
  print(`ci-tree-reuse: ${reuse ? 'reuse' : 'full run'} ${sha || '(no commit)'}: ${reason}\n`)
  return reuse ? 0 : 1
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // Not process.exit(): it can cut a piped line off.
  process.exitCode = main(process.argv.slice(2), ghReader(), (line) => process.stdout.write(line))
}
