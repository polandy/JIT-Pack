import { test, expect, createTripViaWizard, writesLanded } from '../../fixtures'
import { fillIonic } from '../../helpers/ionic'
import { addIdea, ideaDetail, moveIdea, openIdeas } from '../helpers/m28'
import { uniq, watchSubscribed } from '../../serverMode'

import { ACCOUNT_NAMES, dismissNotice, loginAs, shareWith } from '../../server/fixtures'

/**
 * FR-29.8 on two identities: the planner's three notifications as their
 * recipient reads them. Who each one reaches — every co-traveller for a new
 * idea and the shortlist, the idea's participants for a comment, never the
 * actor, never a vote — is `TestPlanNotifications_Ideas_FR29_8`'s; that the
 * push produces them over HTTP is
 * `TestNotifications_Ideas_NewCommentedAndShortlisted_FR29_8`'s.
 */
test.describe('Idea notifications (FR-29.8) @server @planner', () => {
  test.slow()

  /**
   * E2E-M28-11: Lena puts up an idea; Erin is told, and the notice opens the
   * idea. Erin writes about it; Lena, its author, is told — and was never told
   * of her own idea. Lena moves it to the shortlist; Erin is told again.
   */
  test('E2E-M28-11: a new idea, a word about it and the shortlist each tell the other traveller', async ({
    browser,
  }) => {
    const id = uniq()
    const trip = `Supramonte ${id}`
    const title = `Tiscali ${id}`
    const words = `Nur mit Guide ${id}`

    const ctxErin = await browser.newContext()
    const erin = await loginAs(ctxErin, 'erin')
    const ctxLena = await browser.newContext()
    const lena = await loginAs(ctxLena, 'lena')

    const tripPath = await createTripViaWizard(lena, { name: trip })
    await shareWith(lena, tripPath, ACCOUNT_NAMES.erin)

    const subscribedErin = watchSubscribed(erin)
    await erin.goto(tripPath)
    await openIdeas(erin)
    await subscribedErin

    const subscribedLena = watchSubscribed(lena)
    await lena.goto(tripPath)
    await openIdeas(lena)
    await subscribedLena
    await addIdea(lena, { title })
    await writesLanded(lena)

    // Erin and Lena are logged in by this case alone (mockIdp.mjs): a
    // notification is addressed to the account, so another case notifying the
    // same account would hold the screen (G-23) ahead of the toasts below.
    const suggested = erin.locator('ion-toast').filter({ hasText: title })
    await expect(suggested).toContainText(`${ACCOUNT_NAMES.lena} suggested “${title}”`)
    // G-4: the notice opens the idea itself, asserted on the rendered detail.
    await dismissNotice(erin, suggested)
    const erinsView = ideaDetail(erin)
    await expect(erinsView.getByTestId('idea-detail-title')).toHaveText(title)

    await fillIonic(erinsView.getByTestId('idea-comment-input'), words)
    await erinsView.getByTestId('idea-comment-send').click()
    await writesLanded(erin)

    const commented = lena.locator('ion-toast').filter({ hasText: words })
    await expect(commented).toContainText(`${ACCOUNT_NAMES.erin} on “${title}”: ${words}`)
    // The comment's toast is the settled signal that Lena's notifications
    // have arrived — so her own idea's absence among them now means something.
    await expect(
      lena.locator('ion-toast').filter({ hasText: `${ACCOUNT_NAMES.lena} suggested` }),
    ).toHaveCount(0)

    // Each notice is dismissed once read, so none is left for the next login.
    await dismissNotice(lena, commented)
    const lenasView = ideaDetail(lena)
    await expect(lenasView.getByTestId('idea-detail-title')).toHaveText(title)
    await moveIdea(lenasView, 'idea-act-shortlist', 'shortlisted')
    await writesLanded(lena)

    const shortlisted = erin.locator('ion-toast').filter({ hasText: `“${title}” on the shortlist` })
    await expect(shortlisted).toContainText(`${ACCOUNT_NAMES.lena} put “${title}” on the shortlist`)
    await dismissNotice(erin, shortlisted)

    await ctxLena.close()
    await ctxErin.close()
  })
})
