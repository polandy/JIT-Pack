/**
 * The release text (`whatsnew.md`) and what of it a person is shown; see dev-docs/whatsnew.md.
 * Imports nothing: `scripts/whatsnew-gate.mjs` loads this file through Node's type stripping.
 */

export interface WhatsNewPoint {
  title: string
  body: string
  place: string
}

export interface WhatsNewSection {
  version: string
  nothingVisible: boolean
  /** Points by language; empty when nothing is visible. */
  points: Record<string, WhatsNewPoint[]>
  /** The lines as written, for comparing a released section with its base. */
  raw: string
}

export interface WhatsNewFile {
  header: { languages: string[]; since: string }
  sections: WhatsNewSection[]
  /** Breaches of the grammar; a file with any is not shown. */
  problems: string[]
}

export interface WhatsNewNotice {
  sections: WhatsNewSection[]
  /**
   * The version to remember, or null to keep what is stored. With sections to
   * show, it is stored once the person closes them or opens the full list.
   */
  store: string | null
}

const MAX_POINTS_PER_SECTION = 5
const MAX_POINT_LENGTH = 160
const NOTICE_SECTIONS = 3
const NOTICE_POINTS = 3

const TITLE_LINE = "# What's new"
/** A version as the headings, `since:` and the release manifest spell it: plain `x.y.z`. */
export const VERSION = /^\d+\.\d+\.\d+$/
const POINT = /^- \*\*([^*]+)\*\* ([^`]+?) `([^`]+)`$/
const NOTHING = /^nothing visible:\s*(.*)$/
const FORBIDDEN: [string, RegExp][] = [
  ['a link', /https?:|www\.|\]\(/],
  ['an issue number', /#\d/],
  ['a bare domain', /[\p{L}\p{N}]\.(?:com|org|net|info|io|app|dev|de|ch|at|eu)(?![\p{L}\p{N}])/iu],
  ['other Markdown', /[*`[\]<]|~~|&#?\w+;/],
  ['other Markdown', /(?<![\p{L}\p{N}_])_+(?=[^\s_]).*?(?<=[^\s_])_+(?![\p{L}\p{N}_])/u],
]

/** Compares two `x.y.z` versions; positive when `a` is the newer. */
export function compareVersions(a: string, b: string): number {
  const [x, y] = [a.split('.'), b.split('.')]
  for (let i = 0; i < 3; i++) {
    const difference = Number(x[i]) - Number(y[i])
    if (difference !== 0) return difference
  }
  return 0
}

function readPoint(line: string, problem: (text: string) => void): WhatsNewPoint | null {
  const match = POINT.exec(line)
  if (!match) {
    problem(`not a point ("- **Title.** Sentence. \`Place\`"): ${line}`)
    return null
  }
  const [, title = '', body = '', place = ''] = match
  if (![title, body, place].every((part) => part.trim())) {
    problem(`a point has a blank title, sentence or place: ${line}`)
  }
  for (const [what, pattern] of FORBIDDEN) {
    if (pattern.test(`${title} ${body} ${place}`)) problem(`a point holds ${what}: ${line}`)
  }
  if (`${title} ${body}`.length > MAX_POINT_LENGTH) {
    problem(`a point is over ${MAX_POINT_LENGTH} characters before the place: ${line}`)
  }
  return { title, body, place }
}

function readSection(
  version: string,
  lines: string[],
  languages: string[],
  problems: string[],
): WhatsNewSection {
  const problem = (text: string) => void problems.push(`${version}: ${text}`)
  const section: WhatsNewSection = {
    version,
    nothingVisible: false,
    points: {},
    raw: lines.join('\n').trimEnd(),
  }
  const content = lines.map((l) => l.trimEnd()).filter(Boolean)
  const nothing = NOTHING.exec(content[0] ?? '')
  if (nothing) {
    section.nothingVisible = true
    if (!nothing[1]) problem('"nothing visible:" needs a reason')
    if (content.length > 1) problem('"nothing visible" is the only line of its section')
    return section
  }
  let points: WhatsNewPoint[] | null = null
  for (const line of content) {
    if (line.startsWith('### ')) {
      const language = line.slice(4)
      if (!languages.includes(language)) problem(`unknown language "${language}"`)
      if (section.points[language]) problem(`language "${language}" appears twice`)
      points = section.points[language] = []
    } else if (!points) {
      problem(`text outside a language block: ${line}`)
    } else {
      const point = readPoint(line, problem)
      if (point) points.push(point)
    }
  }
  const counts = languages.map((language) => {
    const count = section.points[language]?.length ?? 0
    if (count < 1 || count > MAX_POINTS_PER_SECTION) {
      problem(`"${language}" needs 1 to ${MAX_POINTS_PER_SECTION} points, has ${count}`)
    }
    return count
  })
  if (new Set(counts).size > 1) problem('the languages need the same number of points')
  return section
}

export function parseWhatsNew(text: string): WhatsNewFile {
  const problems: string[] = []
  const [title, ...lines] = text.replace(/\r/g, '').split('\n')
  if (title !== TITLE_LINE) problems.push(`the first line is "${TITLE_LINE}"`)

  const header = { languages: [] as string[], since: '' }
  const blocks: { version: string; lines: string[] }[] = []
  let sinceSeen = false
  for (const line of lines) {
    const block = blocks.at(-1)
    if (line.startsWith('## ')) {
      const version = line.slice(3).trim()
      if (!VERSION.test(version)) problems.push(`not a version heading: ${line}`)
      blocks.push({ version, lines: [] })
    } else if (block) {
      block.lines.push(line)
    } else if (line.startsWith('languages: ')) {
      header.languages = line
        .slice('languages: '.length)
        .split(',')
        .map((l) => l.trim())
    } else if (line.startsWith('since: ')) {
      if (sinceSeen) problems.push('the header has two "since:" lines')
      sinceSeen = true
      header.since = line.slice('since: '.length).trim()
    } else if (line.trim()) {
      problems.push(`unknown header line: ${line}`)
    }
  }
  if (!header.languages.length) problems.push('the header needs "languages:"')
  if (!VERSION.test(header.since)) problems.push('the header needs "since: <version>"')

  const sections = blocks.map((b) => readSection(b.version, b.lines, header.languages, problems))
  return { header, sections, problems }
}

/** `0.5.0` out of `v0.5.0-3-gabc1234-dirty`, or null for a build without a version. */
function releaseOf(version: string | null): string | null {
  return /^v?(\d+\.\d+\.\d+)/.exec(version ?? '')?.[1] ?? null
}

/** What to show a person who last saw `seen` and now runs `running`. */
export function whatsNewNotice(
  file: WhatsNewFile,
  running: string,
  seen: string | null,
): WhatsNewNotice {
  const current = releaseOf(running)
  const last = releaseOf(seen)
  if (!current || file.problems.length) return { sections: [], store: null }
  if (!last) return { sections: [], store: current }
  if (compareVersions(last, current) >= 0) return { sections: [], store: null }
  const sections = file.sections
    .filter(
      (s) =>
        !s.nothingVisible &&
        compareVersions(s.version, last) > 0 &&
        compareVersions(s.version, current) <= 0,
    )
    .sort((a, b) => compareVersions(b.version, a.version))
    .slice(0, NOTICE_SECTIONS)
    .map((s) => ({
      ...s,
      points: Object.fromEntries(
        Object.entries(s.points).map(([language, p]) => [language, p.slice(0, NOTICE_POINTS)]),
      ),
    }))
  return { sections, store: current }
}

/** Every released section with points, newest first: the list behind the version number. */
export function whatsNewHistory(file: WhatsNewFile, running: string): WhatsNewSection[] {
  const current = releaseOf(running)
  if (!current || file.problems.length) return []
  return file.sections
    .filter((s) => !s.nothingVisible && compareVersions(s.version, current) <= 0)
    .sort((a, b) => compareVersions(b.version, a.version))
}
