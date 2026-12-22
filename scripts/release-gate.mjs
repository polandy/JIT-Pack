/**
 * Refuses a release while main has no green full CI run.
 *
 * release.yml and docker.yml depend on no check, and the release commit itself
 * changes no app input, so its own run skips the e2e legs. A green parent run
 * proves as little for the same reason: the walk goes back to the last run that
 * executed them.
 *
 * Usage: `node scripts/release-gate.mjs <base sha>`, with `GITHUB_REPOSITORY`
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
 * @param {Array<{ sha: string, run: null | { conclusion: string, e2eRan: boolean } }>} commits
 *   main's first-parent commits, newest first, at most COMMIT_LIMIT; `run` is
 *   null while there is no finished push run of CI for the commit
 * @returns {{ ok: boolean, sha?: string, reason?: string }}
 */
export function decide(commits) {
  for (const { sha, run } of commits) {
    if (!run) return { ok: false, sha, reason: 'no finished CI run on main' }
    if (run.conclusion !== 'success') return { ok: false, sha, reason: `CI run ended in ${run.conclusion}` }
    if (run.e2eRan) return { ok: true, sha }
  }
  return { ok: false, reason: `no full run in the last ${COMMIT_LIMIT} commits` }
}

const gh = (path) => JSON.parse(execFileSync('gh', ['api', path], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }))

/** The finished push run of CI for one commit, or null. */
function runOf(repo, sha) {
  const { workflow_runs: runs } = gh(`repos/${repo}/actions/runs?head_sha=${sha}&event=push`)
  const run = runs.find((r) => r.path === CI_WORKFLOW)
  if (run?.status !== 'completed') return null
  // Only a green run is asked for its jobs: any other verdict is already final.
  const e2eRan =
    run.conclusion === 'success' &&
    gh(`repos/${repo}/actions/runs/${run.id}/jobs?per_page=100`).jobs.some(
      (job) => job.name === FULL_RUN_JOB && job.conclusion === 'success',
    )
  return { conclusion: run.conclusion, e2eRan }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [base] = process.argv.slice(2)
  const repo = process.env.GITHUB_REPOSITORY
  if (!base || !repo) throw new Error('usage: GITHUB_REPOSITORY=<owner/name> release-gate.mjs <base sha>')
  // main's history is linear (branch protection), so this list is its first-parent line.
  const commits = []
  let verdict
  for (const { sha } of gh(`repos/${repo}/commits?sha=${base}&per_page=${COMMIT_LIMIT}`)) {
    commits.push({ sha, run: runOf(repo, sha) })
    verdict = decide(commits)
    // Stop at the first commit that settles it rather than asking about all of them.
    if (verdict.ok || verdict.sha) break
  }
  verdict ??= decide(commits)
  const { ok, sha = base, reason = 'full run green' } = verdict
  process.stdout.write(`release-gate: ${ok ? 'ok' : 'refused'} ${sha}: ${reason}\n`)
  process.exit(ok ? 0 : 1)
}
