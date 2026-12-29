// @vitest-environment jsdom
/** C2: a page open while another tab signs in with another account restarts as that account and sends nothing for it. */
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createPageAccount } from '../pageAccount'
import { clearTokens, saveTokens, TOKENS_KEY } from '../tokens'
import { fixedClock } from '@/__tests__/fixedClock'

function token(sub: string, n = 1): string {
  return `header.${btoa(JSON.stringify({ sub, n }))}.signature`
}

function signIn(sub: string, n = 1) {
  saveTokens(
    { access_token: token(sub, n), refresh_token: `r-${sub}-${n}`, expires_in: 300 },
    fixedClock,
  )
}

/** What the browser tells every other page of the origin once one wrote the tokens. */
function storedElsewhere() {
  window.dispatchEvent(new StorageEvent('storage', { key: TOKENS_KEY }))
}

describe('the account a page started under (C2)', () => {
  beforeEach(() => localStorage.clear())

  it('restarts the page once another account signs in in another tab', () => {
    signIn('alice')
    const restart = vi.fn()
    const account = createPageAccount(restart)
    account.listen(window)

    signIn('bob')
    storedElsewhere()
    storedElsewhere()

    expect(restart).toHaveBeenCalledTimes(1)
    expect(account.changed()).toBe(true)
  })

  it('restarts it when the change is only noticed by the next request, the event having come late', () => {
    signIn('alice')
    const restart = vi.fn()
    const account = createPageAccount(restart)

    signIn('bob')

    expect(account.maySend(token('bob'))).toBe(false)
    expect(restart).toHaveBeenCalledTimes(1)
  })

  it("never lets a request leave with another account's token, the retry after a refresh included", () => {
    signIn('alice')
    const account = createPageAccount(() => {})

    expect(account.maySend(token('alice'))).toBe(true)
    expect(account.maySend(token('bob'))).toBe(false)
    expect(account.maySend(token('bob', 2))).toBe(false)
  })

  it("stamps the page's changes with its own account once another signed in, so they are never queued as the new one's", () => {
    signIn('alice')
    const account = createPageAccount(() => {})

    signIn('bob')

    expect(account.subject()).toBe('alice')
  })

  it('does not restart while it stamps a change, so the change is queued before the page goes', () => {
    signIn('alice')
    const restart = vi.fn()
    const account = createPageAccount(restart)

    signIn('bob')
    account.subject()

    expect(restart).not.toHaveBeenCalled()
  })

  it('changes nothing for a token refresh or the same account signing in again', () => {
    signIn('alice')
    const restart = vi.fn()
    const account = createPageAccount(restart)
    account.listen(window)

    signIn('alice', 2)
    storedElsewhere()
    clearTokens()
    signIn('alice', 3)
    storedElsewhere()

    expect(restart).not.toHaveBeenCalled()
    expect(account.changed()).toBe(false)
    expect(account.maySend(token('alice', 3))).toBe(true)
    expect(account.subject()).toBe('alice')
  })

  it('keeps sign-out as it is: no restart, and the subject follows the stored login', () => {
    signIn('alice')
    const restart = vi.fn()
    const account = createPageAccount(restart)
    account.listen(window)

    clearTokens()
    storedElsewhere()

    expect(restart).not.toHaveBeenCalled()
    expect(account.subject()).toBeNull()
    expect(account.maySend(null)).toBe(true)
  })

  it('has no account to change for a page that started without one, as Single-User does', () => {
    const restart = vi.fn()
    const account = createPageAccount(restart)
    account.listen(window)

    signIn('bob')
    storedElsewhere()

    expect(restart).not.toHaveBeenCalled()
    expect(account.maySend(token('bob'))).toBe(true)
  })

  it('restarts only once the page says its changes are safe, asking again at each later check', async () => {
    signIn('alice')
    const restart = vi.fn()
    const account = createPageAccount(restart)
    const answers = [false, true]
    const ready = vi.fn(() => Promise.resolve(answers.shift()!))
    account.holdRestart(ready)

    signIn('bob')
    account.changed()
    account.changed()
    await ready.mock.results[0]!.value
    expect(ready).toHaveBeenCalledTimes(1)
    expect(restart).not.toHaveBeenCalled()

    account.changed()
    await ready.mock.results[1]!.value
    expect(restart).toHaveBeenCalledTimes(1)
  })

  it('does not restart where its own account signed in again while the changes were being saved', async () => {
    signIn('alice')
    const restart = vi.fn()
    const account = createPageAccount(restart)
    let saved!: (all: boolean) => void
    const saving = new Promise<boolean>((resolve) => (saved = resolve))
    account.holdRestart(() => saving)

    signIn('bob')
    account.changed()
    signIn('alice', 2)
    saved(true)
    await saving

    expect(restart).not.toHaveBeenCalled()
  })

  it('stops listening once disposed', () => {
    signIn('alice')
    const restart = vi.fn()
    const dispose = createPageAccount(restart).listen(window)

    dispose()
    signIn('bob')
    storedElsewhere()

    expect(restart).not.toHaveBeenCalled()
  })
})
