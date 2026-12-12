/**
 * Regenerates the screenshots of the design-concept mockup (dev-docs/design-concept/screens/).
 * They are generated, never hand-made: re-run after any change to index.html and commit the result.
 *
 *   node dev-docs/design-concept/shoot.mjs
 *
 * Requires the Playwright Chromium the client dev-dependency installs.
 */
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import pw from '../../client/node_modules/@playwright/test/index.js'

const here = dirname(fileURLToPath(import.meta.url))
const outDir = resolve(here, 'screens')
const page = 'file://' + resolve(here, 'index.html')

const PHONE = { width: 480, height: 960 }
const DESKTOP = { width: 1500, height: 900 }

/** Each shot: file name, query, viewport, and whether it is the app frame alone or the whole page. */
const SHOTS = [
  { id: 'phone-dark-dashboard', q: 'sec=screens&screen=dashboard', vp: PHONE, app: true },
  { id: 'phone-dark-item-sheet', q: 'sec=screens&screen=packing&item=6', vp: PHONE, app: true },
  { id: 'phone-light-packing', q: 'sec=screens&screen=packing&theme=tag', vp: PHONE, app: true },
  { id: 'phone-light-shopping', q: 'sec=screens&screen=shopping&theme=tag', vp: PHONE, app: true },
  { id: 'desktop-dark-packing', q: 'sec=screens&screen=packing&form=desktop&item=1', vp: DESKTOP, app: true },
  { id: 'desktop-dark-dashboard', q: 'sec=screens&screen=dashboard&form=desktop', vp: DESKTOP, app: true },
  { id: 'desktop-light-packing', q: 'sec=screens&screen=packing&form=desktop&theme=tag&item=1', vp: DESKTOP, app: true },
  { id: 'desktop-light-shopping', q: 'sec=screens&screen=shopping&form=desktop&theme=tag', vp: DESKTOP, app: true },
  { id: 'desktop-dark-components', q: 'sec=components', vp: DESKTOP },
  { id: 'desktop-light-components', q: 'sec=components&theme=tag', vp: DESKTOP },
  { id: 'phone-light-components', q: 'sec=components&theme=tag', vp: PHONE },
  { id: 'desktop-dark-tokens', q: 'sec=tokens', vp: DESKTOP },
  { id: 'phone-light-tokens', q: 'sec=tokens&theme=tag', vp: PHONE },
]

mkdirSync(outDir, { recursive: true })
const browser = await pw.chromium.launch()
for (const shot of SHOTS) {
  const context = await browser.newContext({ viewport: shot.vp, reducedMotion: 'reduce' })
  const tab = await context.newPage()
  await tab.goto(`${page}?${shot.q}`)
  await tab.evaluate(() => document.fonts.ready)
  const path = resolve(outDir, `${shot.id}.png`)
  if (shot.app) {
    await tab.addStyleTag({ content: '.doc-bar { display: none } main { max-width: none }' })
    await tab.evaluate(() => window.dispatchEvent(new Event('resize')))
    await tab.locator('#app').screenshot({ path })
  }
  else await tab.screenshot({ path, fullPage: true })
  await context.close()
}
await browser.close()
console.log(`${SHOTS.length} screenshots → ${outDir}`)
