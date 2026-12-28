/**
 * An item's photo against a real server: its bytes move now or not at all
 * (ADR-002), so an outage has to be said and may cost nothing.
 */
import { expect, test, visiblePage, writesLanded } from '../fixtures'
import { WIDE_PNG, WIDE_PNG_WIDTH } from '../helpers/images'
import { backToInventory, createItem, holdRow } from '../helpers/m9'
import { PATH } from '../routes'
import { bootPage, uniq } from '../serverMode'

const PHOTO = { name: 'wide.png', mimeType: 'image/png', buffer: WIDE_PNG }

test('E2E-M10-34: a photo picked offline says it was not uploaded @m10', async ({ context }) => {
  const page = await bootPage(context, PATH.items)
  await createItem(page, `Fernglas ${uniq()}`)
  await writesLanded(page)

  await context.setOffline(true)
  await visiblePage(page).getByTestId('m10-photo-file').setInputFiles(PHOTO)

  await expect(page.locator('ion-toast')).toContainText('could not be uploaded')
  await expect(visiblePage(page).getByTestId('m10-photo-empty')).toBeVisible()
})

test('E2E-M9-36: a merge that cannot copy the photo changes nothing, and works once online @m9', async ({
  context,
}) => {
  const page = await bootPage(context, PATH.items)
  const loser = `Stirnlampe Petzl ${uniq()}`
  const survivor = `Kopflampe ${uniq()}`
  await createItem(page, loser)
  await writesLanded(page)
  await visiblePage(page).getByTestId('m10-photo-file').setInputFiles(PHOTO)
  await expect(visiblePage(page).getByTestId('m10-photo-preview')).toBeVisible()
  await backToInventory(page)
  await createItem(page, survivor)
  await writesLanded(page)
  await backToInventory(page)

  const list = visiblePage(page)
  const rowNamed = (name: string) => list.getByTestId('m9-row').filter({ hasText: name })
  const merge = async () => {
    await list.getByTestId('m9-bulk-more').click()
    await page.locator('ion-action-sheet').getByText('Merge').click()
    await expect(page.getByTestId('m9-merge-sheet')).toHaveAttribute('data-presented', 'true')
    await page.getByTestId(`m9-merge-keep-${survivor}`).click()
    await page.getByTestId('m9-merge-confirm').getByRole('button', { name: 'Merge' }).click()
  }

  await holdRow(list, survivor)
  await list.getByTestId(`m9-row-check-${loser}`).click()
  await context.setOffline(true)
  await merge()
  await expect(page.locator('ion-toast')).toContainText('Not merged')
  await expect(rowNamed(loser)).toHaveCount(1)

  // The selection stands, so the same merge is one more tap once online.
  await context.setOffline(false)
  await merge()
  await expect(page.locator('ion-toast').filter({ hasText: 'is now filed under' })).toBeVisible()
  await expect(rowNamed(loser)).toHaveCount(0)
  await rowNamed(survivor).click()
  await expect(visiblePage(page).getByTestId('m10-photo-preview')).toHaveJSProperty(
    'naturalWidth',
    WIDE_PNG_WIDTH,
  )
})
