/**
 * Holds `whatsnew.md` to the rules R1 to R5 of dev-docs/whatsnew.md, so that a
 * release with features cannot go out without its text and a released text
 * stays as it was.
 *
 * R1 to R4 read only the tree. R5 compares with `--base <ref>`, at the merge
 * base with HEAD. The grammar is the app's own parser. Node built-ins only.
 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { compareVersions, parseWhatsNew, VERSION } from '../client/src/domain/whatsNew.ts'

const FILE = 'whatsnew.md'
const MANIFEST = '.release-please-manifest.json'
const LANGUAGES = 'de, en'
const KEPT_SECTIONS = 20
const HINT = 'see dev-docs/whatsnew.md and run `/whatsnew release` or `/whatsnew feature`'

/** The text of one version's section in the changelog, or null. */
function changelogSection(changelog, version) {
  const parts = changelog.split(/^(?=#{2,3} \[?\d+\.\d+\.\d+)/m)
  return parts.find((p) => /^#+ \[?([\d.]+)/.exec(p)?.[1] === version) ?? null
}

function frozen({ header, sections }, base) {
  const problems = []
  const released = (s) => compareVersions(s.version, base.manifestVersion) <= 0
  const was = parseWhatsNew(base.text)
  const before = was.sections.filter(released)
  let kept = false
  // Oldest first: once one is still there, no newer one may be gone.
  for (const old of [...before].sort((a, b) => compareVersions(a.version, b.version))) {
    const now = sections.find((s) => s.version === old.version)
    if (!now && (kept || sections.length < KEPT_SECTIONS)) {
      problems.push(`${old.version}: a released section was deleted; only the oldest may go, and ${KEPT_SECTIONS} stay`)
    }
    if (now && now.raw !== old.raw) problems.push(`${old.version}: a released section was changed`)
    kept ||= Boolean(now)
  }
  for (const s of sections.filter(released)) {
    if (!before.some((old) => old.version === s.version)) {
      problems.push(`${s.version}: a section was added for an already released version`)
    }
  }
  if (compareVersions(header.since || '0.0.0', was.header.since || '0.0.0') > 0) {
    problems.push(`${header.since}: "since:" was raised, which would excuse releases that owe a section`)
  }
  return problems
}

/** Every breach, as one message each; `base` is `{ text, manifestVersion }` or absent. */
export function checkWhatsNew({ text, manifestVersion, changelog, base }) {
  // `compareVersions` yields NaN for anything else, which would switch R2 to R5 off.
  const unreadable = [
    ['', manifestVersion],
    ...(base ? [['base ', base.manifestVersion]] : []),
  ].filter(([, v]) => !VERSION.test(v))
  if (unreadable.length) {
    return unreadable.map(([at, v]) => `${at}${MANIFEST}: "${v}" is not a plain x.y.z version (${HINT})`)
  }

  const { header, sections, problems } = parseWhatsNew(text)
  if (header.languages.join(', ') !== LANGUAGES) problems.push(`the header needs "languages: ${LANGUAGES}"`)

  sections.forEach((s, i) => {
    if (i > 0 && compareVersions(sections[i - 1].version, s.version) <= 0) {
      problems.push(`${s.version}: sections go newest first, each version once`)
    }
  })
  const pending = sections.filter((s) => compareVersions(s.version, manifestVersion) > 0)
  for (const s of pending.slice(1)) {
    problems.push(`${s.version}: only one section may be above the released version ${manifestVersion}`)
  }

  for (const s of sections) {
    if (!pending.includes(s) && changelogSection(changelog, s.version) === null) {
      problems.push(`${s.version}: CHANGELOG.md has no such released version`)
    }
  }

  const release = changelogSection(changelog, manifestVersion)
  if (release === null) problems.push(`CHANGELOG.md has no section for the released version ${manifestVersion}`)
  const owed =
    compareVersions(manifestVersion, header.since || manifestVersion) >= 0 &&
    /^### Features$/m.test(release ?? '')
  if (owed && !sections.some((s) => s.version === manifestVersion)) {
    problems.push(`${manifestVersion}: the release has Features and ${FILE} has no section for it`)
  }

  if (base) problems.push(...frozen({ header, sections }, base))
  return problems.map((p) => `${p} (${HINT})`)
}

function main(args) {
  // Run from the repository root (`make ci`) or from `client/`.
  const root = resolve(process.cwd().endsWith('client') ? '..' : '.')
  const read = (name) => readFileSync(resolve(root, name), 'utf8')
  const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: 'pipe' }).trim()
  const version = (manifest) => JSON.parse(manifest)['.']

  const withBase = args.length === 2 && args[0] === '--base'
  if (args.length && !withBase) {
    console.error(`whatsnew-gate: unknown argument: ${args.join(' ')} (only "--base <ref>")`)
    process.exit(1)
  }

  let base
  if (withBase) {
    const commit = git('merge-base', args[1], 'HEAD')
    // A base from before this file existed has no released text to protect.
    if (git('ls-tree', '--name-only', commit, '--', FILE)) {
      base = {
        text: git('show', `${commit}:${FILE}`),
        manifestVersion: version(git('show', `${commit}:${MANIFEST}`)),
      }
    }
  }

  const problems = checkWhatsNew({
    text: read(FILE),
    manifestVersion: version(read(MANIFEST)),
    changelog: read('CHANGELOG.md'),
    base,
  })
  if (problems.length) {
    console.error(`whatsnew-gate: ${problems.length} problem(s)\n\n  ${problems.join('\n  ')}`)
    process.exit(1)
  }
  console.log('whatsnew-gate: ok')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2))
