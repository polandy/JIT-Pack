// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'

import { loadSeenVersion, storeSeenVersion } from '@/local/whatsNewSeen'
import { setLocale } from '@/i18n'
import { createWhatsNew, isQuietFrame, pointsOf, shortVersion } from '../whatsNew'

const section = (version: string) =>
  `## ${version}\n### de\n- **Neu.** Ein Satz. \`überall\`\n### en\n- **New.** A sentence. \`everywhere\`\n`

const text = ["# What's new", 'languages: de, en', 'since: 0.1.0', '']
  .concat(['0.5.0', '0.4.0', '0.3.0'].map(section))
  .join('\n')

const running = (version: string, account: () => string | null = () => null) =>
  createWhatsNew({ version, whatsNew: text }, account)

const versions = (whatsNew: ReturnType<typeof running>) =>
  whatsNew.news.value?.sections.map((s) => s.version) ?? null

describe('createWhatsNew (G-25)', () => {
  beforeEach(() => localStorage.clear())

  it('says nothing on first use and stores the running version', () => {
    const whatsNew = running('v0.4.0')
    whatsNew.judge()
    expect(versions(whatsNew)).toBeNull()
    expect(loadSeenVersion(null)).toBe('0.4.0')
  })

  it('keeps the news until it is answered, and stores the version only then', () => {
    storeSeenVersion(null, '0.3.0')
    const whatsNew = running('v0.5.0')
    whatsNew.judge()
    expect(versions(whatsNew)).toEqual(['0.5.0', '0.4.0'])
    expect(whatsNew.news.value?.since).toBe('0.3.0')
    expect(loadSeenVersion(null)).toBe('0.3.0')

    whatsNew.answer()
    expect(versions(whatsNew)).toBeNull()
    expect(loadSeenVersion(null)).toBe('0.5.0')
    whatsNew.judge()
    expect(versions(whatsNew)).toBeNull()
  })

  it('says nothing after a rollback, and nothing twice once updated again', () => {
    storeSeenVersion(null, '0.5.0')
    const back = running('v0.4.0')
    back.judge()
    back.answer()
    expect(versions(back)).toBeNull()
    expect(loadSeenVersion(null)).toBe('0.5.0')

    const again = running('v0.5.0')
    again.judge()
    expect(versions(again)).toBeNull()
  })

  it('judges again for the account a login brings, and drops the signed-out entry', () => {
    storeSeenVersion('alice', '0.4.0')
    let account: string | null = null
    const whatsNew = running('v0.5.0', () => account)
    whatsNew.judge()
    expect(versions(whatsNew)).toBeNull()

    account = 'alice'
    whatsNew.judge()
    expect(versions(whatsNew)).toEqual(['0.5.0'])
    expect(loadSeenVersion(null)).toBeNull()
    whatsNew.answer()
    expect(loadSeenVersion('alice')).toBe('0.5.0')
  })

  it('shows and stores nothing without a version, a release or a readable text', () => {
    storeSeenVersion(null, '0.3.0')
    for (const release of [
      null,
      { version: 'dev', whatsNew: text },
      { version: 'v0.5.0', whatsNew: 'not the file' },
    ]) {
      const whatsNew = createWhatsNew(release, () => null)
      whatsNew.judge()
      whatsNew.answer()
      expect(versions(whatsNew)).toBeNull()
      expect(whatsNew.history).toEqual([])
    }
    expect(loadSeenVersion(null)).toBe('0.3.0')
  })
})

describe('pointsOf (G-25)', () => {
  it('reads the points in the app’s language', async () => {
    const [newest] = running('v0.5.0').history
    await setLocale('de')
    expect(pointsOf(newest!).map((p) => p.title)).toEqual(['Neu.'])
    await setLocale('en')
    expect(pointsOf(newest!).map((p) => p.title)).toEqual(['New.'])
  })
})

describe('isQuietFrame (G-25)', () => {
  const none = { migration: false, update: false, unreachable: false }

  it('leaves room for the news where no banner is up', () => {
    expect(isQuietFrame(none)).toBe(true)
  })

  it.each(['migration', 'update', 'unreachable'] as const)('yields to the %s banner', (banner) => {
    expect(isQuietFrame({ ...none, [banner]: true })).toBe(false)
  })
})

describe('shortVersion', () => {
  it('leaves out a zero patch only', () => {
    expect(shortVersion('0.36.0')).toBe('0.36')
    expect(shortVersion('0.36.1')).toBe('0.36.1')
    expect(shortVersion('0.10.10')).toBe('0.10.10')
  })
})
