import { shallowRef, type InjectionKey, type ShallowRef } from 'vue'

import {
  parseWhatsNew,
  whatsNewHistory,
  whatsNewNotice,
  type WhatsNewPoint,
  type WhatsNewSection,
} from '@/domain/whatsNew'
import { currentLocale } from '@/i18n'
import type { Release } from '@/lib/release'
import { dropAnonymousSeen, loadSeenVersion, storeSeenVersion } from '@/local/whatsNewSeen'

/** What a person has not been told yet. */
export interface WhatsNewNews {
  /** Newest first. */
  sections: WhatsNewSection[]
  /** The version they last saw. */
  since: string
}

/** What is new in the running version (G-25), one per app. */
export interface WhatsNew {
  /** Every version with points, newest first; empty where the build has no version. */
  history: WhatsNewSection[]
  /** Null once answered, and where there is nothing to say. */
  news: Readonly<ShallowRef<WhatsNewNews | null>>
  /** Judges the news for whoever is signed in now; called on every screen, as a login changes the account. */
  judge: () => void
  /** The person closed the notice or opened the list: it does not come back. */
  answer: () => void
}

/** What the settings row needs: whether there is a list, and the way to it. */
export interface WhatsNewEntry {
  history: WhatsNewSection[]
  /** `from` gets the focus back when the list closes. */
  open: (from: HTMLElement) => void
}

export const WHATS_NEW: InjectionKey<WhatsNewEntry> = Symbol('whatsNew')

/** `account` names who is signed in, null where nobody is (Local, Single-User). */
export function createWhatsNew(release: Release | null, account: () => string | null): WhatsNew {
  const file = release ? parseWhatsNew(release.whatsNew) : null
  const news = shallowRef<WhatsNewNews | null>(null)
  let judged: string | null | undefined
  let version: string | null = null

  function judge(): void {
    if (!release || !file) return
    const who = account()
    if (who === judged) return
    judged = who
    if (who !== null) dropAnonymousSeen()
    const seen = loadSeenVersion(who)
    const { sections, store } = whatsNewNotice(file, release.version, seen)
    version = store
    news.value = seen !== null && sections.length ? { sections, since: seen } : null
    if (!news.value && store) storeSeenVersion(who, store)
  }

  function answer(): void {
    if (!news.value) return
    if (version) storeSeenVersion(judged ?? null, version)
    news.value = null
  }

  const history = file && release ? whatsNewHistory(file, release.version) : []
  return { history, news, judge, answer }
}

/** Whether the frame leaves room for the news: a banner's lasting condition outranks them. */
export function isQuietFrame(banners: {
  migration: boolean
  update: boolean
  unreachable: boolean
}): boolean {
  return !banners.migration && !banners.update && !banners.unreachable
}

/** A section's points in the app's language; a language the file lacks falls back to the first it has. */
export function pointsOf(section: WhatsNewSection): WhatsNewPoint[] {
  return section.points[currentLocale()] ?? Object.values(section.points)[0] ?? []
}

/** A point's title as a heading, without the full stop the file ends it with. */
export function headingOf(point: WhatsNewPoint): string {
  return point.title.replace(/\.$/, '')
}

/** `0.36` for `0.36.0`; a patch release keeps its last number. */
export function shortVersion(version: string): string {
  return version.replace(/\.0$/, '')
}
