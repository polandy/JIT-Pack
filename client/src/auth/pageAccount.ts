/**
 * The account a page started under, and what it may still do once another tab signs in with another one (C2,
 * Sync-API §5.1): nothing for the new account. The page restarts as it; until then no request leaves with its token
 * and every change made here is stamped with the old account.
 */

import { loadTokens, subjectOf, TOKENS_KEY } from './tokens'

/** The page's own account, read against the login stored now. */
export interface PageAccount {
  /** Whether another account's login is stored than the one this page started under; true restarts it, once `holdRestart` allows. */
  changed(): boolean
  /** The account this page's changes belong to: its own once another signed in, else the stored login's; never restarts. */
  subject(): string | null
  /** Whether a request may carry `token`: never one of another account's. */
  maySend(token: string | null): boolean
  /** Has every restart wait for `ready`: on false the page stays, and the next check asks again. */
  holdRestart(ready: () => Promise<boolean>): void
  /** Checks again whenever another tab stores or drops the session; returns the disposer. */
  listen(target: Window): () => void
}

const storedSubject = () => subjectOf(loadTokens()?.access_token ?? null)

/** Pins the stored login's account now; `restart` is called once it is found to be another and `holdRestart` allows. */
export function createPageAccount(restart: () => void): PageAccount {
  const started = storedSubject()
  let restarting = false
  let ready: (() => Promise<boolean>) | null = null

  // A sign-out (no subject) and a page that started without one are no change: both keep today's behaviour.
  const isOther = (subject: string | null) =>
    started !== null && subject !== null && subject !== started

  /** Restarts the page, once it is ready, where `other` is true; stamping a change never does (`subject`). */
  function notice(other: boolean): boolean {
    if (other && !restarting) {
      restarting = true
      if (ready) void ready().then(restartIfReady)
      else restart()
    }
    return other
  }

  function restartIfReady(isReady: boolean): void {
    // Its own account may have signed in again meanwhile.
    if (isReady && isOther(storedSubject())) restart()
    else restarting = false
  }

  const changed = () => notice(isOther(storedSubject()))

  return {
    changed,
    subject: () => {
      const stored = storedSubject()
      return isOther(stored) ? started : stored
    },
    maySend: (token) => !notice(isOther(subjectOf(token))) && !changed(),
    holdRestart: (check) => (ready = check),
    listen(target) {
      const onStorage = (event: StorageEvent) => {
        if (event.key === TOKENS_KEY || event.key === null) changed()
      }
      target.addEventListener('storage', onStorage)
      return () => target.removeEventListener('storage', onStorage)
    },
  }
}

/** The restart `createPageAccount` takes: `reload` runs once the queue written so far is on the device (Sync-API §5.1). */
export function restartWhenPersisted(
  whenPersisted: () => Promise<void>,
  reload: () => void,
): () => void {
  return () => void whenPersisted().finally(reload)
}
