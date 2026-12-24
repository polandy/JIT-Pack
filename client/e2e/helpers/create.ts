/**
 * The create control of a screen (ADR-114): the ＋ FAB below G-9's wide frame,
 * the head's labelled button from 1200 px.
 */
import { expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

import { visiblePage } from './page'

const PHONE = { width: 390, height: 844 }
const DESKTOP = { width: 1280, height: 900 }

/** G-9's wide frame (ADR-114): the sidebar and the head's labelled actions from this width. */
export const WIDE_FRAME_MIN_WIDTH = 1200

/** Whether the window is in G-9's wide frame (ADR-114). */
export function isWideFrame(page: Page): boolean {
  return (page.viewportSize()?.width ?? 0) >= WIDE_FRAME_MIN_WIDTH
}

/** Each FAB's testid and the one the head gives the same action. */
const HEAD_ACTION = {
  'm4-fab': 'm4-add',
  'm7-fab': 'm7-add',
  'm8-fab': 'm8-add',
  'm9-fab': 'm9-add',
  'm11-fab': 'm11-add',
  'm25-fab': 'm25-add',
  // `m26-add` is the note sheet's own submit.
  'm26-fab': 'm26-new',
  'm27-fab': 'm27-add',
  'm27-add-fab': 'm27-excursion-add',
  // `m6-add` is the composer's own form.
  'm6-fab': 'm6-new',
  'm28-fab': 'm28-add',
  'm29-fab': 'm29-add',
  // `m31-add-<day>` is a planned day's own ＋.
  'm31-fab': 'm31-new',
} as const

export type CreateFab = keyof typeof HEAD_ACTION

/** The control that creates on this screen at this width. */
export function createControl(page: Page, fab: CreateFab): Locator {
  // The head is the frame's, outside every page.
  return isWideFrame(page) ? page.getByTestId(HEAD_ACTION[fab]) : visiblePage(page).getByTestId(fab)
}

/**
 * Exactly one of the two controls is drawn at the current width, and it is the
 * only button by that name.
 */
export async function expectOneCreateControl(page: Page, fab: CreateFab, name: string) {
  const fabButton = visiblePage(page).getByTestId(fab)
  const headButton = page.getByTestId(HEAD_ACTION[fab])
  const [shown, gone] = isWideFrame(page) ? [headButton, fabButton] : [fabButton, headButton]
  await expect(shown).toBeVisible()
  await expect(gone).toHaveCount(0)
  await expect(page.getByRole('button', { name, exact: true })).toHaveCount(1)
}

/**
 * One control below the wide frame and one in it, each by the same name; the
 * head's is then pressed, so it is known to do the FAB's work.
 */
export async function createsAtBothWidths(
  page: Page,
  fab: CreateFab,
  name: string,
  opened: Locator,
) {
  for (const size of [PHONE, DESKTOP]) {
    await page.setViewportSize(size)
    await expectOneCreateControl(page, fab, name)
  }
  await createControl(page, fab).click()
  await expect(opened).toBeVisible()
}
