/**
 * Refuses a release while main has no green full CI run.
 *
 * release.yml and docker.yml depend on no check, and the release commit itself
 * changes no app input, so its own run skips the e2e legs. A green parent run
 * proves as little for the same reason: the walk goes back to the last run that
 * executed them. It starts at the branch's current tip, so a re-run sees what
 * has landed since.
 *
 * Usage: `node scripts/release-gate.mjs <base branch>`, with `GITHUB_REPOSITORY`
 * and a token for `gh`. Prints one line and exits 1 when refused. Node
 * built-ins only: the `release-gate` job runs it on the bare runner.
 */
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

/** How far back the walk looks for a full run. */
export const COMMIT_LIMIT = 20

/** The workflow whose push runs count. */
const CI_WORKFLOW = '.github/workflows/ci.yml'

/** A job only a full run has: a pull request never shards WebKit (ADR-091). */
const FULL_RUN_JOB = 'e2e (webkit-1)'

/**
 * @param {Array<{ sha: string, run: null | { conclusion: string | null, e2eRan: boolean } }>} commits
 *   main's first-parent commits, newest first, at most COMMIT_LIMIT; `run` is
 *   null without a push run of CI, its `conclusion` null while it is unfinished
 * @returns {{ ok: boolean, sha?: string, reason?: string }}
 */
export function decide(commits) {
  for (const { sha, run } of commits) {
    // Told apart because only an unfinished run can be waited for.
    if (!run) return { ok: false, sha, reason: 'no CI run on main: only a newer full run on main clears it' }
    if (!run.conclusion) return { ok: false, sha, reason: 'CI run not finished: re-run this job once it has' }
    if (run.conclusion !== 'success') return { ok: false, sha, reason: `CI run ended in ${run.conclusion}` }
    if (run.e2eRan) return { ok: true, sha }
  }
  return { ok: false, reason: `no full run in the last ${COMMIT_LIMIT} commits` }
}

const gh = (path) => JSON.parse(execFileSync('gh', ['api', path], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }))

/** The push run of CI for one commit, or null; `api` answers a GitHub REST path. */
export function runOf(api, repo, sha) {
  const { workflow_runs: runs } = api(`repos/${repo}/actions/runs?head_sha=${sha}&event=push`)
  const run = runs.find((r) => r.path === CI_WORKFLOW)
  if (!run) return null
  const conclusion = run.status === 'completed' ? run.conclusion : null
  // Only a green run is asked for its jobs: any other verdict is already final.
  const e2eRan =
    conclusion === 'success' &&
    api(`repos/${repo}/actions/runs/${run.id}/jobs?per_page=100`).jobs.some(
      (job) => job.name === FULL_RUN_JOB && job.conclusion === 'success',
    )
  return { conclusion, e2eRan }
}

/** The verdict for a branch, always naming a sha: the one that settled it, else the tip. */
export function walk(api, repo, branch) {
  // main's history is linear (branch protection), so this list is its first-parent line.
  const list = api(`repos/${repo}/commits?sha=${encodeURIComponent(branch)}&per_page=${COMMIT_LIMIT}`)
  const commits = []
  for (const { sha } of list) {
    commits.push({ sha, run: runOf(api, repo, sha) })
    const verdict = decide(commits)
    // Stop at the first commit that settles it rather than asking about all of them.
    if (verdict.ok || verdict.sha) return verdict
  }
  return { sha: list[0]?.sha, ...decide(commits) }
}

/** Prints the verdict and returns the exit code. */
export function main([branch], { GITHUB_REPOSITORY: repo }, api, print) {
  if (!branch || !repo) throw new Error('usage: GITHUB_REPOSITORY=<owner/name> release-gate.mjs <base branch>')
  const { ok, sha, reason = 'full run green' } = walk(api, repo, branch)
  print(`release-gate: ${ok ? 'ok' : 'refused'} ${sha}: ${reason}\n`)
  return ok ? 0 : 1
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2), process.env, gh, (line) => process.stdout.write(line)))
}
