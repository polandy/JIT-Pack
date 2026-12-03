/**
 * Internationalization (NFR-4.12): English primary/default, German fully
 * supported. Deliberately dependency-free — two locales need key lookup,
 * `{placeholder}` interpolation and a one/other plural rule, and date/number
 * formatting is `Intl`, which every target browser ships. The justification
 * and the revisit trigger (a locale with richer plural forms, or a need for
 * message-format features) are recorded in the addendum under NFR-4.12.
 *
 * The call shape mirrors vue-i18n (`t('key', { n })`) so adopting the library
 * later stays a swap of this module rather than a rewrite of every call site.
 *
 * `locale` is a ref, so `t()` used in a template or computed re-evaluates when
 * the language changes — no reload, no event bus.
 */
import { ref } from 'vue'

import { en } from './messages/en'
import { mealsEn } from '@/meals/i18n/en'
import { plannerEn } from '@/planner/i18n/en'
import { shoppingEn } from '@/shopping/i18n/en'
import { ZONE_REGIONS } from './zoneRegions'

export type Locale = 'en' | 'de'

/** The English catalogue in its parts, each beside the code that reads it (ADR-079); German mirrors them in `./de`. */
export const EN_PARTS = {
  kernel: en,
  planner: plannerEn,
  shopping: shoppingEn,
  meals: mealsEn,
} as const

/** Message keys are those of the English parts, which are the source of truth. */
export type MessageKey =
  keyof typeof en | keyof typeof plannerEn | keyof typeof shoppingEn | keyof typeof mealsEn

/** Values substituted into `{placeholder}` slots; `n` additionally drives pluralization. */
export type MessageParams = Record<string, string | number>

export const LOCALE_STORAGE_KEY = 'jitpack_locale'

/** English is the default, so it is also the fallback for any untranslated key. */
export const DEFAULT_LOCALE: Locale = 'en'

type Catalogue = Record<string, string>[]

// English is every key's fallback, so it ships in the start-up bundle; any other locale is fetched when chosen (A5).
const catalogues: Partial<Record<Locale, Catalogue>> = { en: Object.values(EN_PARTS) }

const loaders: Record<Exclude<Locale, 'en'>, () => Promise<Catalogue>> = {
  de: () => import('./de').then((m) => Object.values(m.DE_PARTS)),
}

/** A key's message in one locale, from whichever part defines it; nothing while the locale is not loaded. */
function lookup(from: Locale, key: string): string | undefined {
  for (const part of catalogues[from] ?? []) {
    const message = part[key]
    if (message !== undefined) return message
  }
  return undefined
}

/** Fetches a locale's catalogue once; English is always present. */
export async function loadLocale(next: Locale): Promise<void> {
  if (next === 'en' || catalogues[next]) return
  catalogues[next] = await loaders[next]()
}

const locale = ref<Locale>(DEFAULT_LOCALE)

function isLocale(value: string | null): value is Locale {
  return value === 'en' || value === 'de'
}

/**
 * Picks the locale from an explicit persisted choice, falling back to the
 * browser's languages and finally to English. A stored value that is no longer
 * supported is treated as absent rather than as an error.
 */
export function resolveLocale(raw: string | null): Locale {
  if (isLocale(raw)) return raw
  const languages = globalThis.navigator?.languages ?? []
  return languages.some((tag) => tag.toLowerCase().startsWith('de')) ? 'de' : DEFAULT_LOCALE
}

/** Applies a locale for this session (display only, no persistence). */
function applyLocale(next: Locale): void {
  locale.value = next
  // Lets the browser hyphenate, spell-check and read the UI in the right language.
  document.documentElement.lang = next
}

// The last locale asked for: a slower fetch for an earlier choice must not overrule it.
let requested: Locale = DEFAULT_LOCALE

/** Applies next once its catalogue is there — at once when it already is, so a loaded switch never flickers. */
function chooseLocale(next: Locale): Promise<void> {
  requested = next
  if (catalogues[next]) {
    applyLocale(next)
    return Promise.resolve()
  }
  return loadLocale(next).then(() => {
    if (requested === next) applyLocale(next)
  })
}

/** Reads the persisted choice and applies it before mount, like initTheme; English when its catalogue cannot load. */
export async function initLocale(): Promise<Locale> {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(LOCALE_STORAGE_KEY)
  } catch {
    // Storage unavailable (private mode) → fall back to the browser hint.
  }
  const next = resolveLocale(raw)
  try {
    await chooseLocale(next)
    return next
  } catch {
    await chooseLocale(DEFAULT_LOCALE)
    return DEFAULT_LOCALE
  }
}

/** Persists and applies a language choice (the M17 Language setting); settles once the language shows. */
export function setLocale(next: Locale): Promise<void> {
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, next)
  } catch {
    // Not persistable → still apply for this session.
  }
  return chooseLocale(next)
}

/** The active locale. Reactive: reading it in a template tracks language changes. */
export function currentLocale(): Locale {
  return locale.value
}

/**
 * Chooses between the `singular | plural` forms of a message.
 * English and German share the same rule — exactly one is singular, and zero
 * takes the plural form ("0 items left").
 */
function selectPlural(message: string, params?: MessageParams): string {
  const [singular, plural] = message.split(' | ')
  if (plural === undefined || singular === undefined) return message
  return params?.n === 1 ? singular : plural
}

/**
 * Substitutes `{name}` slots. An unmatched placeholder is left verbatim: a
 * visible `{n}` in the UI is a bug report, whereas "undefined" reads as data loss.
 */
function interpolate(message: string, params?: MessageParams): string {
  if (!params) return message
  return message.replace(/\{(\w+)\}/g, (slot, name: string) =>
    name in params ? String(params[name]) : slot,
  )
}

/**
 * Translates a key in the active locale, falling back to English and finally to
 * the key itself — a missing string shows as `packing.title`, never as blank
 * space, so the gap is obvious in review instead of silently swallowed.
 */
export function t(key: MessageKey, params?: MessageParams): string {
  const message = lookup(locale.value, key) ?? lookup(DEFAULT_LOCALE, key) ?? key
  return interpolate(selectPlural(message, params), params)
}

/**
 * The concrete BCP-47 tag handed to Intl: the active language in the
 * device's region. The language is the app's choice, the regional
 * conventions (date order, decimal separators, the 24-hour clock) are the
 * region's — a Swiss household writes 4.10. and 12.50 in English too.
 *
 * A browser names its region only through its time zone: `navigator.languages`
 * is the device's *language*, which on an English phone in Zurich says `en-US`
 * and would write the 4th of October as 10/4. So the zone's country wins
 * (`zoneRegions.ts`); a zone it does not know falls back to the browser's
 * own regional variant of the language, then to the bare language code.
 */
export function regionalLocale(
  language: Locale,
  languages: readonly string[],
  timeZone: string | undefined,
): string {
  const region = timeZone ? ZONE_REGIONS[timeZone] : undefined
  if (region) return `${language}-${region}`
  return languages.find((tag) => tag.toLowerCase().startsWith(language)) ?? language
}

/** The device's time zone, as the browser names it; undefined where it names none. */
function deviceTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    return undefined
  }
}

/** The Intl tag for the active language in the device's region — see {@link regionalLocale}. */
export function intlLocale(): string {
  return regionalLocale(locale.value, globalThis.navigator?.languages ?? [], deviceTimeZone())
}

/** Locale-aware number formatting (NFR-4.12 scope note). */
export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(intlLocale(), options).format(value)
}

/** Locale-aware date formatting; defaults to a compact, unambiguous day/month/year. */
export function formatDate(value: Date, options?: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(
    intlLocale(),
    options ?? { year: 'numeric', month: 'short', day: 'numeric' },
  ).format(value)
}

/**
 * Calendar-day presentation per locale (UX-5): numeric two-digit for German
 * (22.08.2026), short month for English (Aug 22, 2026) — the numeric form
 * would read as month-first there.
 */
const dayOptions: Record<Locale, Intl.DateTimeFormatOptions> = {
  de: { day: '2-digit', month: '2-digit', year: 'numeric' },
  en: { day: 'numeric', month: 'short', year: 'numeric' },
}

/**
 * An ISO `YYYY-MM-DD` as a *local* calendar day. `new Date(iso)` would parse
 * UTC midnight, which is the previous day west of Greenwich.
 */
function parseISODay(iso: string): Date {
  const [year = 0, month = 1, day = 1] = iso.split('-').map(Number)
  return new Date(year, month - 1, day)
}

/** Formats one ISO calendar day in the active locale (UX-5). */
export function formatDay(iso: string): string {
  return new Intl.DateTimeFormat(intlLocale(), dayOptions[locale.value]).format(parseISODay(iso))
}

/**
 * Formats an ISO day range, letting Intl collapse the shared parts:
 * `22.08. – 05.09.2026` inside one year, both years across a boundary.
 */
export function formatDayRange(startIso: string, endIso: string): string {
  return new Intl.DateTimeFormat(intlLocale(), dayOptions[locale.value]).formatRange(
    parseISODay(startIso),
    parseISODay(endIso),
  )
}
