import { describe, expect, it } from 'vitest'

import { compareVersions, parseWhatsNew, whatsNewHistory, whatsNewNotice } from '../whatsNew'

const point = (title: string) => `- **${title}.** A sentence about it. \`Trips > a trip\``

const section = (version: string, ...titles: string[]) =>
  [
    `## ${version}`,
    '### de',
    ...titles.map((t) => point(`${t} de`)),
    '### en',
    ...titles.map((t) => point(t)),
    '',
  ].join('\n')

const quiet = (version: string) => `## ${version}\nnothing visible: server clean-up only\n`

const file = (...sections: string[]) =>
  parseWhatsNew(["# What's new", 'languages: de, en', 'since: 0.1.0', '', ...sections].join('\n'))

const versions = (notice: ReturnType<typeof whatsNewNotice>) =>
  notice.sections.map((s) => s.version)

describe('parseWhatsNew', () => {
  it('reads the header, sections, languages and points', () => {
    const { header, sections, problems } = file(section('0.2.0', 'One'), quiet('0.1.0'))
    expect(problems).toEqual([])
    expect(header).toEqual({ languages: ['de', 'en'], since: '0.1.0' })
    expect(sections.map((s) => [s.version, s.nothingVisible])).toEqual([
      ['0.2.0', false],
      ['0.1.0', true],
    ])
    expect(sections[0]?.points.en).toEqual([
      { title: 'One.', body: 'A sentence about it.', place: 'Trips > a trip' },
    ])
  })

  it('reads a file with a header and no section', () => {
    expect(file().problems).toEqual([])
  })

  const inEnglish = (line: string) =>
    file(['## 0.2.0', '### de', point('Eins'), '### en', line, ''].join('\n')).problems

  it.each([
    ['title', '- **  ** A sentence. `Trips`'],
    ['sentence', '- **Title.**    `Trips`'],
    ['place', '- **Title.** A sentence. `  `'],
  ])('refuses a blank %s', (_, line) => {
    expect(inEnglish(line).join()).toContain('blank')
  })

  it('refuses a second "since:" line', () => {
    const { problems } = parseWhatsNew(
      ["# What's new", 'languages: de, en', 'since: 0.9.0', 'since: 0.1.0'].join('\n'),
    )
    expect(problems.join()).toContain('two "since:"')

    const blankFirst = ["# What's new", 'languages: de, en', 'since: ', 'since: 0.1.0'].join('\n')
    expect(parseWhatsNew(blankFirst).problems.join()).toContain('two "since:"')
  })

  it.each([
    ['underscore emphasis', 'It is _really_ faster.'],
    ['underscore bold', 'It is __really__ faster.'],
    ['strikethrough', 'It is ~~slower~~ faster.'],
    ['a named entity', 'Bags&nbsp;stay.'],
    ['a numeric entity', 'Bags&#x26;cases.'],
    ['a bare domain', 'Read more on example.com today.'],
    ['a bare domain ending in a digit', 'Read more on web24.de today.'],
  ])('refuses %s', (_, body) => {
    expect(inEnglish(`- **Title.** ${body} \`Trips\``)).not.toEqual([])
  })

  it.each([
    'Name a file my_list_2 and keep it.',
    'Takes ~5 minutes for bags & cases; nothing else.',
    'Pack e.g. Towels, z.B. Hats, by 3. May.',
  ])('accepts normal text: %s', (body) => {
    expect(inEnglish(`- **Title.** ${body} \`Trips\``)).toEqual([])
  })

  it('orders versions by number, not by spelling', () => {
    expect(compareVersions('0.10.0', '0.9.9')).toBeGreaterThan(0)
  })
})

describe('whatsNewNotice (dev-docs/whatsnew.md, what the app does)', () => {
  const released = file(
    section('0.6.0', 'Six'),
    section('0.5.0', 'Five'),
    quiet('0.4.0'),
    section('0.3.0', 'Three'),
    section('0.2.0', 'Two'),
  )

  it('shows nothing on first use and stores the running version', () => {
    expect(whatsNewNotice(released, '0.5.0', null)).toEqual({ sections: [], store: '0.5.0' })
  })

  it('shows the newer sections up to the running version, newest first', () => {
    const notice = whatsNewNotice(released, '0.5.0', '0.2.0')
    expect(versions(notice)).toEqual(['0.5.0', '0.3.0'])
    expect(notice.store).toBe('0.5.0')
  })

  it('shows at most three versions of those skipped', () => {
    expect(versions(whatsNewNotice(released, '0.6.0', '0.1.0'))).toEqual([
      '0.6.0',
      '0.5.0',
      '0.3.0',
    ])
  })

  it('shows at most three points per version and language', () => {
    const many = file(section('0.2.0', 'A', 'B', 'C', 'D', 'E'))
    const [shown] = whatsNewNotice(many, '0.2.0', '0.1.0').sections
    expect(shown?.points.de).toHaveLength(3)
    expect(shown?.points.en?.map((p) => p.title)).toEqual(['A.', 'B.', 'C.'])
  })

  it.each(['0.5.0', '0.6.0'])(
    'keeps what was seen when %s is not older than the running version',
    (seen) => {
      expect(whatsNewNotice(released, '0.5.0', seen)).toEqual({ sections: [], store: null })
    },
  )

  it('shows nothing twice after a rollback and the update again', () => {
    expect(whatsNewNotice(released, '0.3.0', '0.5.0').store).toBeNull()
    expect(whatsNewNotice(released, '0.5.0', '0.5.0').sections).toEqual([])
  })

  it.each([
    ['is marked nothing visible', '0.4.0', '0.3.0'],
    ['has no section', '0.6.1', '0.6.0'],
  ])('shows nothing but moves on when the running version %s', (_, running, seen) => {
    expect(whatsNewNotice(released, running, seen)).toEqual({ sections: [], store: running })
  })

  it('ignores sections above the running version', () => {
    expect(versions(whatsNewNotice(released, '0.2.0', '0.1.0'))).toEqual(['0.2.0'])
  })

  it('reads the version a build describes itself with', () => {
    expect(whatsNewNotice(released, 'v0.5.0-3-gabc1234-dirty', '0.3.0').store).toBe('0.5.0')
  })

  it('shows and stores nothing for a build without a version', () => {
    expect(whatsNewNotice(released, 'dev', '0.3.0')).toEqual({ sections: [], store: null })
  })

  it('shows and stores nothing when the file cannot be read', () => {
    const broken = file('## 0.2.0\n### de\nfree text\n')
    expect(broken.problems).not.toEqual([])
    expect(whatsNewNotice(broken, '0.2.0', '0.1.0')).toEqual({ sections: [], store: null })
  })
})

describe('whatsNewHistory (G-25)', () => {
  const all = file(
    section('0.5.0', 'Pending'),
    section('0.4.0', 'A', 'B', 'C', 'D'),
    quiet('0.3.0'),
    section('0.2.0', 'E'),
  )

  it('lists every version with points up to the running one, newest first and uncut', () => {
    const history = whatsNewHistory(all, 'v0.4.0')
    expect(history.map((s) => [s.version, s.points.en?.length])).toEqual([
      ['0.4.0', 4],
      ['0.2.0', 1],
    ])
  })

  it('is empty for a build without a version and for a file it cannot read', () => {
    expect(whatsNewHistory(all, 'dev')).toEqual([])
    expect(whatsNewHistory(parseWhatsNew('# Something else'), 'v0.4.0')).toEqual([])
  })
})
