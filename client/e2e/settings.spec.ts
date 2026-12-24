import {
  test,
  expect,
  seed,
  createTripViaWizard,
  visiblePage,
  PRESENTED_POPOVER,
  setClock,
} from './fixtures'
import { quickAddItem } from './serverMode'
import type { Page } from '@playwright/test'
import { PATH } from './routes'
import { expectValueInABox, setDateField } from './helpers/ionic'
import { openLocalSyncDetail } from './helpers/trips'
import { switchToGerman } from './helpers/page'

/**
 * M17 — the settings a device keeps to itself (UI-Test-Spec §4, unit
 * "M17 device settings").
 *
 * Two of the three cases here press a control no other case does: every
 * other theme assertion seeds `jitpack_theme` into `localStorage` and
 * then checks the flavour, which says the *palette* works and nothing about
 * the switch the user actually has.
 */

/** Leave M17 and come back — the entry the reminder is recomputed on. */
async function reenterSettings(page: Page) {
  await page.goto(PATH.trips)
  await expect(visiblePage(page).getByTestId('trips-new')).toBeVisible()
  await page.goto(PATH.settings)
  await expect(visiblePage(page).getByTestId('settings-section-data')).toBeVisible()
}

test.describe('M17 device settings @local @m17', () => {
  test.beforeEach(async ({ page }) => {
    await seed(page, { mode: 'local' })
  })

  /**
   * E2E-M17-21 (FR-19.8): the move card says what the move does not carry, in
   * either language, and the list wraps inside the card on a phone.
   */
  test('E2E-M17-21: the move card names what stays behind, in both languages', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 })
    await page.goto(PATH.settings)
    const card = visiblePage(page).getByTestId('settings-move-card')
    const sentence = card.getByTestId('settings-move-left-behind')
    const fits = () => card.evaluate((el) => el.scrollWidth <= el.clientWidth)

    await expect(sentence).toContainText('items no trip or template uses')
    expect(await fits()).toBe(true)

    await switchToGerman(page)
    await expect(sentence).toContainText('Artikel, die keine Reise und keine Vorlage verwendet')
    expect(await fits()).toBe(true)
  })

  /**
   * E2E-M17-22 (FR-2.5c): a default traveller's document expiry date is kept
   * on the device, can be taken away again, and its row stays inside the
   * screen on a phone and a small tablet.
   */
  test('E2E-M17-22: a traveller keeps the expiry date of their document', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(PATH.settings)
    const settings = visiblePage(page)
    await settings.getByTestId('default-traveler-input').locator('input').fill('Mia')
    await settings.getByTestId('default-traveler-add').click()

    const control = settings.getByTestId('traveler-document-Mia')
    await expect(control).toHaveText('Add document expiry date')

    const year = await page.evaluate(() => new Date().getFullYear() + 1)
    await setDateField(page, 'traveler-document', `${year}-01-18`, 'traveler-document-Mia')
    const dated = new RegExp(`Document valid until .*18.*${year}`)
    await expect(control).toHaveText(dated)

    await page.reload()
    await expect(control).toHaveText(dated)

    // `has` is resolved inside the row, so its locator starts from the page.
    const row = settings.locator('ion-item', { has: page.getByTestId('traveler-document-Mia') })
    const fits = () => row.evaluate((el) => el.scrollWidth <= el.clientWidth)
    expect(await fits()).toBe(true)
    await page.setViewportSize({ width: 744, height: 1133 })
    expect(await fits()).toBe(true)

    await control.click()
    const picker = page.getByTestId('traveler-document-picker')
    await expect(picker).toHaveClass(/datetime-ready/)
    await picker.getByText('Remove date', { exact: true }).click()
    await expect(picker).toBeHidden()
    await expect(control).toHaveText('Add document expiry date')

    await page.reload()
    await expect(control).toHaveText('Add document expiry date')
  })

  // E2E-M17-06 (G-11/FR-21.3): the Appearance toggle is what changes the
  // flavour, it is device-local, and it survives a reload. The last click
  // is what proves the reloaded toggle came back *on*: against a control
  // that rendered stale-off it would turn Tag on a second time.
  test('E2E-M17-06: the theme toggle switches the flavour, and the choice survives a reload', async ({
    page,
  }) => {
    await page.goto(PATH.settings)
    const toggle = visiblePage(page).getByTestId('settings-theme')
    await expect(toggle).toBeVisible()
    await expect(page.locator('html')).not.toHaveClass(/jitpack-day/)

    await toggle.click()
    await expect(page.locator('html')).toHaveClass(/jitpack-day/)

    await page.reload()
    await expect(page.locator('html')).toHaveClass(/jitpack-day/)

    await visiblePage(page).getByTestId('settings-theme').click()
    await expect(page.locator('html')).not.toHaveClass(/jitpack-day/)
  })

  // E2E-M17-08 (G-8/FR-17.3): a device with no instance has nobody to be
  // notified by, so the section is absent rather than empty. Asserted
  // against the sections that *are* there — a screen that failed to render
  // would satisfy the absence on its own.
  test('E2E-M17-08: a device with no session carries no notification section', async ({ page }) => {
    await page.goto(PATH.settings)

    await expect(visiblePage(page).getByTestId('settings-section-appearance')).toBeVisible()
    await expect(visiblePage(page).getByTestId('settings-section-data')).toBeVisible()
    await expect(visiblePage(page).getByTestId('settings-section-notifications')).toHaveCount(0)
  })

  // E2E-M17-07 (NFR-4.11): the backup the reminder is about is the *whole
  // device*, which is the G-2 sheet's export. A single trip's YAML is not
  // it — stamping the same key would let downloading one trip silence the
  // warning about everything the file did not contain.
  test('E2E-M17-07: one trip is not a backup, and the device backup is', async ({ page }) => {
    await createTripViaWizard(page, { name: 'Elba' })
    await page.goto(PATH.settings)

    const reminder = visiblePage(page).getByTestId('settings-backup-reminder')
    await expect(reminder).toContainText("You haven't backed up yet")

    // One trip, downloaded for real — the file arrives, and the warning
    // about the device stays exactly where it was. The picker first: the
    // button is inert until a trip is named, which is the shape of every
    // per-document export in this section.
    const yamlRow = visiblePage(page).locator('ion-item').filter({ hasText: 'Trip (YAML)' })
    await yamlRow.locator('ion-select').click()
    await page
      .locator('ion-popover ion-select-popover ion-item')
      .filter({ hasText: 'Elba' })
      .click()
    await expect(page.locator(PRESENTED_POPOVER)).toHaveCount(0)

    const tripYaml = page.waitForEvent('download')
    await yamlRow.getByRole('button', { name: 'Download' }).click()
    expect((await tripYaml).suggestedFilename()).toBe('Elba.yaml')
    await reenterSettings(page)
    await expect(visiblePage(page).getByTestId('settings-backup-reminder')).toContainText(
      "You haven't backed up yet",
    )

    // The device backup, through the one door that offers it (FR-19.6).
    const sheet = await openLocalSyncDetail(page)
    const backup = page.waitForEvent('download')
    await sheet.getByTestId('sync-detail-backup').click()
    expect((await backup).suggestedFilename()).toMatch(/^jitpack-backup-\d{4}-\d{2}-\d{2}\.yaml$/)
    // Closed through the sheet's own ✕: Escape leaves this one standing,
    // and a modal still over the outlet answers the next navigation.
    await sheet.getByTestId('sync-detail-close').click()
    await expect(page.getByTestId('sync-detail-sheet')).toHaveCount(0)

    await reenterSettings(page)
    await expect(visiblePage(page).getByTestId('settings-backup-reminder')).toHaveCount(0)
  })

  // E2E-M17-07b (NFR-4.11): a stamp older than the threshold says how old.
  // The age comes from a seeded stamp against a fixed clock — the
  // decision is pure (`reminderState`) and what is asserted here is that
  // the screen reads the stored value and words it, plural included.
  test('E2E-M17-07b: a stale backup is reported with its age', async ({ page }) => {
    const now = '2026-10-05T09:00:00+02:00'
    await setClock(page, now)
    const fortyDaysAgo = new Date(now).getTime() - 40 * 86_400_000
    await page.addInitScript((stamp: number) => {
      localStorage.setItem('jitpack_last_export', String(stamp))
    }, fortyDaysAgo)

    await page.goto(PATH.settings)

    await expect(visiblePage(page).getByTestId('settings-backup-reminder')).toContainText(
      'Last backup was 40 days ago',
    )
  })

  /**
   * E2E-M17-14b (FR-19.8, ADR-045): the guard on the switch, both directions.
   * A guard that only ever enables is a delay, not a rule — so the case takes
   * it closed → open → closed again, with a write in between that happened on
   * another screen. The walk itself is E2E-M17-14, in the `single` project.
   */
  test('E2E-M17-14b: the switch is refused until the backup covers the device, and refused again after a write', async ({
    page,
  }) => {
    await createTripViaWizard(page, { name: 'Bergell' })
    await page.goto(PATH.settings)
    const card = visiblePage(page).getByTestId('settings-move-card')
    await expect(card).toBeVisible()
    // UX-21: the URL is a field on the card, not a caption under its label.
    await expectValueInABox(card.getByTestId('settings-move-url'), card)

    // Closed: the trip is newer than any backup, and the card says so.
    await expect(card.getByTestId('settings-move-guard')).toBeVisible()
    await expect(card.getByTestId('settings-move-switch')).toHaveAttribute('disabled', '')

    const downloadPromise = page.waitForEvent('download')
    await card.getByTestId('settings-move-backup').click()
    expect((await downloadPromise).suggestedFilename()).toMatch(/^jitpack-backup-.*\.yaml$/)

    // Open: the card's own backup is what enables it.
    await expect(card.getByTestId('settings-move-guard')).toHaveCount(0)
    await expect(card.getByTestId('settings-move-switch')).not.toHaveAttribute('disabled')

    // Closed again: a write on M4, stamped by the orchestrator, and M17 reads
    // it on re-entry (the same trigger the reminder uses).
    await page.goto(PATH.trips)
    await visiblePage(page).getByTestId('trip-row-Bergell').click()
    await quickAddItem(page, 'Regenjacke')
    await expect(page.getByTestId('sync-indicator')).toHaveAttribute('data-state', 'local')
    await reenterSettings(page)
    await expect(card.getByTestId('settings-move-guard')).toBeVisible()
    await expect(card.getByTestId('settings-move-switch')).toHaveAttribute('disabled', '')
  })
})
