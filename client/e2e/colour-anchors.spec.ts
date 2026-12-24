import { addInComposer, test, expect, createTripViaWizard } from './fixtures'
import { addPrepTask } from './helpers/m4'
import type { Locator, Page } from '@playwright/test'

/**
 * Colour anchors (UI-Test-Spec §3, G-11; Addendum FR-21.7).
 *
 * The unit suite reads the stylesheet; these assert what a browser actually
 * painted, which is the only place a cascade mistake shows. The regression
 * they guard: Ionic paints its own primary on tabs, FABs and checkboxes unless
 * told otherwise, so the app drifts back to a default-blue look one component
 * at a time.
 *
 * Roles are compared against the role token rather than against a hex, so
 * the cases hold in Tag as well as Nacht — a literal here would assert
 * the flavour, not the rule.
 */

/** G-9's breakpoint: below it the tab bar carries the anchors, above it the rail. */
const MOBILE = { width: 390, height: 844 }
const DESKTOP = { width: 1100, height: 900 }

/** A computed property of an element, as the browser resolved it. */
function computed(el: Locator, prop: string) {
  return el.evaluate((node, p) => getComputedStyle(node).getPropertyValue(p).trim(), prop)
}

/**
 * What a role token resolves to right now, in the active flavour, in the
 * same notation a real property computes to.
 *
 * The conversion is not incidental: a custom property computes to the
 * token text it was given — the palette's `#fab387` — while `color`
 * computes to `rgb(250, 179, 135)`. Comparing the two raw fails against a
 * correct page.
 */
async function rolePainted(page: Page, token: string): Promise<string> {
  return page.evaluate((t) => {
    const probe = document.createElement('span')
    probe.style.color = getComputedStyle(document.documentElement).getPropertyValue(t).trim()
    document.body.appendChild(probe)
    const resolved = getComputedStyle(probe).color
    probe.remove()
    return resolved
  }, token)
}

/** The token's own text, for comparing against another custom property. */
function roleToken(page: Page, token: string) {
  return page.evaluate(
    (t) => getComputedStyle(document.documentElement).getPropertyValue(t).trim(),
    token,
  )
}

/**
 * A colour resolved to bytes, whatever notation it was written in.
 *
 * Needed because `color-mix()` computes to `color(srgb …)` while a plain
 * token computes to `rgb(…)`: the two describe the same paint and compare
 * unequal as strings. A canvas is the one place the browser will normalise
 * an arbitrary CSS colour for us.
 */
function toBytes(page: Page, value: string): Promise<number[]> {
  return page.evaluate((v) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = v
    ctx.fillRect(0, 0, 1, 1)
    return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3)
  }, value)
}

// E2E-G11-02 (G-11/FR-21.7): the brand marks where you are — in both
// presentations of the anchors, which are one rule and must not drift.
test('E2E-G11-02: the anchor you are on is the brand, in bar and rail alike @local @g11', async ({
  page,
  seedMode,
}) => {
  await seedMode({ mode: 'local' })
  await page.setViewportSize(MOBILE)
  await page.goto('/')

  const brand = await rolePainted(page, '--jp-brand')
  expect(brand).not.toBe('')

  const activeTab = page.getByTestId('tab-dashboard')
  await expect(activeTab).toBeVisible()
  expect(await computed(activeTab, 'color')).toBe(brand)

  // The anchor you are *not* on must not be brand-coloured too — without
  // this the assertion above would pass on a bar painted entirely peach,
  // which states nothing about where you are.
  expect(await computed(page.getByTestId('tab-trips'), 'color')).not.toBe(brand)

  await page.setViewportSize(DESKTOP)
  const activeRail = page.getByTestId('rail-dashboard')
  await expect(activeRail).toBeVisible()
  expect(await computed(activeRail, 'color')).toBe(brand)
})

// E2E-G11-03 (G-11/FR-21.7): done is green and the FAB carries the brand
// gradient, rather than both being Ionic's flat primary.
test('E2E-G11-03: the FAB is the brand and a packed box is done, never the action colour @local @g11', async ({
  page,
  seedMode,
}) => {
  await seedMode({ mode: 'local' })
  await page.setViewportSize(MOBILE)
  await createTripViaWizard(page, { name: 'Farbtest', travelers: ['Andy'] })

  const action = await roleToken(page, '--jp-action')
  const done = await roleToken(page, '--jp-done')

  const fab = page.getByTestId('m4-fab')
  const fabBackground = await computed(fab, '--background')
  expect(fabBackground).toContain('linear-gradient')
  expect(fabBackground).not.toContain(action)

  await fab.click()
  await addInComposer(page, 'Zelt')
  await expect(page.getByTestId('m4-row-Zelt')).toBeVisible()

  const box = page.getByTestId('m4-row-Zelt').getByTestId('row-check').locator('ion-checkbox')
  expect(await computed(box, '--checkbox-background-checked')).toBe(done)
})

// E2E-G11-04 (G-11/FR-21.7): the anchors are roles, so they survive the
// flavour switch. Nacht's larch and Tag's are different hues entirely
// (#f0a44e vs #93530e) — a rule written against a hex would pass here by
// accident or fail here for the wrong reason.
test('E2E-G11-04: the roles hold in Tag, on different hues @local @g11', async ({
  page,
  seedMode,
}) => {
  await seedMode({ mode: 'local', theme: 'day' })
  await page.setViewportSize(MOBILE)
  await page.goto('/')

  // Prove the flavour actually switched before asserting anything about
  // it — the seed key is device-local and easy to get silently wrong.
  await expect(page.locator('html')).toHaveClass(/jitpack-day/)

  const brand = await rolePainted(page, '--jp-brand')
  const activeTab = page.getByTestId('tab-dashboard')
  await expect(activeTab).toBeVisible()
  expect(await computed(activeTab, 'color')).toBe(brand)
  expect(await computed(page.getByTestId('tab-trips'), 'color')).not.toBe(brand)
})

// E2E-G11-05 (G-11/FR-21.7): the brand and its rgb twin are the same
// colour. Each flavour writes the triplet by hand because CSS cannot derive
// one from a hex, and Ionic's rgba() internals are the only consumer —
// so a stale triplet shows up as slightly-off ripples and nothing else.
// The unit case asserts the two are restated together; only a browser can
// say whether they agree.
test('E2E-G11-05: the brand and its rgb twin resolve to one colour, in both flavours @local @g11', async ({
  page,
  seedMode,
}) => {
  for (const theme of ['night', 'day'] as const) {
    await seedMode({ mode: 'local', theme })
    await page.goto('/')
    await expect(page.locator('html')).toHaveClass(
      theme === 'day' ? /jitpack-day/ : /^(?!.*jitpack-day).*$/,
    )

    const brandToken = await roleToken(page, '--jp-brand')
    const twinTriplet = await roleToken(page, '--jp-brand-rgb')
    const [brand, twin] = await Promise.all([
      toBytes(page, brandToken),
      toBytes(page, `rgb(${twinTriplet})`),
    ])
    // One byte of slack, in case a triplet is ever derived from a mix again.
    for (const channel of [0, 1, 2]) {
      expect(
        Math.abs(brand[channel]! - twin[channel]!),
        `${theme}: --jp-brand ${brand} and --jp-brand-rgb ${twin} disagree`,
      ).toBeLessThanOrEqual(1)
    }
  }
})

// E2E-G11-06 (G-11, D9): a trip's people take the palette in roster order, so
// three travellers are three colours — seeded from the id, two of a family of
// three often shared one.
test('E2E-G11-06: a trip’s travellers wear the palette in roster order, never one colour twice @local @g11', async ({
  page,
  seedMode,
}) => {
  await seedMode({ mode: 'local' })
  await page.setViewportSize(MOBILE)
  await createTripViaWizard(page, { name: 'Farbtest', travelers: ['Anna', 'Leo', 'Sia'] })

  const painted = await Promise.all(
    ['Anna', 'Leo', 'Sia'].map((name) =>
      computed(
        page.getByTestId(`m4-traveler-progress-${name}`).getByTestId('user-avatar'),
        'background-color',
      ),
    ),
  )
  const palette = await Promise.all(
    ['--ct-glacier', '--ct-heather', '--ct-larch'].map((token) => rolePainted(page, token)),
  )
  expect(painted).toEqual(palette)
})

/** WCAG 2 contrast ratio of two painted colours. */
async function contrast(page: Page, ink: string, ground: string): Promise<number> {
  const luminance = async (value: string) => {
    const [r, g, b] = (await toBytes(page, value)).map((byte) => {
      const s = byte / 255
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
  }
  const [dark, light] = [await luminance(ink), await luminance(ground)].sort((a, b) => a - b)
  return (light! + 0.05) / (dark! + 0.05)
}

/** WCAG AA for text of this size. */
const AA_TEXT = 4.5

// E2E-G11-07 (G-11/FR-21.7, FR-7.3): a brand fill carries the brand's own
// ink. M4's preparation badge once overrode it with another token and was
// all but invisible on the fill, in Tag above all.
test('E2E-G11-07: the preparation badge is inked to read on its brand fill, in both flavours @local @g11', async ({
  page,
  seedMode,
}) => {
  await seedMode({ mode: 'local' })
  await page.setViewportSize(MOBILE)
  await createTripViaWizard(page, { name: 'Farbtest', travelers: ['Andy'] })
  await page.getByTestId('m4-fab').click()
  await addInComposer(page, 'Zelt')
  await page.getByTestId('quick-add-close').click()
  await addPrepTask(page, 'Zelt', 'Heringe zählen')

  for (const theme of ['night', 'day'] as const) {
    await seedMode({ mode: 'local', theme })
    await page.reload()
    await expect(page.locator('html')).toHaveClass(
      theme === 'day' ? /jitpack-day/ : /^(?!.*jitpack-day).*$/,
    )

    const badge = page.getByTestId('m4-prep-badge-Zelt')
    await expect(badge).toBeVisible()
    const ink = await computed(badge, 'color')
    const ground = await computed(badge, 'background-color')
    expect(ground, theme).toBe(await rolePainted(page, '--jp-brand'))
    expect(ink, theme).toBe(await rolePainted(page, '--jp-brand-contrast'))
    expect(await contrast(page, ink, ground), theme).toBeGreaterThanOrEqual(AA_TEXT)
  }
})
