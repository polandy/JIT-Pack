// @vitest-environment jsdom
/**
 * Internationalization (NFR-4.12): English is the primary/default locale,
 * German is fully supported. The choice is device-local (same localStorage
 * pattern as the theme, FR-21.3) and falls back to the browser locale only
 * when nothing is persisted. Date/number formatting is delegated to Intl.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'

import { pinDeviceTimeZone } from '@/__tests__/deviceRegion'

import { de } from '../messages/de'
import { DE_PARTS } from '../de'
import {
  EN_PARTS,
  LOCALE_STORAGE_KEY,
  type Locale,
  currentLocale,
  formatDate,
  formatNumber,
  initLocale,
  regionalLocale,
  resolveLocale,
  setLocale,
  t,
} from '../index'

/** Every part in both languages, for the checks that hold per part. */
const CATALOGUE_PARTS = {
  kernel: { en: EN_PARTS.kernel, de: DE_PARTS.kernel },
  planner: { en: EN_PARTS.planner, de: DE_PARTS.planner },
  shopping: { en: EN_PARTS.shopping, de: DE_PARTS.shopping },
  meals: { en: EN_PARTS.meals, de: DE_PARTS.meals },
}

function stubNavigatorLanguages(languages: string[]): void {
  vi.stubGlobal('navigator', { ...globalThis.navigator, languages })
}

beforeEach(() => {
  // jsdom supplies the real Storage; stubbing it here would mean asserting
  // against the stub instead of against the API the code actually writes to.
  localStorage.clear()
  stubNavigatorLanguages(['en-GB'])
  setLocale('en')
})

describe('resolveLocale', () => {
  const cases: {
    name: string
    raw: string | null
    languages: string[]
    want: Locale
  }[] = [
    { name: 'persisted German wins', raw: 'de', languages: ['en-GB'], want: 'de' },
    {
      name: 'persisted English wins over a German browser',
      raw: 'en',
      languages: ['de-CH'],
      want: 'en',
    },
    {
      name: 'nothing persisted + German browser → German',
      raw: null,
      languages: ['de-CH', 'de'],
      want: 'de',
    },
    {
      name: 'nothing persisted + other browser locale → English default',
      raw: null,
      languages: ['fr-FR'],
      want: 'en',
    },
    {
      name: 'nothing persisted + no browser hint → English default',
      raw: null,
      languages: [],
      want: 'en',
    },
    {
      name: 'unsupported persisted value → browser hint',
      raw: 'fr',
      languages: ['de'],
      want: 'de',
    },
  ]

  it.each(cases)('$name', ({ raw, languages, want }) => {
    stubNavigatorLanguages(languages)
    expect(resolveLocale(raw)).toBe(want)
  })
})

describe('t', () => {
  it('returns the English message by default', () => {
    expect(t('common.cancel')).toBe('Cancel')
  })

  it('returns the German message once German is active', () => {
    setLocale('de')
    expect(t('common.cancel')).toBe('Abbrechen')
  })

  it('interpolates named parameters', () => {
    expect(t('tasks.dueInDays', { n: 2 })).toContain('2')
  })

  it('picks the singular form for n === 1 (one | other)', () => {
    expect(t('packing.clusterScope', { n: 1 })).toBe('1 row')
  })

  it('picks the plural form for n !== 1', () => {
    expect(t('packing.clusterScope', { n: 4 })).toBe('4 rows')
  })

  it('uses the plural form for zero, matching English usage', () => {
    expect(t('packing.clusterScope', { n: 0 })).toBe('0 rows')
  })

  it('pluralizes German independently of English', () => {
    setLocale('de')
    expect(t('packing.clusterScope', { n: 1 })).toBe('1 Zeile')
    expect(t('packing.clusterScope', { n: 4 })).toBe('4 Zeilen')
  })

  /**
   * FR-25.2's word, in the language whose grammar declines it. The M4 reveal
   * bar counts rows that are done — packed and deliberately skipped alike —
   * and English gets away with one form where German needs two. The e2e suite
   * runs in English, so this is the only place the German pair is read.
   */
  it('declines the M4 reveal bar’s word with the count it carries', () => {
    setLocale('de')
    expect(t('packing.showDone', { n: 1 })).toBe('1 Erledigtes anzeigen')
    expect(t('packing.showDone', { n: 3 })).toBe('3 Erledigte anzeigen')
    expect(t('packing.hideDone', { n: 3 })).toBe('3 Erledigte ausblenden')
  })

  it('returns the key itself for an unknown key, so the UI never renders blank', () => {
    // @ts-expect-error deliberately probing a key no catalogue defines
    expect(t('nope.not.here')).toBe('nope.not.here')
  })

  it('falls back to English while German is active when a key is untranslated', () => {
    setLocale('de')
    // Simulates a key that shipped in en.ts before de.ts caught up. The
    // catalogue-integrity test keeps that from happening for real, so the
    // gap has to be injected to prove the fallback path works at all.
    const german = de as Record<string, string>
    const original = german['common.cancel'] ?? ''
    delete german['common.cancel']
    try {
      expect(t('common.cancel')).toBe('Cancel')
    } finally {
      german['common.cancel'] = original
    }
  })

  it('leaves an unmatched placeholder untouched rather than printing undefined', () => {
    expect(t('tasks.dueInDays', {})).toContain('{n}')
  })
})

describe('setLocale / initLocale', () => {
  it('persists the choice device-local', () => {
    setLocale('de')
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('de')
  })

  it('reflects the choice in currentLocale', () => {
    setLocale('de')
    expect(currentLocale()).toBe('de')
  })

  it('tags the document element so the browser hyphenates and reads correctly', () => {
    setLocale('de')
    expect(document.documentElement.lang).toBe('de')
  })

  it('survives unavailable storage (private mode) by still applying the locale', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
    })
    expect(() => setLocale('de')).not.toThrow()
    expect(currentLocale()).toBe('de')
  })

  it('applies the persisted locale at boot', async () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, 'de')
    expect(await initLocale()).toBe('de')
    expect(t('common.cancel')).toBe('Abbrechen')
  })
})

// A5: start-up carries English only and fetches German when chosen; each case takes a fresh, unloaded module.
describe('loading only the active locale (A5)', () => {
  async function freshI18n() {
    vi.resetModules()
    return import('../index')
  }

  it('shows German only once its catalogue has arrived', async () => {
    const i18n = await freshI18n()

    const loading = i18n.setLocale('de')
    expect(i18n.t('common.cancel')).toBe('Cancel')
    await loading

    expect(i18n.t('common.cancel')).toBe('Abbrechen')
    expect(i18n.currentLocale()).toBe('de')
  })

  it('keeps the later choice when an earlier one finishes loading after it', async () => {
    const i18n = await freshI18n()

    const german = i18n.setLocale('de')
    await i18n.setLocale('en')
    await german

    expect(i18n.currentLocale()).toBe('en')
    expect(i18n.t('common.cancel')).toBe('Cancel')
  })

  it('starts in English when the German catalogue cannot be fetched', async () => {
    vi.doMock('../de', () => {
      throw new Error('offline')
    })
    const i18n = await freshI18n()
    localStorage.setItem(LOCALE_STORAGE_KEY, 'de')

    expect(await i18n.initLocale()).toBe('en')
    expect(i18n.t('common.cancel')).toBe('Cancel')
    vi.doUnmock('../de')
  })
})

/**
 * NFR-4.12: the language is the app's, the conventions the region's — and a
 * browser names its region only through its time zone. An English phone in
 * Zurich reports `en-US` as its language, which would write the 4th of October
 * as 10/4; the zone says Switzerland, so it reads 4.10.
 */
describe('regionalLocale — the device’s region from its time zone', () => {
  it('takes the region of the time zone, whatever region the language tag names', () => {
    expect(regionalLocale('en', ['en-US'], 'Europe/Zurich')).toBe('en-CH')
    expect(regionalLocale('de', ['de-DE', 'en-US'], 'Europe/Zurich')).toBe('de-CH')
    expect(regionalLocale('en', ['de-CH'], 'Europe/Zurich')).toBe('en-CH')
    expect(regionalLocale('en', ['en-US'], 'America/New_York')).toBe('en-US')
  })

  it('falls back to the language tag for a zone it does not know, and to the bare language last', () => {
    expect(regionalLocale('de', ['de-AT'], 'Etc/UTC')).toBe('de-AT')
    expect(regionalLocale('en', ['de-CH'], undefined)).toBe('en')
  })

  it('writes an English date day-first in Switzerland, month-first in the US', () => {
    const day = new Date(2026, 9, 4, 12)
    const short = (tag: string) =>
      new Intl.DateTimeFormat(tag, { weekday: 'short', day: 'numeric', month: 'numeric' }).format(
        day,
      )
    expect(short(regionalLocale('en', ['en-US'], 'Europe/Zurich'))).toMatch(/4\.10/)
    expect(short(regionalLocale('en', ['en-US'], 'America/Chicago'))).toMatch(/10\/4/)
  })
})

describe('Intl formatting follows the active locale', () => {
  beforeEach(() => pinDeviceTimeZone('Europe/Berlin'))

  it('writes numbers by the region, in either language', () => {
    setLocale('en')
    expect(formatNumber(1234.5)).toBe('1.234,5')
    setLocale('de')
    expect(formatNumber(1234.5)).toBe('1.234,5')
    pinDeviceTimeZone('America/New_York')
    setLocale('en')
    expect(formatNumber(1234.5)).toBe('1,234.5')
  })

  it('formats dates per locale', () => {
    const day = new Date('2026-03-09T12:00:00Z')
    setLocale('en')
    const english = formatDate(day)
    setLocale('de')
    const german = formatDate(day)
    expect(english).not.toBe(german)
  })
})

/**
 * The catalogue comes in parts — the kernel's and one per feature module
 * (ADR-079) — and every check below holds per part: each part is complete in
 * German on its own, so a module's copy can change without the kernel's file.
 */
describe.each(Object.entries(CATALOGUE_PARTS))('catalogue integrity: %s', (_, part) => {
  const en: Record<string, string> = part.en
  const de: Record<string, string> = part.de

  it('defines every English key in German too, so no screen falls back silently', () => {
    expect(Object.keys(de).sort()).toEqual(Object.keys(en).sort())
  })

  /**
   * Key parity alone is not structural parity. A translation that drops a
   * `{name}` slot silently loses the only variable part of the sentence, and
   * one that drops the ' | ' plural split makes `t()` return the singular for
   * every count — both render as plausible text, so neither shows up as a
   * missing string. These two checks are what make the German half of a
   * screen reviewable without reading it against the English one.
   */
  it('gives every message the same {placeholder} set in both catalogues', () => {
    const slots = (message: string) => [...message.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()
    const mismatched = Object.entries(en).filter(
      ([key, english]) => String(slots(english)) !== String(slots(de[key] ?? '')),
    )
    expect(mismatched.map(([key]) => key)).toEqual([])
  })

  it('keeps the singular | plural split on both sides of a pluralized message', () => {
    const forms = (message: string) => message.split(' | ').length
    const mismatched = Object.entries(en).filter(
      ([key, english]) => forms(english) !== forms(de[key] ?? ''),
    )
    expect(mismatched.map(([key]) => key)).toEqual([])
  })
})

describe('catalogue parts', () => {
  /**
   * The parts are merged into one table, where a key defined twice would
   * silently take whichever part came last — the type system sees a union and
   * cannot tell.
   */
  it('define no key twice', () => {
    const seen = new Map<string, string>()
    const twice: string[] = []
    for (const [name, part] of Object.entries(CATALOGUE_PARTS)) {
      for (const key of Object.keys(part.en)) {
        const first = seen.get(key)
        if (first) twice.push(`${key} (${first}, ${name})`)
        else seen.set(key, name)
      }
    }
    expect(twice).toEqual([])
  })

  it('are all read through t()', () => {
    setLocale('de')
    expect(t('dayPlan.emptyDay')).toBe(CATALOGUE_PARTS.planner.de['dayPlan.emptyDay'])
    expect(t('shopping.title')).toBe(CATALOGUE_PARTS.shopping.de['shopping.title'])
    expect(t('common.save')).toBe(CATALOGUE_PARTS.kernel.de['common.save'])
  })
})
