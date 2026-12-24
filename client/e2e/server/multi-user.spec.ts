import type { Locator, Page } from '@playwright/test'

import {
  test,
  expect,
  createTripViaWizard,
  expectTripOpen,
  chooseTripRowAction,
  tripRowMenuActions,
  visiblePage,
  itemDetail,
  openTripView,
  tripAction,
} from '../fixtures'
import {
  FOR_WHOM_M5,
  addOwnTask,
  chooseInRowMenu,
  lightTraveler,
  openCluster,
  openRowMenu,
  openTasks,
} from '../helpers/m4'
import { fillIonic } from '../helpers/ionic'
import { addSeriesTask, openSeries } from '../helpers/m16'
import { openListComposer } from '../helpers/composer'
import { writesLanded } from '../helpers/page'
import { packItem, quickAddItem, uniq, watchSubscribed } from '../serverMode'

import { ACCOUNT_NAMES, dismissNotice, loginAs, shareWith } from './fixtures'
import { commitNewItem, holdRow, openViewSheet } from '../helpers/m9'
import { PATH } from '../routes'

/**
 * Two accounts on one instance (UI-Test-Spec §2.3, mode `server`) — the
 * first unit that can ask *who*.
 *
 * Harness: `playwright.config.ts` boots `e2e/server/backend.mjs`, which
 * starts the mock IdP and then a jitpackd brokering logins against it
 * (ADR-007), with a second `vite preview` in front of that backend so the
 * client reaches it same-origin. Both contexts here log in for real — the
 * display names asserted below are the ones UserInfo supplied and the
 * server JIT-provisioned.
 *
 * What this unit is for, stated as plainly as the ledger states it: every
 * multi-identity promise in G-3 and FR-5.7 was covered by Go tests and
 * orchestrator units, and by no screen. `single` cannot cover them for a
 * structural reason — its two contexts are one identity, so a takeover
 * there is a takeover of one's own claim, which the server refuses by
 * design.
 *
 * Isolation: one backend per run and a shared master partition, so every
 * test names its trip and its items uniquely (`uniq`), exactly as the
 * `single` unit does.
 */
/** M6, reached by its pill; returns the screen, for its rows and its composer. */
async function openShopping(page: Page): Promise<Locator> {
  await openTripView(page, 'shopping')
  const m6 = visiblePage(page).getByTestId('m6-page')
  await openListComposer(page, 'm6')
  return m6
}

test.describe('Two accounts on one instance @server', () => {
  // Two logins, a wizard and a real network stack per case (§2.4's cost).
  test.slow()

  /**
   * E2E-FLOW-01 (server half) + FR-4.5: Alice shares a trip with Bob, and a
   * row Alice packs arrives on Bob's screen carrying *her* name.
   *
   * The attribution is the half `single` could never show: invariant 3 has
   * the server stamp `packed_by_user_id` itself, so the name on Bob's row
   * is the server's answer to "who packed this", not a field Alice's client
   * filled in.
   */
  test('E2E-FLOW-01: a shared trip converges, and a packed row says who packed it', async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Sardinien ${id}`
    const item = `Schnorchel-${id}`

    // Bob logs in first: a user exists in the directory once the IdP has
    // vouched for them, and Alice can only share with somebody who is there.
    const ctxBob = await browser.newContext()
    const bob = await loginAs(ctxBob, 'bob')

    const ctxAlice = await browser.newContext()
    const alice = await loginAs(ctxAlice, 'alice')
    const tripPath = await createTripViaWizard(alice, { name: trip })
    await quickAddItem(alice, item)

    // G-8's positive half: with a real session the trip's row menu offers
    // Share at all — what is asserted here is the `collaborative` gate.
    await alice.goto(PATH.trips)
    await visiblePage(alice).getByTestId('trips-filter-planned').click()
    expect(await tripRowMenuActions(alice, trip)).toContain('Share')

    await alice.goto(`${tripPath}/members`)
    // Alice's own row proves the JIT provisioning carried the IdP's display
    // name through: nothing in the client ever typed "Alice".
    await expect(visiblePage(alice).getByTestId(`member-row-${ACCOUNT_NAMES.alice}`)).toBeVisible()
    await visiblePage(alice).getByTestId('members-add').click()
    await alice
      .locator('ion-popover ion-select-popover ion-item')
      .filter({ hasText: ACCOUNT_NAMES.bob })
      .click()
    await expect(visiblePage(alice).getByTestId(`member-row-${ACCOUNT_NAMES.bob}`)).toBeVisible()

    // Bob can now open the trip at all — the membership is what makes the
    // trip partition readable to him (P-3).
    const subscribedBob = watchSubscribed(bob)
    await bob.goto(tripPath)
    await expect(visiblePage(bob).getByTestId(`m4-row-${item}`)).toBeVisible()
    await subscribedBob

    await alice.goto(tripPath)
    await expect(visiblePage(alice).getByTestId(`m4-row-${item}`)).toBeVisible()
    await packItem(alice, item)

    // On Bob's screen without a reload: the row is done, and its stamp
    // names Alice.
    await visiblePage(bob).getByTestId('m4-done-bar').click()
    await expect(
      visiblePage(bob).getByTestId(`m4-row-${item}`).getByTestId('m4-packed-stamp'),
    ).toContainText(ACCOUNT_NAMES.alice)

    await ctxAlice.close()
    await ctxBob.close()
  })

  /**
   * E2E-FLOW-01b (FR-4.4, Sync-API P-1): the direction E2E-FLOW-01 does not
   * drive — the **member** packs and the **owner's** open screen reflects it.
   * The two directions are the same server code, and still they diverge when
   * the owner's tab has lost its socket and the member's has not: one
   * direction converges and the other does not, and a case that only ever
   * packs on the owner's device cannot see it. The stamp names Bob — the
   * server's own attribution (invariant 3), which a one-account project cannot
   * produce.
   */
  test("E2E-FLOW-01b: a member's pack reaches the owner's open screen, named", async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Engadin ${id}`
    const item = `Sonnenhut-${id}`

    const ctxBob = await browser.newContext()
    const bob = await loginAs(ctxBob, 'bob')
    const ctxAlice = await browser.newContext()
    const alice = await loginAs(ctxAlice, 'alice')
    const tripPath = await createTripViaWizard(alice, { name: trip })
    await quickAddItem(alice, item)
    await shareWith(alice, tripPath, ACCOUNT_NAMES.bob)

    // Alice's screen is the one under test: it is open, subscribed, and then
    // touched by nothing on her side.
    const subscribedAlice = watchSubscribed(alice)
    await alice.goto(tripPath)
    await expect(visiblePage(alice).getByTestId(`m4-row-${item}`)).toBeVisible()
    await subscribedAlice

    const subscribedBob = watchSubscribed(bob)
    await bob.goto(tripPath)
    await expect(visiblePage(bob).getByTestId(`m4-row-${item}`)).toBeVisible()
    await subscribedBob
    await packItem(bob, item)

    await expect(visiblePage(alice).getByTestId('m4-done-bar')).toBeVisible()
    await visiblePage(alice).getByTestId('m4-done-bar').click()
    await expect(
      visiblePage(alice).getByTestId(`m4-row-${item}`).getByTestId('m4-packed-stamp'),
    ).toContainText(ACCOUNT_NAMES.bob)

    await ctxAlice.close()
    await ctxBob.close()
  })

  /**
   * E2E-FLOW-01c (FR-4.4, Sync-API P-1): the header's figures follow another
   * person's packing. E2E-FLOW-01b proves a *row* arrives on the owner's open
   * screen; the progress figure above the list is computed from those rows, so
   * it is a second claim — one that would fail if the figure were read from a
   * value cached at open rather than derived. Alice touches nothing between
   * Bob's two packs, and the ring's own label is read as well as the text,
   * because the ring is what a glance at the header actually reads.
   */
  test("E2E-FLOW-01c: a member's packing moves the owner's progress figure and ring", async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Bernina ${id}`
    const first = `Eispickel-${id}`
    const second = `Stirnlampe-${id}`

    const ctxBob = await browser.newContext()
    const bob = await loginAs(ctxBob, 'bob')
    const ctxAlice = await browser.newContext()
    const alice = await loginAs(ctxAlice, 'alice')
    const tripPath = await createTripViaWizard(alice, { name: trip })
    await quickAddItem(alice, first)
    await quickAddItem(alice, second)
    await shareWith(alice, tripPath, ACCOUNT_NAMES.bob)

    const subscribedAlice = watchSubscribed(alice)
    await alice.goto(tripPath)
    await expect(visiblePage(alice).getByTestId(`m4-row-${first}`)).toBeVisible()
    await subscribedAlice

    const subscribedBob = watchSubscribed(bob)
    await bob.goto(tripPath)
    await expect(visiblePage(bob).getByTestId(`m4-row-${first}`)).toBeVisible()
    await subscribedBob

    // The starting figure is asserted first: without it "1/2" could be what
    // the header had said all along.
    const header = visiblePage(alice).getByTestId('m4-header')
    await expect(header.getByTestId('m4-progress')).toContainText('0/2')
    await expect(header.getByTestId('progress-ring')).toHaveAttribute('aria-label', '0%')

    await packItem(bob, first)
    await expect(header.getByTestId('m4-progress')).toContainText('1/2')
    await expect(header.getByTestId('progress-ring')).toHaveAttribute('aria-label', '50%')

    // A second pack moves it again, so the figure is live rather than
    // refreshed once by the first event.
    await packItem(bob, second)
    await expect(header.getByTestId('m4-progress')).toContainText('2/2')
    await expect(header.getByTestId('progress-ring')).toHaveAttribute('aria-label', '100%')

    await ctxAlice.close()
    await ctxBob.close()
  })

  /**
   * E2E-M2-05 (FR-4.5): the trip's own delete is the owner's alone, and the
   * confirm takes it off every list it was on.
   *
   * `canDelete` reads the roster for the caller's own role, so the rule is
   * meaningless with one account: outside a collaborative instance there is
   * a single account that owns everything and the option is always offered.
   * Bob is an Editor on Alice's trip, which is the only place the negative
   * half exists at all.
   */
  test('E2E-M2-05: only the owner is offered Delete, and the confirm takes the trip off both lists', async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Ponte ${id}`

    const ctxBob = await browser.newContext()
    const bob = await loginAs(ctxBob, 'bob')
    const ctxAlice = await browser.newContext()
    const alice = await loginAs(ctxAlice, 'alice')

    const tripPath = await createTripViaWizard(alice, { name: trip })
    await shareWith(alice, tripPath, ACCOUNT_NAMES.bob)

    // Bob has the trip and every other action on it — and not this one.
    await bob.goto(PATH.trips)
    await visiblePage(bob).getByTestId('trips-filter-planned').click()
    await expect(visiblePage(bob).getByTestId(`trip-row-${trip}`)).toBeVisible()
    const bobsOptions = await tripRowMenuActions(bob, trip)
    expect(bobsOptions).toContain('Export trip')
    expect(bobsOptions).not.toContain('Delete trip')

    await alice.goto(PATH.trips)
    await visiblePage(alice).getByTestId('trips-filter-planned').click()
    expect(await tripRowMenuActions(alice, trip)).toContain('Delete trip')

    // Cancelled first: a destructive action that was not confirmed has to
    // leave the trip exactly where it was, or the confirm below proves
    // nothing about the confirming.
    await chooseTripRowAction(alice, trip, 'delete')
    await alice.locator('ion-alert').getByRole('button', { name: 'Cancel' }).click()
    await expect(alice.locator('ion-alert')).toHaveCount(0)
    await expect(visiblePage(alice).getByTestId(`trip-row-${trip}`)).toBeVisible()

    await chooseTripRowAction(alice, trip, 'delete')
    await alice.locator('ion-alert').getByRole('button', { name: 'Delete' }).click()
    await expect(visiblePage(alice).getByTestId(`trip-row-${trip}`)).toHaveCount(0)

    // And on the device that had no say in it. The count is asserted first:
    // it is the settled signal (FR-2.8's `countsKnown`), so the absence
    // below cannot pass against a list that has not arrived — the ADR-033
    // rule, which is exactly how a tombstone would look if it never came.
    await bob.reload()
    await visiblePage(bob).getByTestId('trips-filter-planned').click()
    await expect(
      visiblePage(bob).getByTestId('trips-filter-planned').locator('.segment-count'),
    ).toBeVisible()
    await expect(visiblePage(bob).getByTestId(`trip-row-${trip}`)).toHaveCount(0)
  })

  /**
   * E2E-M17-01 (FR-6.2, M17): a notification preference turned off in the
   * settings screen actually reaches the rule that suppresses the
   * notification — and does so **per kind**, not as a global mute.
   *
   * The two ends were covered and the wire between them was not: the store
   * refuses to create a suppressed notification (Go's
   * `TestNotificationPrefs_DisabledKindSuppressesCreation`) and the client's
   * toggle PUTs the prefs (`composables/__tests__/settings.spec.ts`), while
   * nothing said that the switch the user flips is the value the server
   * then reads.
   *
   * The absence is asserted against two positive signals, because a toast
   * that has not arrived *yet* looks exactly like one that never will: the
   * same pair of pages produces a delegation toast before the preference is
   * touched, and afterwards a **mention** — the kind Carol left on — is what
   * says the channel is still live and the suppressed delegation had its
   * chance. Each of the three items carries its own unique word, so no
   * assertion can be answered by another one's toast.
   *
   * **An account of its own, and the preference is put back.** A preference
   * belongs to the account, not to a trip, so unlike everything else in this
   * file it is *shared-run state*: leaving a shared account's delegations off
   * would silence them for every later case. E2E-NOTIFY-01 and E2E-FLOW-02
   * wait for Ida and Frank to be told, so neither can be borrowed. Carol is this
   * case's own (see `mockIdp.mjs` — an admin case sharing her would deactivate
   * her under this case on a second worker), and the preference is set through
   * a helper that is idempotent in both directions, so a retry starts from the
   * state the case assumes.
   */
  test('E2E-M17-01: a preference turned off in M17 silences that kind and only that kind', async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Hardanger ${id}`
    const heard = `Steigeisen-${id}`
    const silenced = `Pickel-${id}`
    const mentioned = `Seil-${id}`

    const ctxCarol = await browser.newContext()
    const carol = await loginAs(ctxCarol, 'carol')
    const ctxAlice = await browser.newContext()
    const alice = await loginAs(ctxAlice, 'alice')

    const tripPath = await createTripViaWizard(alice, { name: trip })
    await quickAddItem(alice, heard)
    await quickAddItem(alice, silenced)
    await quickAddItem(alice, mentioned)
    await shareWith(alice, tripPath, ACCOUNT_NAMES.carol)

    await carol.goto(PATH.settings)
    await setDelegations(carol, true)

    const subscribedCarol = watchSubscribed(carol)
    await carol.goto(tripPath)
    await expect(visiblePage(carol).getByTestId(`m4-row-${heard}`)).toBeVisible()
    await subscribedCarol

    // With the preference on, the delegation reaches Carol. This is the
    // control: the same chain and the same pages the suppressed one runs on.
    await alice.goto(tripPath)
    await assignTo(alice, heard, ACCOUNT_NAMES.carol)
    const heardToast = carol.locator('ion-toast').filter({ hasText: heard })
    await expect(heardToast).toContainText(ACCOUNT_NAMES.alice)
    // Dismissed, and its read landed before the reload below: a notice is
    // read only once dismissed (G-23), so left on screen it would come back
    // on the reconnect and hold the top of the screen ahead of the mention.
    await dismissNotice(carol, heardToast)

    // Carol turns delegations off in her own settings, and only those. She
    // stays on that screen: a notification is addressed to the *user*, so it
    // reaches whatever page she has open — which is also what makes the
    // absence below assertable without a second trip subscription.
    await carol.goto(PATH.settings)
    await setDelegations(carol, false)
    // Persisted rather than merely toggled: the reload reads it back off the
    // server, which is the half of this case that is about M17 itself.
    await carol.reload()
    await expect(delegationToggle(carol)).toHaveAttribute('aria-checked', 'false')

    await alice.goto(tripPath)
    await assignTo(alice, silenced, ACCOUNT_NAMES.carol)
    // Alice's own screen proves the delegation happened at all: FR-25.20
    // hides a row that is somebody else's job, and names them.
    await expect(visiblePage(alice).getByTestId(`m4-row-${silenced}`)).toHaveCount(0)
    await expect(visiblePage(alice).getByTestId('m4-others-bar')).toContainText(ACCOUNT_NAMES.carol)

    // A mention, fired after the suppressed delegation and over the same
    // connection. Its toast is the settled signal that the delegation had
    // every chance to land — and that the switch is per kind, not a mute.
    await visiblePage(alice).getByTestId(`m4-row-${mentioned}`).click()
    await expect(itemDetail(alice).getByTestId('m5-sheet')).toBeVisible()
    await itemDetail(alice)
      .getByTestId('m5-note-input')
      .locator('input')
      .fill(`@${ACCOUNT_NAMES.carol} ${mentioned}`)
    await itemDetail(alice).getByTestId('m5-note-add').click()

    const mention = carol.locator('ion-toast').filter({ hasText: mentioned })
    await expect(mention).toBeVisible()
    await expect(carol.locator('ion-toast').filter({ hasText: silenced })).toHaveCount(0)

    // Put the account back the way it was found: no notice left unread, and
    // the preference on. The notice's *Open* left the settings screen.
    await dismissNotice(carol, mention)
    await carol.goto(PATH.settings)
    await setDelegations(carol, true)

    await ctxAlice.close()
    await ctxCarol.close()
  })

  /**
   * E2E-G3-01 (the identity half) + E2E-G3-03's
   * identity half: a row Alice is packing names *Alice* on Bob's screen —
   * on the list row and again in the sheet one tap below it.
   *
   * `single` proves the mechanism (a foreign claim locks the row); only
   * here can the rendered name be wrong and be caught.
   */
  test("E2E-G3-01, E2E-G3-03: a claimed row names its holder on the other account's screen", async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Engadin ${id}`
    const item = `Steigeisen-${id}`

    const ctxBob = await browser.newContext()
    const bob = await loginAs(ctxBob, 'bob')
    const ctxAlice = await browser.newContext()
    const alice = await loginAs(ctxAlice, 'alice')

    const tripPath = await createTripViaWizard(alice, { name: trip })
    await quickAddItem(alice, item)
    await shareWith(alice, tripPath, ACCOUNT_NAMES.bob)
    await alice.goto(tripPath)
    await expect(visiblePage(alice).getByTestId(`m4-row-${item}`)).toBeVisible()

    const subscribedBob = watchSubscribed(bob)
    await bob.goto(tripPath)
    await expect(visiblePage(bob).getByTestId(`m4-row-${item}`)).toBeVisible()
    await subscribedBob

    await claimRow(alice, `m4-row-${item}`)

    const rowBob = visiblePage(bob).getByTestId(`m4-row-${item}`)
    await expect(rowBob.getByTestId('m4-lock-note')).toContainText(ACCOUNT_NAMES.alice)

    // G-3 promises the lock reaches the sheet, and the sheet names the
    // holder too — the same sentence, one tap deeper.
    await rowBob.click()
    await expect(bob.getByTestId('m5-lock')).toContainText(ACCOUNT_NAMES.alice)

    // And Alice's own row says the claim is hers, rather than saying
    // nothing: "locked for everyone including me" is the obvious wrong fix.
    await expect(
      visiblePage(alice).getByTestId(`m4-row-${item}`).getByTestId('m4-own-claim'),
    ).toBeVisible()

    await ctxAlice.close()
    await ctxBob.close()
  })

  /**
   * E2E-G3-02 (the half `single` could not reach) — FR-5.7, ADR-028: a
   * claim ends by decision. Bob takes Nora's row over, confirming against
   * her name; the row ends up claimed by *Bob*, never free in between, and
   * Nora is told by an FR-6.2 `lock_taken` notification.
   *
   * Nora is logged in by this case alone (mockIdp.mjs): a notice another case
   * left unread on a shared account is shown first (G-23).
   */
  test('E2E-G3-02: a claim can be taken over, and the holder is told', async ({ browser }) => {
    const id = uniq()
    const trip = `Lofoten ${id}`
    const item = `Trockenanzug-${id}`

    const ctxBob = await browser.newContext()
    const bob = await loginAs(ctxBob, 'bob')
    const ctxNora = await browser.newContext()
    const nora = await loginAs(ctxNora, 'nora')

    const tripPath = await createTripViaWizard(nora, { name: trip })
    await quickAddItem(nora, item)
    await shareWith(nora, tripPath, ACCOUNT_NAMES.bob)
    await nora.goto(tripPath)
    await expect(visiblePage(nora).getByTestId(`m4-row-${item}`)).toBeVisible()

    const subscribedBob = watchSubscribed(bob)
    await bob.goto(tripPath)
    await expect(visiblePage(bob).getByTestId(`m4-row-${item}`)).toBeVisible()
    await subscribedBob

    await claimRow(nora, `m4-row-${item}`)
    const rowBob = visiblePage(bob).getByTestId(`m4-row-${item}`)
    await expect(rowBob.getByTestId('m4-lock-note')).toContainText(ACCOUNT_NAMES.nora)

    // The menu on a foreign claim offers exactly one way past it.
    await rowBob.dispatchEvent('contextmenu')
    const sheet = bob.locator('ion-action-sheet')
    await expect(sheet).toBeVisible()
    await sheet.getByRole('button', { name: /take over/i }).click()

    // The confirmation names whom it interrupts, and what it interrupts —
    // that naming is the requirement, not the politeness (FR-5.7).
    const alert = bob.locator('ion-alert')
    await expect(alert).toBeVisible()
    await expect(alert).toContainText(ACCOUNT_NAMES.nora)
    await expect(alert).toContainText(item)
    await alert.getByRole('button', { name: /take over/i }).click()

    // FR-6.2's fourth kind, delivered over the socket to the person who
    // lost the row. Read off the toast, by its whole sentence: the page behind
    // it holds both names anyway, and the toast of Nora's own claim names the
    // item too.
    const notice = nora
      .locator('ion-toast')
      .filter({ hasText: `${ACCOUNT_NAMES.bob} took “${item}” over from you` })
    await expect(notice).toBeVisible()
    // Dismissed, it is read, so the case leaves no notice for her next login
    // to replay.
    await dismissNotice(nora, notice)

    // The row is Bob's now — on his screen as his own claim, on Nora's as
    // a foreign one naming him. Both halves, because a takeover that only
    // freed the row would satisfy either one alone.
    await expect(
      visiblePage(bob).getByTestId(`m4-row-${item}`).getByTestId('m4-own-claim'),
    ).toBeVisible()
    await expect(
      visiblePage(nora).getByTestId(`m4-row-${item}`).getByTestId('m4-lock-note'),
    ).toContainText(ACCOUNT_NAMES.bob)

    await ctxNora.close()
    await ctxBob.close()
  })
  /**
   * E2E-NOTIFY-01 (NFR-4.12, ADR-037): the notification speaks the
   * recipient's language, not the sender's and not the code's.
   *
   * The last surface written as an English literal, and the reason it stayed
   * one so long is visible in this case's shape: producing a notification at
   * all needs two accounts, so no project could reach the wording before
   * ADR-029. Ida's device is German; Alice's is not, and hers is what fires
   * the notification.
   */
  test('E2E-NOTIFY-01: the notification is written in the recipient’s language', async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Sprachprobe ${id}`
    const item = `Regenjacke-${id}`

    const ctxIda = await browser.newContext()
    const ida = await loginAs(ctxIda, 'ida', 'de')
    const ctxAlice = await browser.newContext()
    const alice = await loginAs(ctxAlice, 'alice')

    const tripPath = await createTripViaWizard(alice, { name: trip })
    await quickAddItem(alice, item)
    await shareWith(alice, tripPath, ACCOUNT_NAMES.ida)

    const subscribedIda = watchSubscribed(ida)
    await ida.goto(tripPath)
    await expect(visiblePage(ida).getByTestId(`m4-row-${item}`)).toBeVisible()
    await subscribedIda

    await alice.goto(tripPath)
    await assignTo(alice, item, ACCOUNT_NAMES.ida)

    // The whole German sentence, not a substring of it: the name and the
    // item alone would be satisfied by the English wording too, which is
    // exactly what this case exists to fail against.
    // Filtered by the item for the reason FR-02's comment gives: Ida's other
    // sessions are told about their rows too.
    const notice = ida.locator('ion-toast').filter({ hasText: item })
    await expect(notice).toContainText(`${ACCOUNT_NAMES.alice} hat dir „${item}“ zugewiesen`)
    await dismissNotice(ida, notice)

    await ctxAlice.close()
    await ctxIda.close()
  })

  /**
   * E2E-FLOW-02 (FR-4.3 → FR-6.2 → FR-6.3, FR-25.19/25.20): Alice hands a
   * row to Frank, Frank is told, and the telling leads back to the row.
   *
   * The server fires `notifyDelegation` on a push carrying `packer_user_id` —
   * Go tests cover it — but only a client surface that writes that column lets
   * the FR-6.2 delegation notification be produced by using the app. M5's
   * *Zugewiesen an* picker is the writer; this case is the proof that the
   * writer, the notification, the deep link and FR-25.20's filter are one
   * chain rather than four separately-tested pieces.
   */
  /**
   * E2E-M1-03 (FR-6.1/6.3/4.4): the dashboard's standing surface for a
   * delegation, and that it arrives without a refresh.
   *
   * Delegation is *delivered* as an FR-6.2 toast, which E2E-FLOW-02 above
   * asserts. A toast is gone by the time the app is next opened, so M1 reads
   * `packer_user_id` itself: a standing surface for FR-4.4 to update.
   *
   * The live half is asserted the way this file asserts every live half —
   * against the settled section, with the WebSocket subscription awaited
   * first. Bob never reloads after Alice writes.
   */
  test('E2E-M1-03: a delegation reaches the dashboard, marked new, without a reload', async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Senja ${id}`
    const item = `Steigeisen-${id}`

    const ctxBob = await browser.newContext()
    const bob = await loginAs(ctxBob, 'bob')
    const ctxAlice = await browser.newContext()
    const alice = await loginAs(ctxAlice, 'alice')

    const tripPath = await createTripViaWizard(alice, { name: trip })
    // M1 aggregates *active* trips, so the trip has to have started for the
    // dashboard to carry it at all.
    await tripAction(alice, 'start')
    await quickAddItem(alice, item)
    await shareWith(alice, tripPath, ACCOUNT_NAMES.bob)

    // Bob opens the trip so his device holds its partition, then goes to the
    // dashboard and stays there — the section has to arrive on its own.
    const subscribedBob = watchSubscribed(bob)
    await bob.goto(tripPath)
    await expect(visiblePage(bob).getByTestId(`m4-row-${item}`)).toBeVisible()
    await subscribedBob
    await bob.goto(PATH.dashboard)
    // The absence stands against a screen that demonstrably rendered: the
    // trip is on it either way.
    //
    // Scoped to *this* row rather than to the section. The instance is shared
    // and every case here logs in as the same accounts, so a sibling case
    // delegating something else to Bob puts a section on this screen — the
    // same reason E2E-FLOW-02 below filters its toast by item.
    await expect(visiblePage(bob).getByTestId(`dashboard-trip-${trip}`)).toBeVisible()
    await expect(visiblePage(bob).getByTestId(`dashboard-delegated-${item}`)).toHaveCount(0)

    await alice.goto(tripPath)
    await assignTo(alice, item, ACCOUNT_NAMES.bob)

    // No reload: the section appears because the row arrived over the socket.
    const section = visiblePage(bob).getByTestId('dashboard-delegated')
    await expect(section).toBeVisible()
    await expect(section.getByTestId(`dashboard-delegated-${item}`)).toBeVisible()
    // Marked *new*, because this device has never shown it before — the half
    // FR-6.1 asks for beyond "assigned to me". Read off the row, for the same
    // reason as above: the card's badge counts every trip's delegations.
    await expect(visiblePage(bob).getByTestId(`dashboard-delegated-${item}`)).toHaveAttribute(
      'data-new',
      'true',
    )

    // And it is the way to the row.
    await section.getByTestId(`dashboard-delegated-${item}`).click()
    await expect(itemDetail(bob).getByTestId('m5-sheet')).toContainText(item)

    // Coming back, the same row is no longer news: leaving the screen is what
    // marks it read, so the highlight is spent and the row stays listed.
    await bob.goto(PATH.dashboard)
    await expect(
      visiblePage(bob)
        .getByTestId('dashboard-delegated')
        .getByTestId(`dashboard-delegated-${item}`),
    ).toBeVisible()
    await expect(visiblePage(bob).getByTestId(`dashboard-delegated-${item}`)).not.toHaveAttribute(
      'data-new',
      'true',
    )
  })

  test('E2E-FLOW-02: a row handed to the other account notifies them, and the notice leads to the row', async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Lofoten ${id}`
    const item = `Trockenanzug-${id}`

    const ctxFrank = await browser.newContext()
    const frank = await loginAs(ctxFrank, 'frank')
    const ctxAlice = await browser.newContext()
    const alice = await loginAs(ctxAlice, 'alice')

    const tripPath = await createTripViaWizard(alice, { name: trip })
    await quickAddItem(alice, item)
    await shareWith(alice, tripPath, ACCOUNT_NAMES.frank)

    const subscribedFrank = watchSubscribed(frank)
    await frank.goto(tripPath)
    await expect(visiblePage(frank).getByTestId(`m4-row-${item}`)).toBeVisible()
    await subscribedFrank

    await alice.goto(tripPath)
    await assignTo(alice, item, ACCOUNT_NAMES.frank)

    // FR-6.2's in-app channel: the toast is the delivery — there is no
    // inbox screen — and it names who handed over what.
    //
    // Frank is logged in by this case alone (mockIdp.mjs): notifications are
    // addressed to the user, not to the page, so a file on the other worker
    // notifying the same account would hold the screen (G-23) ahead of the
    // toast below. Filtered to *this* row's toast all the same — an earlier case's
    // unread notice resurfaces on login.
    const notice = frank.locator('ion-toast').filter({ hasText: item })
    await expect(notice).toContainText(ACCOUNT_NAMES.alice)
    await expect(notice).toContainText(item)

    // FR-6.3/G-4: the notice leads to the item context, asserted on the
    // rendered sheet rather than on the URL.
    await dismissNotice(frank, notice)
    await expect(itemDetail(frank).getByTestId('m5-sheet')).toBeVisible()
    await expect(itemDetail(frank).getByTestId('m5-sheet')).toContainText(item)

    // FR-25.20: the row is Frank's job now, so Alice's list hides it — and says
    // so rather than hiding it silently.
    await alice.goto(tripPath)
    await expect(visiblePage(alice).getByTestId(`m4-row-${item}`)).toHaveCount(0)
    await expect(visiblePage(alice).getByTestId('m4-others-bar')).toContainText(ACCOUNT_NAMES.frank)

    // …and the empty list says what actually happened, not „no matches ·
    // behind the filter" with an offer to clear a search and facets nobody
    // had set: FR-25.20's hiding is not a filter.
    const empty = visiblePage(alice).getByTestId('packing-empty')
    await expect(empty).toContainText(ACCOUNT_NAMES.frank)
    await expect(empty).not.toContainText(/filter/i)

    // E2E-M4-31's regression guard: hiding somebody else's rows is a *view*,
    // so the header must count the same trip either way. A filtered list that
    // also shortened the header would make the trip look further along than it
    // is — read before the reveal and after it, so the two are one assertion.
    const progress = await visiblePage(alice).getByTestId('m4-progress').textContent()

    // The action reveals rather than clearing something that was never on.
    await visiblePage(alice).getByTestId('m4-reset').click()
    await expect(visiblePage(alice).getByTestId(`m4-row-${item}`)).toBeVisible()
    await expect(visiblePage(alice).getByTestId('m4-progress')).toHaveText(progress ?? '')

    // E2E-M4-30 (FR-25.19), the half that needs two accounts: Frank is
    // responsible, Alice packs it, and the row has **one** right edge. The
    // precedence itself is unit-tested in `domain/packingView.spec.ts`; what
    // needs both identities is that the two columns hold different people at
    // the same time — with one account the rule is satisfied by accident.
    await packItem(alice, item)
    await visiblePage(alice).getByTestId('m4-done-bar').click()

    const edge = visiblePage(alice).getByTestId(`m4-row-${item}`).locator('.row-end .avatar')
    await expect(edge).toHaveCount(1)
    await expect(edge).toHaveAttribute('aria-label', ACCOUNT_NAMES.alice)
    // The packer variant is the one that carries the tick — the rendered
    // difference, not merely a class the row happens to have.
    await expect(edge.locator('.tick')).toHaveCount(1)

    await ctxAlice.close()
    await ctxFrank.close()
  })
  /**
   * E2E-M4-90 (FR-25.25): the row's own avatar hands it over.
   *
   * The `server` project is the only one that can ask it: the picker offers
   * the trip's *other* members, and Local and Single-User Mode have none, so
   * there the control is absent rather than empty (G-8, asserted as
   * E2E-M4-89). What needs two accounts is that the control writes the
   * assignment — with one account there is nobody in the sheet to pick.
   */
  test('E2E-M4-90: a row is handed over from its own avatar, without opening M5', async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Hardangervidda ${id}`
    const item = `Schlafsack-${id}`

    // Bob logs in first and is otherwise a bystander: the instance's directory
    // knows an account only once it has authenticated, so the member picker
    // Alice is about to use would be empty without this.
    const ctxBob = await browser.newContext()
    await loginAs(ctxBob, 'bob')
    const ctxAlice = await browser.newContext()
    const alice = await loginAs(ctxAlice, 'alice')

    const tripPath = await createTripViaWizard(alice, { name: trip })
    await quickAddItem(alice, item)
    await shareWith(alice, tripPath, ACCOUNT_NAMES.bob)
    await alice.goto(tripPath)

    // An unassigned row carries the empty seat: the control is on the row
    // that most needs it, which is the one with nobody on it.
    const seat = visiblePage(alice).getByTestId(`m4-assign-${item}`)
    await expect(seat).toBeVisible()
    await expect(seat.getByTestId('user-avatar')).toHaveCount(0)

    await seat.click()
    const picker = alice.locator('ion-action-sheet')
    await expect(picker).toBeVisible()
    await picker.getByRole('button', { name: ACCOUNT_NAMES.bob }).click()
    await expect(picker).toHaveCount(0)

    // FR-25.20: the row is Bob's job now, so it leaves Alice's list — and the
    // reveal bar names him rather than the row simply going. That departure
    // is also the settled signal that the write landed, without a sheet to
    // read it back from.
    await expect(visiblePage(alice).getByTestId(`m4-row-${item}`)).toHaveCount(0)
    await expect(visiblePage(alice).getByTestId('m4-others-bar')).toContainText(ACCOUNT_NAMES.bob)

    // Revealed, the row names Bob on the edge it was assigned from, and the
    // seat is filled rather than merely gone.
    await visiblePage(alice).getByTestId('m4-reset').click()
    const filled = visiblePage(alice).getByTestId(`m4-assign-${item}`)
    await expect(filled.getByTestId('user-avatar')).toHaveAttribute('aria-label', ACCOUNT_NAMES.bob)

    // And the same control takes it back: an assignment nobody can undo from
    // where they made it is a one-way door.
    await filled.click()
    await expect(picker).toBeVisible()
    await picker.getByRole('button', { name: /nobody/i }).click()
    await expect(picker).toHaveCount(0)
    await expect(
      visiblePage(alice).getByTestId(`m4-assign-${item}`).getByTestId('user-avatar'),
    ).toHaveCount(0)

    await ctxAlice.close()
    await ctxBob.close()
  })

  /**
   * E2E-M25-05 (FR-7.5/FR-7.7, was E2E-M4-133): a task is handed over from
   * its own seat, the way a row is (E2E-M4-90) — and the assignee is told,
   * sees it on the task, and finds it named on M1.
   *
   * It lives on M25 (FR-7.7): the trip's own tasks are written and worked
   * there, and M4 keeps only the preparations still due before the trip.
   *
   * Two accounts are the whole point: the seat is absent where nobody else
   * can be picked (E2E-M25-03), and „I was told" needs a second person.
   *
   * Mira is logged in by this case alone (mockIdp.mjs): a notice an earlier
   * case left unread on a shared account is shown again first (G-23).
   */
  test('E2E-M25-05: a task is handed to the other account from its seat, and they are told', async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Sarek ${id}`
    const task = `Pflanzen giessen ${id}`

    const ctxMira = await browser.newContext()
    const mira = await loginAs(ctxMira, 'mira')
    const ctxAlice = await browser.newContext()
    const alice = await loginAs(ctxAlice, 'alice')

    const tripPath = await createTripViaWizard(alice, { name: trip })
    await tripAction(alice, 'start')
    await addOwnTask(alice, task, 'during')
    await shareWith(alice, tripPath, ACCOUNT_NAMES.mira)

    const subscribedMira = watchSubscribed(mira)
    await mira.goto(tripPath)
    await subscribedMira
    const mirasSection = await openTasks(mira, 'during')
    const mirasTask = mirasSection.getByTestId(`trip-task-${task}`)
    await expect(mirasTask).toBeVisible()

    // An unassigned task carries the empty seat, as an unassigned row does.
    await alice.goto(tripPath)
    const section = await openTasks(alice, 'during')
    const seat = section.getByTestId(`trip-task-assign-${task}`)
    await expect(seat).toBeVisible()
    await expect(seat.getByTestId('user-avatar')).toHaveCount(0)

    // The picker is the row's, with one difference that is the rule: a task
    // of the trip itself can be taken on oneself, so Alice is offered too — a row's picker
    // leaves her out (FR-25.20).
    await seat.click()
    const picker = alice.locator('ion-action-sheet')
    await expect(picker).toBeVisible()
    await expect(picker.getByRole('button', { name: ACCOUNT_NAMES.alice })).toBeVisible()
    await picker.getByRole('button', { name: ACCOUNT_NAMES.mira }).click()
    await expect(picker).toHaveCount(0)
    await expect(seat.getByTestId('user-avatar')).toHaveAttribute('aria-label', ACCOUNT_NAMES.mira)

    // FR-6.2: Mira is told, in the delegation's words, naming the task.
    const notice = mira.locator('ion-toast').filter({ hasText: task })
    await expect(notice).toContainText(ACCOUNT_NAMES.alice)

    // …and her own screen names her on the task, from the server's copy.
    await expect(
      mirasTask.getByTestId(`trip-task-assign-${task}`).getByTestId('user-avatar'),
    ).toHaveAttribute('aria-label', ACCOUNT_NAMES.mira)

    // Dismissed, the notice is read, so the case leaves none for her next
    // login to replay. Only now, because its *Open* leaves M25.
    await dismissNotice(mira, notice)

    // M1 reports it: the open task carries whose job it is.
    await mira.goto(PATH.dashboard)
    await expect(
      visiblePage(mira).getByTestId(`dashboard-trip-task-assignee-${task}`),
    ).toContainText(ACCOUNT_NAMES.mira)

    await ctxAlice.close()
    await ctxMira.close()
  })

  /**
   * E2E-M6-37 (FR-30.12): a purchase is handed to the other account from its
   * seat at the row's edge, the way a task is (E2E-M25-05) — Jonas is told,
   * sees himself named on the entry, and *Meine* keeps it for him.
   *
   * The packing list's own buy lines carry no seat: whose they are is the
   * packing list's question, asked on M4.
   *
   * Jonas is logged in by this case alone (mockIdp.mjs). On a shared account
   * the notice an earlier case left unread comes back on the `goto` below and
   * holds the top of the screen for its six seconds (G-23), with this one
   * waiting behind it past the assertion's five.
   */
  test('E2E-M6-37: a purchase is handed to the other account from its seat, and they are told @shopping', async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Abisko ${id}`
    const entry = `Brot ${id}`
    const other = `Milch ${id}`

    const ctxJonas = await browser.newContext()
    const jonas = await loginAs(ctxJonas, 'jonas')
    const ctxAlice = await browser.newContext()
    const alice = await loginAs(ctxAlice, 'alice')

    const tripPath = await createTripViaWizard(alice, { name: trip })
    await shareWith(alice, tripPath, ACCOUNT_NAMES.jonas)
    await alice.goto(tripPath)
    const aliceM6 = await openShopping(alice)
    for (const name of [entry, other]) {
      await aliceM6.getByTestId('m6-add-input').locator('input').fill(name)
      await aliceM6.getByTestId('m6-add-submit').click()
      await expect(aliceM6.getByTestId('m6-row').filter({ hasText: name })).toBeVisible()
    }

    const subscribedJonas = watchSubscribed(jonas)
    await jonas.goto(tripPath)
    await subscribedJonas
    const jonasM6 = await openShopping(jonas)
    await expect(jonasM6.getByTestId('m6-row').filter({ hasText: entry })).toBeVisible()

    // An entry nobody has yet carries the empty seat, and stays one line.
    const seat = aliceM6.getByTestId(`m6-row-assign-${entry}`)
    await expect(seat).toBeVisible()
    await expect(seat.getByTestId('user-avatar')).toHaveCount(0)
    await expect(aliceM6.getByTestId(`m6-row-facts-${entry}`)).toHaveCount(0)

    await seat.click()
    const picker = alice.locator('ion-action-sheet')
    await expect(picker).toBeVisible()
    await picker.getByRole('button', { name: ACCOUNT_NAMES.jonas }).click()
    await expect(picker).toHaveCount(0)
    await expect(seat.getByTestId('user-avatar')).toHaveAttribute('aria-label', ACCOUNT_NAMES.jonas)

    // FR-6.2: Jonas is told, in the delegation's words, naming the entry.
    const notice = jonas.locator('ion-toast').filter({ hasText: entry })
    await expect(notice).toContainText(ACCOUNT_NAMES.alice)
    // FR-30.12: its *Open* leads to the list he already stands on. Dismissed,
    // it is read, so the case leaves no notice for his next login to replay.
    await dismissNotice(jonas, notice)

    // His own list names him on it, from the server's copy…
    await expect(
      jonasM6.getByTestId(`m6-row-assign-${entry}`).getByTestId('user-avatar'),
    ).toHaveAttribute('aria-label', ACCOUNT_NAMES.jonas)
    // …and *Meine* keeps exactly what is his.
    const mine = jonasM6.getByTestId('m6-mine')
    await mine.click()
    await expect(mine).toHaveAttribute('aria-pressed', 'true')
    await expect(jonasM6.getByTestId('m6-row')).toHaveCount(1)
    await expect(jonasM6.getByTestId('m6-row')).toContainText(entry)

    await ctxAlice.close()
    await ctxJonas.close()
  })

  /**
   * E2E-M25-18 (FR-7.14): a task with nothing to say under its words is one
   * line even where it can be handed over — the seat sits at the row's edge,
   * as on M6, so a task row and a shopping row are the same height.
   *
   * Only a trip with two people shows a seat at all (G-8), so this lives in
   * the unit with two accounts.
   */
  test('E2E-M25-18: a task row with its seat is as tall as a shopping row @shopping', async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Kebnekaise ${id}`
    const task = `Pass holen ${id}`
    const entry = `Sonnencreme ${id}`

    const ctxBob = await browser.newContext()
    await loginAs(ctxBob, 'bob')
    const ctxAlice = await browser.newContext()
    const alice = await loginAs(ctxAlice, 'alice')

    const tripPath = await createTripViaWizard(alice, { name: trip })
    await shareWith(alice, tripPath, ACCOUNT_NAMES.bob)
    await alice.goto(tripPath)
    await addOwnTask(alice, task)

    const section = await openTasks(alice, 'before')
    const row = section.getByTestId(`trip-task-${task}`)
    await expect(row.getByTestId(`trip-task-assign-${task}`)).toBeVisible()
    await expect(row.getByTestId(`trip-task-facts-${task}`)).toHaveCount(0)
    const taskHeight = (await row.boundingBox())!.height

    const m6 = await openShopping(alice)
    await m6.getByTestId('m6-add-input').locator('input').fill(entry)
    await m6.getByTestId('m6-add-submit').click()
    const shopRow = m6.getByTestId('m6-row').filter({ hasText: entry })
    await expect(shopRow.getByTestId(`m6-row-assign-${entry}`)).toBeVisible()
    // Equal to the rendered pixel, not to the float: a row that starts on a
    // fractional y measures 47.99997 where its twin measures 48, the same
    // height on screen.
    expect(Math.abs((await shopRow.boundingBox())!.height - taskHeight)).toBeLessThan(0.5)

    await ctxAlice.close()
    await ctxBob.close()
  })

  /**
   * E2E-M22-13 (FR-2.5, ADR-058): M22 records which account a traveller is,
   * and the server keeps it.
   *
   * The `server` project is the only one that can ask this at all: the
   * picker offers `trip_members` and nothing else, and a trip with one
   * member — every Local and Single-User one — renders no control (G-8).
   *
   * The reload is the whole assertion. The link is written optimistically
   * like every other row edit, so the value standing straight after the tap
   * says only that the screen painted it; a link the server refused
   * (`not_a_trip_member`) is rolled back (ADR-031), and what survives a
   * reload is therefore what the instance accepted rather than what this
   * device drew.
   */
  test('E2E-M22-13: a traveller is recorded as an account, and the instance keeps it', async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Vercors ${id}`

    // Bob logs in first: the directory carries an account once the IdP has
    // vouched for it, and Alice can only share with somebody who is there.
    const ctxBob = await browser.newContext()
    await loginAs(ctxBob, 'bob')
    const ctxAlice = await browser.newContext()
    const alice = await loginAs(ctxAlice, 'alice')

    const tripPath = await createTripViaWizard(alice, {
      name: trip,
      travelers: ['Bo'],
    })
    await shareWith(alice, tripPath, ACCOUNT_NAMES.bob)

    await alice.goto(`${tripPath}/edit`)
    const roster = visiblePage(alice).getByTestId('traveler-row-Bo')
    await expect(roster).toBeVisible()

    // `.select-text` is the *rendered value*, and reading anything wider is
    // how this case was false-green for an hour: an `ion-select`'s own text
    // content is its whole option list, so „contains Bob" was satisfied by
    // the choice being offered rather than by its being taken.
    const link = roster.locator('ion-select .select-text')

    // Before the pick the row says the traveller is nobody's account, which
    // is what makes the assertion after it a change rather than a coincidence.
    await expect(link).toHaveText('No account')

    await roster.locator('ion-select').click()
    await alice
      .locator('ion-popover ion-select-popover ion-item')
      .filter({ hasText: ACCOUNT_NAMES.bob })
      .click()
    await expect(link).toHaveText(ACCOUNT_NAMES.bob)
    await writesLanded(alice)

    await alice.reload()
    await expect(
      visiblePage(alice).getByTestId('traveler-row-Bo').locator('ion-select .select-text'),
    ).toHaveText(ACCOUNT_NAMES.bob)

    await ctxAlice.close()
    await ctxBob.close()
  })

  /**
   * E2E-M22-14 (FR-2.5): the add row records the account in the same act as
   * the name.
   *
   * The reload is the assertion for the same reason as in E2E-M22-13: the
   * link is optimistic, and only what survives the reload is what the
   * instance accepted. This case additionally proves the *order* the client
   * writes in — the link is a second mutation after the rows FR-27.4
   * generates — because a link that had ridden on the insert would be
   * refused by nothing here and would merely notify the account once per
   * generated row, which no assertion in the browser can see.
   */
  test('E2E-M22-14: a traveller can be added as an account in one act', async ({ browser }) => {
    const id = uniq()
    const trip = `Chartreuse ${id}`

    const ctxBob = await browser.newContext()
    await loginAs(ctxBob, 'bob')
    const ctxAlice = await browser.newContext()
    const alice = await loginAs(ctxAlice, 'alice')

    const tripPath = await createTripViaWizard(alice, {
      name: trip,
      travelers: ['Bo'],
    })
    await shareWith(alice, tripPath, ACCOUNT_NAMES.bob)

    await alice.goto(`${tripPath}/edit`)
    const page = visiblePage(alice)
    const addLink = page.getByTestId('traveler-add-link')
    await expect(addLink).toBeVisible()

    // Picked before the name is typed, which is the order the control is
    // built for: the account is a property of the person being added, not a
    // correction made afterwards.
    await addLink.click()
    await alice
      .locator('ion-popover ion-select-popover ion-item')
      .filter({ hasText: ACCOUNT_NAMES.bob })
      .click()
    await page.getByTestId('traveler-add-input').locator('input').fill('Kim')
    await page.getByTestId('traveler-add').click()

    const kim = page.getByTestId('traveler-row-Kim')
    await expect(kim).toBeVisible()
    // `.select-text` is the rendered value; an `ion-select`'s own text is its
    // whole option list and would read „Bob" before anything was picked.
    await expect(kim.locator('ion-select .select-text')).toHaveText(ACCOUNT_NAMES.bob)
    // And the picker is back at nobody for the next person.
    await expect(addLink.locator('.select-text')).toHaveText('No account')
    await writesLanded(alice)

    await alice.reload()
    await expect(
      visiblePage(alice).getByTestId('traveler-row-Kim').locator('ion-select .select-text'),
    ).toHaveText(ACCOUNT_NAMES.bob)

    await ctxAlice.close()
    await ctxBob.close()
  })

  /**
   * E2E-M16-05, the server leg (FR-13.4, ADR-106): the local leg
   * (`series.spec.ts`) proves the lead and its day; what only server mode
   * can add is the seat — G-8 hides the picker and the row's seat slot
   * entirely while the directory is empty, so this leg's whole promise is
   * that picking Bob fills the seat with him, read back after a reload.
   * Bob logs in first so he is in the directory Alice's picker offers.
   */
  test('E2E-M16-05: a series task takes an assignee from the instance directory', async ({
    browser,
  }) => {
    const id = uniq()
    const series = `Vinschgau ${id}`

    const ctxBob = await browser.newContext()
    await loginAs(ctxBob, 'bob')
    const ctxAlice = await browser.newContext()
    const alice = await loginAs(ctxAlice, 'alice')

    await createTripViaWizard(alice, { name: `${series} 2026`, series })
    await openSeries(alice, series)
    await addSeriesTask(alice, 'Check the pass road', 7, ACCOUNT_NAMES.bob)

    const row = visiblePage(alice)
      .getByTestId('m16-task-row')
      .filter({ hasText: 'Check the pass road' })
    await expect(row.getByTestId('m16-task-seat').getByTestId('user-avatar')).toHaveAttribute(
      'aria-label',
      ACCOUNT_NAMES.bob,
    )

    await writesLanded(alice)
    await openSeries(alice, series)
    const reread = visiblePage(alice)
      .getByTestId('m16-task-row')
      .filter({ hasText: 'Check the pass road' })
    await expect(reread.getByTestId('m16-task-seat').getByTestId('user-avatar')).toHaveAttribute(
      'aria-label',
      ACCOUNT_NAMES.bob,
    )

    await ctxAlice.close()
    await ctxBob.close()
  })

  /**
   * E2E-M3-26, the server half (FR-13.4, ADR-106): the local leg
   * (`trip-composition.spec.ts`) proves the count and the dedup; what only
   * server mode can add is the seat a series task's default assignee takes
   * once materialised — survived only because Bob is a member of *this*
   * trip's own wizard roster, not merely an account who exists somewhere
   * (`materializeSeriesTasks`'s `tripMemberUserIds`), so he is linked and
   * shared on step 2 before the composition step reads him.
   */
  test("E2E-M3-26: a series task's default assignee is a member and sits in the seat", async ({
    browser,
  }) => {
    const id = uniq()
    const series = `Lenzerheide ${id}`
    const task = `Book the hut ${id}`

    const ctxBob = await browser.newContext()
    await loginAs(ctxBob, 'bob')
    const ctxAlice = await browser.newContext()
    const alice = await loginAs(ctxAlice, 'alice')

    await createTripViaWizard(alice, { name: `${series} 2026`, series })
    await openSeries(alice, series)
    await addSeriesTask(alice, task, 7, ACCOUNT_NAMES.bob)

    await alice.goto(PATH.newTrip)
    await fillIonic(visiblePage(alice).getByTestId('wizard-name'), `${series} 2027`)
    await visiblePage(alice).getByTestId('wizard-more').click()
    await visiblePage(alice).getByTestId('wizard-series').click()
    const seriesPopover = alice.locator('ion-popover ion-select-popover')
    await expect(seriesPopover).toBeVisible()
    await seriesPopover.locator('ion-item').filter({ hasText: series }).click()
    await expect(alice.locator('ion-popover')).toHaveCount(0)
    await alice.getByTestId('wizard-next').click()

    // Step 2: Bob joins this trip's own roster, which is what the
    // composition step reads — the task he was handed on the series profile
    // is not enough on its own.
    await expect(alice.getByTestId('wizard-step-2')).toBeVisible()
    await visiblePage(alice).getByTestId('wizard-share-add').click()
    const sharePopover = alice.locator('ion-popover ion-select-popover')
    await expect(sharePopover).toBeVisible()
    await sharePopover.locator('ion-item').filter({ hasText: ACCOUNT_NAMES.bob }).click()
    await expect(alice.locator('ion-popover')).toHaveCount(0)
    await alice.getByTestId('wizard-next').click()

    await expect(alice.getByTestId('wizard-step-3')).toBeVisible()
    await expect(visiblePage(alice).getByTestId('wizard-series-task-count')).toContainText('1')
    await alice.getByTestId('wizard-next').click()

    await expect(alice.getByTestId('wizard-step-4')).toBeVisible()
    await alice.getByTestId('wizard-create').click()
    await expectTripOpen(alice, `${series} 2027`)
    await writesLanded(alice)

    const row = (await openTasks(alice, 'before')).getByTestId(`trip-task-${task}`)
    await expect(
      row.getByTestId(`trip-task-assign-${task}`).getByTestId('user-avatar'),
    ).toHaveAttribute('aria-label', ACCOUNT_NAMES.bob)

    await ctxAlice.close()
    await ctxBob.close()
  })

  /**
   * E2E-G3-04 (FR-25.21, G-3): the for-whom strip is frozen by a claim on
   * **any** instance of the item, and says whose.
   *
   * The claim is taken on one child row and the editor is opened from a
   * *different*, unclaimed one — which is the whole point: a conversion
   * rewrites the claimed row too, so a lock read off the row the sheet was
   * opened from answers a narrower question than the write asks. That is also
   * why the sheet has to name the holder itself: M5's own G-3 banner is
   * absent on an unclaimed row, and the editor is a modal above M5 anyway.
   *
   * The positive signal is the same sheet after Alice gives the row back —
   * a frozen editor and a broken one look identical from outside.
   */
  test('E2E-G3-04: a claim on one instance freezes the for-whom strip on another', async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Elba ${id}`
    const item = `Kurze-Hosen-${id}`

    const ctxBob = await browser.newContext()
    const bob = await loginAs(ctxBob, 'bob')
    const ctxAlice = await browser.newContext()
    const alice = await loginAs(ctxAlice, 'alice')

    const tripPath = await createTripViaWizard(alice, {
      name: trip,
      travelers: ['Andy', 'Leonardo'],
    })
    await quickAddItem(alice, item)
    await makePerPerson(alice, item, ['Andy', 'Leonardo'])
    await shareWith(alice, tripPath, ACCOUNT_NAMES.bob)

    const subscribedBob = watchSubscribed(bob)
    await bob.goto(tripPath)
    // FR-25.23: the cluster is shut on arrival, and the fold is per device —
    // both of them have to open it before a traveler's own row exists.
    await openCluster(bob, item)
    await expect(visiblePage(bob).getByTestId(`m4-child-${item}-Leonardo`)).toBeVisible()
    await subscribedBob

    await alice.goto(tripPath)
    await openCluster(alice, item)
    await claimRow(alice, `m4-child-${item}-Andy`)

    // Bob opens M5 from Leonardo's row: unclaimed, so M5 itself is
    // not locked — asserted, because a locked M5 would make the rest of this
    // case prove a row-scoped rule instead of the any-instance one.
    const leonardo = visiblePage(bob).getByTestId(`m4-child-${item}-Leonardo`)
    await leonardo.click()
    await expect(bob.getByTestId('m5-sheet')).toBeVisible()
    await expect(bob.getByTestId('m5-lock')).toHaveCount(0)
    const strip = bob.getByTestId(`for-whom-strip-${FOR_WHOM_M5}`)
    await expect(strip).toBeVisible()

    // G-3, one surface deeper than M5's own banner: the reason is on the
    // screen and it carries Alice's name.
    const lock = bob.getByTestId(`for-whom-lock-${FOR_WHOM_M5}`)
    const more = bob.getByTestId(`for-whom-plus-${FOR_WHOM_M5}-Leonardo`)
    await expect(lock).toContainText(ACCOUNT_NAMES.alice)
    await expect(bob.getByTestId(`for-whom-shared-${FOR_WHOM_M5}`)).toBeDisabled()
    await expect(more).toBeDisabled()

    // FR-5.7: a claim ends by decision. Alice gives the row back, and Bob's
    // open strip becomes operable without being reopened.
    await releaseRow(alice, `m4-child-${item}-Andy`)

    await expect(lock).toHaveCount(0)
    await more.click()
    await expect(bob.getByTestId(`for-whom-qty-${FOR_WHOM_M5}-Leonardo`)).toHaveText('2')

    await ctxAlice.close()
    await ctxBob.close()
  })

  /**
   * E2E-M3-24 (FR-2.5, FR-4.5): a traveler picked from the accounts in M3 is
   * a collaborator of the trip at once — no separate share step. The proof is
   * on Bob's screen: he opens a trip Alice never shared through the roster.
   */
  test('E2E-M3-24: an account added as a traveler in the wizard is a member of the new trip', async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Wallis ${id}`

    const ctxBob = await browser.newContext()
    const bob = await loginAs(ctxBob, 'bob')
    const ctxAlice = await browser.newContext()
    const alice = await loginAs(ctxAlice, 'alice')

    await alice.goto(PATH.newTrip)
    await alice.getByTestId('wizard-name').locator('input').fill(trip)
    await alice.getByTestId('wizard-next').click()
    await expect(alice.getByTestId('wizard-step-2')).toBeVisible()

    await alice.getByTestId('wizard-add-account-traveler').click()
    await alice
      .locator('ion-popover ion-select-popover ion-item')
      .filter({ hasText: ACCOUNT_NAMES.bob })
      .click()
    // The row carries the account's name and the role a share would.
    await expect(alice.getByTestId('wizard-traveler-name').last().locator('input')).toHaveValue(
      ACCOUNT_NAMES.bob,
    )
    await expect(alice.getByTestId('wizard-traveler-role')).toBeVisible()

    await alice.getByTestId('wizard-next').click()
    await expect(alice.getByTestId('wizard-step-3')).toBeVisible()
    await alice.getByTestId('wizard-next').click()
    await expect(alice.getByTestId('wizard-step-4')).toBeVisible()
    await alice.getByTestId('wizard-create').click()
    await expectTripOpen(alice, trip)
    await writesLanded(alice)
    const tripPath = new URL(alice.url()).pathname

    await alice.goto(`${tripPath}/members`)
    await expect(visiblePage(alice).getByTestId(`member-row-${ACCOUNT_NAMES.bob}`)).toBeVisible()

    const subscribedBob = watchSubscribed(bob)
    await bob.goto(tripPath)
    await expectTripOpen(bob, trip)
    await subscribedBob

    await ctxAlice.close()
    await ctxBob.close()
  })

  /**
   * E2E-M17-18 (FR-2.5a): a default traveller picked from the accounts in M17
   * comes back in M3's step 2 as that account — linked and a member, like a
   * traveller picked there. The pick is device-local, so it is made in the same
   * context that then opens the wizard.
   */
  test('E2E-M17-18: an account picked as a default traveller starts the wizard as that account', async ({
    browser,
  }) => {
    // Bob signs in first: the directory lists only accounts that have.
    const ctxBob = await browser.newContext()
    await loginAs(ctxBob, 'bob')
    const ctxAlice = await browser.newContext()
    const alice = await loginAs(ctxAlice, 'alice')

    await alice.goto(PATH.settings)
    await alice.getByTestId('default-traveler-user').click()
    await alice
      .locator('ion-popover ion-select-popover ion-item')
      .filter({ hasText: ACCOUNT_NAMES.bob })
      .click()
    await expect(alice.getByTestId(`default-traveler-remove-${ACCOUNT_NAMES.bob}`)).toBeVisible()

    await alice.goto(PATH.newTrip)
    await alice.getByTestId('wizard-name').locator('input').fill(`Bündner ${uniq()}`)
    await alice.getByTestId('wizard-next').click()
    await expect(alice.getByTestId('wizard-step-2')).toBeVisible()
    await expect(alice.getByTestId('wizard-traveler-name').locator('input')).toHaveValue(
      ACCOUNT_NAMES.bob,
    )
    await expect(alice.getByTestId('wizard-traveler-role')).toBeVisible()

    await ctxAlice.close()
    await ctxBob.close()
  })

  /**
   * E2E-M10-29 (FR-1.9): an item's default assignee, set in M10, reaches M3.
   *
   * Bob is chosen on the item, and on step 2 Alice records her traveler "Bob"
   * as Bob's account — then the review row for that item names Bob and is
   * *not* labelled per person (it is a trip-global row that was handed over,
   * not a fan-out). The unlinked half is a unit case (`instantiate.spec.ts`).
   */
  test('E2E-M10-29: an item assigned to Bob in M10 arrives on his linked traveler in the wizard', async ({
    browser,
  }) => {
    const id = uniq()
    const item = `Drohne ${id}`

    // Bob has to have logged in once to be in the directory Alice picks from.
    const ctxBob = await browser.newContext()
    await loginAs(ctxBob, 'bob')
    const ctxAlice = await browser.newContext()
    const alice = await loginAs(ctxAlice, 'alice')

    await alice.goto(PATH.newItem)
    await fillIonic(visiblePage(alice).getByTestId('m10-name'), item)
    await visiblePage(alice).getByTestId('m10-assignee').click()
    await alice
      .locator('ion-popover ion-select-popover ion-item')
      .filter({ hasText: ACCOUNT_NAMES.bob })
      .click()
    await commitNewItem(alice, item)
    // Settled on the saved item: the choice survived the create, which a
    // draft that was dropped on the way would not have.
    await expect(visiblePage(alice).getByTestId('m10-assignee')).toContainText(ACCOUNT_NAMES.bob)
    await writesLanded(alice)

    await alice.goto(PATH.newTrip)
    await fillIonic(visiblePage(alice).getByTestId('wizard-name'), `Reise ${id}`)
    await alice.getByTestId('wizard-next').click()
    await expect(alice.getByTestId('wizard-step-2')).toBeVisible()
    await alice.getByTestId('wizard-add-traveler').click()
    await fillIonic(alice.getByTestId('wizard-traveler-name').last(), ACCOUNT_NAMES.bob)
    await visiblePage(alice).getByTestId('wizard-share-add').click()
    await alice
      .locator('ion-popover ion-select-popover ion-item')
      .filter({ hasText: ACCOUNT_NAMES.bob })
      .click()
    // The share popover must be gone, or the account popover opens beside it and
    // the option below matches twice.
    await expect(alice.locator('ion-popover')).toHaveCount(0)
    await visiblePage(alice).getByTestId('wizard-traveler-account').click()
    await alice
      .locator('ion-popover ion-select-popover ion-item')
      .filter({ hasText: ACCOUNT_NAMES.bob })
      .click()
    await alice.getByTestId('wizard-next').click()

    await expect(alice.getByTestId('wizard-step-3')).toBeVisible()
    await alice.getByTestId('wizard-item-search').fill(item)
    await alice
      .getByTestId(/^wizard-item-suggestion-/)
      .first()
      .click()
    await alice.getByTestId('wizard-next').click()

    await expect(alice.getByTestId('wizard-step-4')).toBeVisible()
    const row = visiblePage(alice).getByTestId('wizard-review-row').filter({ hasText: item })
    await expect(row).toContainText(ACCOUNT_NAMES.bob)
    await expect(row).not.toContainText(/per person/i)

    await ctxAlice.close()
    await ctxBob.close()
  })

  /**
   * E2E-M9-27 (FR-1.9 over FR-24.9): the default assignee, set for several
   * inventory rows at once.
   *
   * Server Mode is the only place the action exists at all — G-8 hides it
   * where the directory holds fewer than two accounts, which is every Local
   * and Single-User instance — so this is where both halves are asserted: the
   * action is *offered*, and what it writes is on the rows afterwards. The
   * rows are picked by name rather than with „All N", because master data is
   * instance-wide and the inventory carries every other case's items too.
   */
  test('E2E-M9-27: several inventory rows are assigned to Bob in one act', async ({ browser }) => {
    const id = uniq()
    const items = [`Zeltheringe ${id}`, `Zeltstangen ${id}`]

    // Bob has to have logged in once to be in the directory Alice picks from.
    const ctxBob = await browser.newContext()
    await loginAs(ctxBob, 'bob')
    const ctxAlice = await browser.newContext()
    const alice = await loginAs(ctxAlice, 'alice')

    for (const name of items) {
      await alice.goto(PATH.newItem)
      await fillIonic(visiblePage(alice).getByTestId('m10-name'), name)
      await commitNewItem(alice, name)
      // Nobody, until the batch says otherwise — the assertion below is only
      // worth making because this one holds first. `.select-text` is the
      // rendered *value*; an `ion-select`'s own text is its whole option list,
      // which names Bob before anything has been written (E2E-M22-13).
      await expect(
        visiblePage(alice).getByTestId('m10-assignee').locator('.select-text'),
      ).toHaveText('Nobody')
    }
    await writesLanded(alice)

    // In-app rather than `goto`: a fresh load of a tab route in Server Mode
    // comes up on the dashboard, and the case would then be filling a search
    // field that is not on screen. The rail, not the tab bar — this project
    // runs at desktop width, where G-9 hands navigation to the rail.
    const openInventory = async () => {
      await alice.getByTestId('rail-items').click()
      await expect(visiblePage(alice).getByTestId('items-search-input')).toBeVisible()
      await visiblePage(alice).getByTestId('items-search-input').fill(id)
    }

    const list = visiblePage(alice)
    await openInventory()
    await expect(list.getByTestId('m9-row')).toHaveCount(2)

    await holdRow(list, items[0]!)
    for (const name of items.slice(1)) await list.getByTestId(`m9-row-check-${name}`).click()
    await expect(alice.getByTestId('m9-select-count')).toContainText('2')

    await list.getByTestId('m9-bulk-more').click()
    await alice.locator('ion-action-sheet').getByText('Usually assigned to').click()
    await expect(alice.getByTestId('m9-bulk-assignee-sheet')).toHaveAttribute(
      'data-presented',
      'true',
    )
    await alice.getByTestId(`m9-bulk-assignee-${ACCOUNT_NAMES.bob}`).click()
    await expect(alice.getByTestId('m9-selbar')).toHaveCount(0)
    await writesLanded(alice)

    for (const name of items) {
      await list.getByTestId('m9-row').filter({ hasText: name }).click()
      await expect(alice.getByTestId('header-title')).toHaveText(name)
      await expect(
        visiblePage(alice).getByTestId('m10-assignee').locator('.select-text'),
      ).toHaveText(ACCOUNT_NAMES.bob)
      await alice.getByTestId('header-back').click()
      await openInventory()
    }

    await ctxAlice.close()
    await ctxBob.close()
  })

  /**
   * E2E-M9-29 (FR-1.9 over FR-24.4/24.7): the inventory *shows* who an item
   * is usually for, and finds it by that name.
   *
   * Read only by opening the item, the flag would answer „was ist
   * üblicherweise meins?" one editor at a time across an inventory of two
   * hundred rows. Server Mode again, and for the same G-8 reason as
   * E2E-M9-27: the property is not offered where there is only one account,
   * so the toggle's own presence is part of what is asserted.
   *
   * Three claims, each needing the one before it: the toggle exists, the row
   * carries the name once it is on, and the search reaches the same row
   * through that name. The **second** item stays unassigned throughout, or
   * „the name is on the row" would be satisfied by a list that printed it on
   * every row.
   */
  test('E2E-M9-29: the inventory names who an item is usually for, and finds it by that name', async ({
    browser,
  }) => {
    const id = uniq()
    const mine = `Stirnlampe ${id}`
    const nobodys = `Zeltunterlage ${id}`

    const ctxBob = await browser.newContext()
    await loginAs(ctxBob, 'bob')
    const ctxAlice = await browser.newContext()
    const alice = await loginAs(ctxAlice, 'alice')

    for (const name of [mine, nobodys]) {
      await alice.goto(PATH.newItem)
      await fillIonic(visiblePage(alice).getByTestId('m10-name'), name)
      await commitNewItem(alice, name)
    }
    // Only the first one gets an account, in M10's own field.
    await alice.goto(PATH.items)
    await visiblePage(alice).getByTestId('items-search-input').fill(mine)
    await visiblePage(alice).getByTestId('m9-row').filter({ hasText: mine }).click()
    await expect(alice.getByTestId('header-title')).toHaveText(mine)
    await visiblePage(alice).getByTestId('m10-assignee').click()
    await alice
      .locator('ion-popover ion-select-popover ion-item')
      .filter({ hasText: ACCOUNT_NAMES.bob })
      .click()
    await expect(visiblePage(alice).getByTestId('m10-assignee')).toContainText(ACCOUNT_NAMES.bob)
    await writesLanded(alice)

    const openInventory = async (query: string) => {
      await alice.getByTestId('rail-items').click()
      await expect(visiblePage(alice).getByTestId('items-search-input')).toBeVisible()
      await visiblePage(alice).getByTestId('items-search-input').fill(query)
    }
    const list = visiblePage(alice)
    await openInventory(id)
    await expect(list.getByTestId('m9-row')).toHaveCount(2)
    // Lean by default (FR-24.4): nothing says it until the device asks.
    await expect(list.getByTestId('m9-row-assignee')).toHaveCount(0)

    const view = await openViewSheet(alice)
    await view.getByTestId('m9-property-assignee').click()
    await view.getByTestId('m9-filter-apply').click()
    await expect(view).not.toHaveAttribute('data-presented', 'true')

    // One row names Bob; the other names nobody rather than „Nobody".
    await expect(list.getByTestId('m9-row-assignee')).toHaveCount(1)
    await expect(
      list.getByTestId('m9-row').filter({ hasText: mine }).getByTestId('m9-row-assignee'),
    ).toContainText(ACCOUNT_NAMES.bob)

    // FR-24.7's fourth field: the account's name is a query, which is what
    // stands in for a filter by account. Asserted as *this* pair and not as a
    // total, because master data is instance-wide and the `server` project
    // shares one database — E2E-M9-27 hands Bob two more items, and a count
    // would make this case depend on how many of its neighbours ran first.
    await openInventory(ACCOUNT_NAMES.bob)
    await expect(list.getByTestId('m9-row').filter({ hasText: mine })).toHaveCount(1)
    await expect(list.getByTestId('m9-row').filter({ hasText: nobodys })).toHaveCount(0)

    await ctxAlice.close()
    await ctxBob.close()
  })

  /**
   * E2E-M4-130 (FR-5.1, FR-25.25): the late-packer flag is trip state, not a
   * view preference — what Alice marks „pack later" is marked for Bob too.
   *
   * No other case has a second account look at the flag. It is asserted three
   * ways: live on Bob's open screen, after his reload (the server's copy
   * rather than a socket frame), and in the clearing direction, because a flag
   * that could only be set would strand a row as „later".
   */
  test("E2E-M4-130: a late-packer flag set by one account shows on the other's screen", async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Spaeter ${id}`
    const item = `Spaetpacker-${id}`

    const ctxBob = await browser.newContext()
    const bob = await loginAs(ctxBob, 'bob')
    const ctxAlice = await browser.newContext()
    const alice = await loginAs(ctxAlice, 'alice')
    const tripPath = await createTripViaWizard(alice, { name: trip })
    await quickAddItem(alice, item)
    await shareWith(alice, tripPath, ACCOUNT_NAMES.bob)

    const subscribedBob = watchSubscribed(bob)
    await bob.goto(tripPath)
    await expect(visiblePage(bob).getByTestId(`m4-row-${item}`)).toBeVisible()
    await subscribedBob
    const bobsFlag = visiblePage(bob).getByTestId(`m4-row-${item}`).getByTestId('row-late')
    await expect(bobsFlag).toHaveCount(0)

    await alice.goto(tripPath)
    await openRowMenu(alice, item)
    await chooseInRowMenu(alice, /late packer on/i)
    await expect(
      visiblePage(alice).getByTestId(`m4-row-${item}`).getByTestId('row-late'),
    ).toBeVisible()

    await expect(bobsFlag).toBeVisible()
    await bob.reload()
    await expect(bobsFlag).toBeVisible()

    await openRowMenu(alice, item)
    await chooseInRowMenu(alice, /late packer off/i)
    await expect(bobsFlag).toHaveCount(0)

    await ctxAlice.close()
    await ctxBob.close()
  })

  /**
   * E2E-G23-01: two notices arrive together — the unread burst a login finds —
   * and the top of the screen shows them one at a time. The first is not laid
   * under the second: its *Open* is reached and leads to its row, and only
   * then does the second appear, its own *Open* reachable in turn.
   *
   * Both are handed over while Gina is away, so the burst is a fact on the
   * server before her second login fetches it, rather than a race between two
   * pings and a six-second toast. `data-waiting` is the signal that the second
   * has arrived and is being held back, not merely not yet there.
   */
  test('E2E-G23-01: two notices in a row are shown one at a time, both Opens reached in turn', async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Vercors ${id}`
    const items = [`Seilbremse-${id}`, `Kletterhelm-${id}`]

    // Gina's first login creates her account, so she can be shared with.
    const ctxFirst = await browser.newContext()
    await loginAs(ctxFirst, 'gina')
    await ctxFirst.close()

    const ctxAlice = await browser.newContext()
    const alice = await loginAs(ctxAlice, 'alice')
    const tripPath = await createTripViaWizard(alice, { name: trip })
    for (const item of items) await quickAddItem(alice, item)
    await shareWith(alice, tripPath, ACCOUNT_NAMES.gina)
    await alice.goto(tripPath)
    for (const item of items) await assignTo(alice, item, ACCOUNT_NAMES.gina)
    await writesLanded(alice)

    const ctxGina = await browser.newContext()
    const gina = await loginAs(ctxGina, 'gina')

    // G-23: one toast on screen, the other counted behind it.
    const notices = gina.locator('ion-toast[data-presented]')
    const first = gina.locator('ion-toast[data-presented][data-waiting="1"]')
    await expect(first).toHaveCount(1)
    await expect(notices).toHaveCount(1)
    // The server decides which comes first; the case only needs them apart.
    const [firstItem, secondItem] =
      (await first.filter({ hasText: items[0]! }).count()) === 1 ? items : [items[1]!, items[0]!]
    await expect(first).toContainText(firstItem!)

    // FR-6.3/G-4: the first notice's *Open* is reachable and leads to its row.
    await dismissNotice(gina, first)
    await expect(itemDetail(gina).getByTestId('m5-sheet')).toContainText(firstItem!)

    // Only now the second, with nothing left behind it.
    const second = notices.filter({ hasText: secondItem! })
    await expect(second).toHaveAttribute('data-waiting', '0')
    await expect(notices).toHaveCount(1)
    await dismissNotice(gina, second)
    await expect(itemDetail(gina).getByTestId('m5-sheet')).toContainText(secondItem!)

    await ctxAlice.close()
    await ctxGina.close()
  })

  /**
   * E2E-G23-02: more notices than NOTIFICATION_BURST_LIMIT in one fetch are
   * one summary toast, not a minute of them in turn — and dismissing it marks
   * every one of them read. The four `/read` responses are the positive
   * signal for the second half: a summary whose dismissal marked nothing would
   * show the same toast and leave all four to come back on the next login.
   */
  test('E2E-G23-02: a burst of four notices is one summary toast, and its OK marks all four read', async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Verdon ${id}`
    const items = [1, 2, 3, 4].map((n) => `Expressschlinge${n}-${id}`)

    const ctxFirst = await browser.newContext()
    await loginAs(ctxFirst, 'hana')
    await ctxFirst.close()

    const ctxAlice = await browser.newContext()
    const alice = await loginAs(ctxAlice, 'alice')
    const tripPath = await createTripViaWizard(alice, { name: trip })
    for (const item of items) await quickAddItem(alice, item)
    await shareWith(alice, tripPath, ACCOUNT_NAMES.hana)
    await alice.goto(tripPath)
    for (const item of items) await assignTo(alice, item, ACCOUNT_NAMES.hana)
    await writesLanded(alice)

    const ctxHana = await browser.newContext()
    const reads: string[] = []
    const allRead = new Promise<void>((resolve) => {
      ctxHana.on('response', (r) => {
        if (!r.url().includes('/api/v1/notifications/') || !r.url().endsWith('/read')) return
        if (r.ok()) reads.push(r.url())
        if (reads.length === items.length) resolve()
      })
    })
    const hana = await loginAs(ctxHana, 'hana')

    const summary = hana.locator('ion-toast[data-presented]')
    await expect(summary).toHaveCount(1)
    await expect(summary).toContainText(`${items.length} new notifications`)
    await expect(summary).toHaveAttribute('data-waiting', '0')
    await expect(summary.getByRole('button', { name: /open/i })).toHaveCount(0)

    await summary.getByRole('button', { name: 'OK' }).click()
    await allRead
    expect(new Set(reads).size).toBe(items.length)

    await ctxAlice.close()
    await ctxHana.close()
  })
})

/** Hand a row to somebody through M5's *Zugewiesen an* picker (FR-25.19). */
async function assignTo(page: import('@playwright/test').Page, item: string, name: string) {
  await visiblePage(page).getByTestId(`m4-row-${item}`).getByRole('heading').click()
  await expect(page.getByTestId('m5-sheet')).toBeVisible()
  await page.getByTestId('m5-details').click()
  await page.getByTestId('m5-assignee').click()
  await page.locator('ion-popover ion-select-popover ion-item').filter({ hasText: name }).click()
  // The sheet's own avatar is the settled signal that the write landed.
  await expect(page.getByTestId('m5-sheet')).toContainText(name)
  // A select popover mid-dismiss still holds pointer-events:none and the focus
  // trap; a close click landing then is swallowed (E2E-M17-01 on a slow runner).
  await expect(page.locator('ion-popover ion-select-popover')).toHaveCount(0)
  await page.getByTestId('m5-close').click()
  await expect(page.getByTestId('m5-sheet')).toHaveCount(0)
}

/**
 * Claim a row through M4's press-and-hold menu (G-3, FR-25.17).
 *
 * Addressed by test id rather than by item name: a per-person item has no
 * `m4-row-<name>` at all — it is a cluster head with child rows, which is the
 * very shape E2E-G3-04 needs to claim one of.
 */
async function claimRow(page: import('@playwright/test').Page, testId: string) {
  await visiblePage(page).getByTestId(testId).dispatchEvent('contextmenu')
  await expect(page.locator('ion-action-sheet')).toBeVisible()
  await page
    .locator('ion-action-sheet')
    .getByRole('button', { name: /^pack$/i })
    .click()
  await expect(page.locator('ion-action-sheet')).toHaveCount(0)
}

/**
 * Turn a shared row into an FR-25.1 cluster through M5's for-whom strip
 * (FR-25.28).
 */
async function makePerPerson(
  page: import('@playwright/test').Page,
  item: string,
  travelers: string[],
) {
  await visiblePage(page).getByTestId(`m4-row-${item}`).click()
  await expect(page.getByTestId('m5-sheet')).toBeVisible()
  for (const name of travelers) await lightTraveler(page, FOR_WHOM_M5, name)
  await page.getByTestId('m5-close').click()
  await expect(page.getByTestId('m5-sheet')).toHaveCount(0)
  await openCluster(page, item)
  await expect(visiblePage(page).getByTestId(`m4-child-${item}-${travelers[0]}`)).toBeVisible()
}

/** Give a held row back through the same menu that claimed it (FR-5.7). */
async function releaseRow(page: import('@playwright/test').Page, testId: string) {
  await visiblePage(page).getByTestId(testId).dispatchEvent('contextmenu')
  await expect(page.locator('ion-action-sheet')).toBeVisible()
  await page
    .locator('ion-action-sheet')
    .getByRole('button', { name: /give the item back/i })
    .click()
  await expect(page.locator('ion-action-sheet')).toHaveCount(0)
}

/** M17's *Delegations* switch on whichever settings page is open. */
function delegationToggle(page: import('@playwright/test').Page) {
  return visiblePage(page)
    .locator('ion-item')
    .filter({ hasText: 'Delegations' })
    .locator('ion-toggle')
}

/**
 * Put the preference in a known state, clicking only when it is not there
 * already. Idempotent in both directions on purpose: the preference belongs
 * to the account rather than to a trip, so a case that toggles blindly
 * cannot survive its own retry and leaves the account changed for everyone
 * else in the run.
 */
async function setDelegations(page: import('@playwright/test').Page, on: boolean) {
  const toggle = delegationToggle(page)
  await expect(toggle).toHaveCount(1)
  if ((await toggle.getAttribute('aria-checked')) !== String(on)) await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', String(on))
}
