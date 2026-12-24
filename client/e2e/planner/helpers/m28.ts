import type { Locator, Page } from '@playwright/test'
import { expect } from '@playwright/test'

import { fillIonic } from '../../helpers/ionic'
import { itemDetail, visiblePage } from '../../helpers/page'
import { createControl } from '../../helpers/create'
import { openTripView } from '../../helpers/trips'

/**
 * M28 — the trip's ideas (§3.29), the planner module's board. The one
 * idea's detail is a sheet on a phone and the frame's side panel on a
 * desktop, so it is reached through `itemDetail`'s two scopes.
 */

/** The board, on the page the outlet shows. */
export function ideasBoard(page: Page): Locator {
  return visiblePage(page).getByTestId('m28-page')
}

/** One idea's card, by its title. */
export function ideaCard(page: Page, title: string): Locator {
  return ideasBoard(page)
    .locator('[data-testid^="idea-card-"][data-state]')
    .filter({ hasText: title })
}

/** The open idea, wherever the width put it. */
export function ideaDetail(page: Page): Locator {
  return itemDetail(page).getByTestId('idea-detail')
}

/** What the add sheet is asked to write. */
export interface NewIdea {
  title: string
  link?: string
  note?: string
  /** The tag chip's words, as the sheet shows them. */
  tag?: string
  rainProof?: boolean
}

/** Reach the board through the switcher, from any of the trip's views. */
export async function openIdeas(page: Page): Promise<Locator> {
  await openTripView(page, 'ideas')
  const board = ideasBoard(page)
  await expect(board.getByTestId('m28-segments')).toBeVisible()
  return board
}

/** Write an idea through the ＋ and its sheet; ends with the card on the board. */
export async function addIdea(page: Page, idea: NewIdea): Promise<void> {
  await createControl(page, 'm28-fab').click()
  const sheet = page.getByTestId('idea-edit')
  await fillIonic(sheet.getByTestId('idea-edit-name'), idea.title)
  if (idea.link) await fillIonic(sheet.getByTestId('idea-edit-link'), idea.link)
  if (idea.note) {
    const note = sheet.getByTestId('idea-edit-note').locator('textarea')
    await note.fill(idea.note)
  }
  if (idea.tag) await sheet.getByRole('button', { name: idea.tag, exact: true }).click()
  if (idea.rainProof) await sheet.getByTestId('idea-edit-rain').click()
  await sheet.getByTestId('idea-edit-save').click()
  await expect(sheet.getByTestId('idea-edit-save')).toHaveCount(0)
  await expect(ideaCard(page, idea.title)).toBeVisible()
}

/** Open an idea from its card; ends with its detail on screen. */
export async function openIdea(page: Page, title: string): Promise<Locator> {
  await ideaCard(page, title).click()
  const detail = ideaDetail(page)
  await expect(detail.getByTestId('idea-detail-title')).toHaveText(title)
  return detail
}

/** The four states an idea stands in (FR-29.2). */
export type IdeaState = 'idea' | 'shortlisted' | 'done' | 'dropped'

/**
 * Move the open idea with a button of its first block — the step ahead
 * (`idea-act-shortlist`), *Gemacht* (`idea-act-done`) or the way back of a
 * closed one (`idea-act-reopen`); ends with the detail in its new state.
 */
export async function moveIdea(
  detail: Locator,
  button: 'idea-act-shortlist' | 'idea-act-done' | 'idea-act-reopen',
  to: IdeaState,
): Promise<void> {
  await detail.getByTestId(button).click()
  await expect(detail).toHaveAttribute('data-state', to)
}

/** Choose one of the open idea's ⋮ entries (`idea-menu-*`); ends with the menu gone. */
export async function ideaMenu(page: Page, detail: Locator, entry: string): Promise<void> {
  await detail.getByTestId('idea-detail-more').click()
  const menu = page.getByTestId('idea-menu')
  await menu.getByTestId(entry).click()
  await expect(menu).toBeHidden()
}

/**
 * FR-29.14: plan the open, shortlisted idea through *Einplanen…* — M29's
 * sheet with the idea chosen, its day and an optional time. Ends on M29 with
 * the sheet shut and the idea's line on the chosen day.
 */
export async function planIdea(
  page: Page,
  detail: Locator,
  day: string,
  time?: string,
): Promise<void> {
  const ideaId = (await detail.getAttribute('data-idea')) ?? ''
  await detail.getByTestId('idea-act-plan').click()
  // The sheet slides in over M29's own entrance; a chip tapped before it
  // lands is aimed at a box the sheet has already left (run 38426256405:
  // 40 px below where it came to rest), and the day stays the fallback.
  await expect(page.getByTestId('m29-idea-plan')).toHaveAttribute('data-presented', 'true')
  const sheet = page.getByTestId('m29-idea-plan-body')
  await sheet.getByTestId(`m29-idea-plan-day-${day}`).click()
  await expect(sheet.getByTestId(`m29-idea-plan-day-${day}`)).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  if (time) await sheet.getByTestId('m29-idea-plan-time').locator('input').fill(time)
  await sheet.getByTestId('m29-idea-plan-save').click()
  await expect(sheet).toHaveCount(0)
  await expect(visiblePage(page).getByTestId(`m29-line-idea:${ideaId}`)).toBeVisible()
}

/** Switch the board to one of its four segments. */
export async function showSegment(
  page: Page,
  state: 'idea' | 'shortlisted' | 'done' | 'dropped',
): Promise<void> {
  const button = ideasBoard(page).getByTestId(`m28-segment-${state}`)
  await button.click()
  await expect(button).toHaveClass(/segment-button-checked/)
}

/** The open idea's mosaic tile at `index`, its picture inside. */
export function mosaicPicture(detail: Locator, index: number): Locator {
  return detail.getByTestId(`idea-mosaic-tile-${index}`).locator('img')
}

/** Add a picture through the open idea's hidden file input. */
export async function addPicture(detail: Locator, name: string, buffer: Buffer): Promise<void> {
  const before = await detail.locator('[data-testid^="idea-mosaic-tile-"]').count()
  await detail
    .getByTestId('idea-picture-file')
    .setInputFiles({ name, mimeType: 'image/png', buffer })
  // The add control waits out the upload; the new tile is the positive signal.
  await expect(detail.locator('[data-testid^="idea-mosaic-tile-"]')).toHaveCount(
    Math.min(before + 1, 3),
  )
  await expect(detail.getByTestId('idea-picture-add')).toBeEnabled()
}

/** The full-screen picture viewer, which Ionic lifts out to the app root. */
export function pictureViewer(page: Page): Locator {
  return page.getByTestId('idea-viewer')
}

/** A GPX file through the given points — latitude, longitude, height or none. */
export function gpxFile(
  points: readonly (readonly [number, number, number?])[],
  options: { name?: string; type?: string } = {},
): string {
  const head = [
    options.name ? `<name>${options.name}</name>` : '',
    options.type ? `<type>${options.type}</type>` : '',
  ].join('')
  const pts = points
    .map(([lat, lon, ele]) =>
      ele === undefined
        ? `<trkpt lat="${lat}" lon="${lon}"/>`
        : `<trkpt lat="${lat}" lon="${lon}"><ele>${ele}</ele></trkpt>`,
    )
    .join('')
  return `<?xml version="1.0"?><gpx version="1.1"><trk>${head}<trkseg>${pts}</trkseg></trk></gpx>`
}

/**
 * Add a GPX track through the open idea's hidden file input; ends once the
 * idea counts one more track — the positive signal that it was read and
 * written.
 */
export async function addTrack(detail: Locator, name: string, gpx: string): Promise<void> {
  const count = detail.getByTestId('idea-track-count')
  const before =
    (await count.count()) === 0 ? 0 : Number((await count.textContent())!.split(' ')[0])
  await detail
    .getByTestId('idea-track-file')
    .setInputFiles({ name, mimeType: 'application/gpx+xml', buffer: Buffer.from(gpx) })
  await expect(detail.getByTestId('idea-track-count')).toHaveText(new RegExp(`^${before + 1} of`))
  await expect(detail.getByTestId('idea-track-add')).toBeEnabled()
}

/** The one-pixel picture every map tile is answered with. */
const TILE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
)

/** Where each map source's tiles come from (FR-29.17). */
const TILE_HOSTS = { swisstopo: 'wmts.geo.admin.ch', osm: 'tile.openstreetmap.org' } as const

/**
 * Answers swisstopo's and OpenStreetMap's tiles on the device itself, so no
 * case reaches the internet.
 */
export async function stubTiles(page: Page): Promise<void> {
  for (const host of Object.values(TILE_HOSTS)) {
    await page.route(`https://${host}/**`, (route) =>
      route.fulfill({ contentType: 'image/png', body: TILE_PNG }),
    )
  }
}

/**
 * A map's tiles from one source, as drawn. What a map shows rather than what
 * it asked for: a tile the browser already holds is drawn without a request.
 */
export function tilesFrom(map: Locator, source: keyof typeof TILE_HOSTS): Locator {
  return map.locator(`img.leaflet-tile[src*="${TILE_HOSTS[source]}"]`)
}

/** The full-screen map, which Ionic lifts out to the app root. */
export function trackViewer(page: Page): Locator {
  return page.getByTestId('track-viewer')
}

/**
 * Choose one of ⋮'s actions on a track card's chosen track, and wait for the
 * sheet to go — an action that opens a prompt or a file chooser would
 * otherwise race the sheet still leaving.
 */
export async function trackAction(
  card: Locator,
  action: 'edit' | 'rename' | 'download' | 'replace' | 'remove',
): Promise<void> {
  const page = card.page()
  await card.getByTestId('track-more').click()
  const sheet = page.locator('ion-action-sheet')
  // Arrived, not just visible: a tap during the slide-in can lose its click.
  await expect(sheet).toHaveAttribute('data-presented', 'true')
  await sheet.getByTestId(`track-${action}`).click()
  await expect(sheet).toHaveCount(0)
}

/** What the routing stubs were asked: BRouter's two points and profile, swisstopo's line. */
export interface RoutingRequests {
  paths: { from: [number, number]; to: [number, number]; profile: string }[]
  heights: number
}

/**
 * Answers BRouter and swisstopo's profile service on the device (FR-29.20),
 * so no case reaches either. A path runs from its first point to its last
 * through a point between them a little to the east, climbing 150 m and
 * coming down 50 — a way that is visibly not the straight line. A straight
 * leg's heights climb 50 m.
 */
export async function stubRouting(page: Page): Promise<RoutingRequests> {
  const asked: RoutingRequests = { paths: [], heights: 0 }
  await page.route('https://brouter.de/brouter**', (route) => {
    const query = new URL(route.request().url()).searchParams
    const [from, to] = query
      .get('lonlats')!
      .split('|')
      .map((pair) => pair.split(',').map(Number) as [number, number])
    asked.paths.push({ from: from!, to: to!, profile: query.get('profile')! })
    const mid = [(from![0] + to![0]) / 2 + 0.002, (from![1] + to![1]) / 2]
    return route.fulfill({
      contentType: 'application/vnd.geo+json',
      body: JSON.stringify({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            geometry: {
              type: 'LineString',
              coordinates: [
                [from![0], from![1], 1000],
                [mid[0], mid[1], 1150],
                [to![0], to![1], 1100],
              ],
            },
          },
        ],
      }),
    })
  })
  await page.route('https://api3.geo.admin.ch/**', (route) => {
    asked.heights += 1
    return route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify([
        { dist: 0, alts: { COMB: 1000 } },
        { dist: 500, alts: { COMB: 1025 } },
        { dist: 1000, alts: { COMB: 1050 } },
      ]),
    })
  })
  return asked
}

/** The route editor, which Ionic lifts out to the app root. */
export function routeEditor(page: Page): Locator {
  return page.getByTestId('route-editor')
}

/**
 * Waits until every leg of the edited route has its line — the editor's
 * own signal (`data-settled`), set once no request is outstanding.
 */
export async function routeSettled(editor: Locator, handles: number): Promise<void> {
  const map = editor.getByTestId('route-map')
  await expect(map).toHaveAttribute('data-handles', String(handles))
  await expect(map).toHaveAttribute('data-settled', 'true')
}

/** The centre of a handle on the screen. */
async function handleCentre(editor: Locator, index: number): Promise<{ x: number; y: number }> {
  const box = (await editor.getByTestId(`route-handle-${index}`).boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/** Drags a handle by an offset on the screen, in steps, as a finger does. */
export async function dragHandle(
  editor: Locator,
  index: number,
  dx: number,
  dy: number,
): Promise<void> {
  const page = editor.page()
  // `hover` waits until the handle can be hit; `page.mouse` does not.
  await editor.getByTestId(`route-handle-${index}`).hover()
  const from = await handleCentre(editor, index)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 8 })
  await page.mouse.up()
}

/** Taps the map at a point of its own — a `click`, which waits until the map can be hit; `page.mouse` does not. */
async function tapMapAt(editor: Locator, position: { x: number; y: number }): Promise<void> {
  await editor.getByTestId('route-map').click({ position })
}

/** Taps the route halfway between two handles — on the line where the leg between them is straight. */
export async function tapBetween(editor: Locator, a: number, b: number): Promise<void> {
  // Drawn once the map is framed; then read in one go, as an arriving editor moves between two reads.
  for (const index of [a, b])
    await expect(editor.getByTestId(`route-handle-${index}`)).toBeAttached()
  const halfway = await editor.getByTestId('route-map').evaluate(
    (map, ids) => {
      const box = map.getBoundingClientRect()
      const [one, two] = ids.map((id) =>
        map.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect(),
      )
      return {
        x: (one!.x + one!.width / 2 + two!.x + two!.width / 2) / 2 - box.x,
        y: (one!.y + one!.height / 2 + two!.y + two!.height / 2) / 2 - box.y,
      }
    },
    [`route-handle-${a}`, `route-handle-${b}`],
  )
  await tapMapAt(editor, halfway)
}

/** Taps the map at a share of its width and height. */
export async function tapMap(editor: Locator, x: number, y: number): Promise<void> {
  const box = (await editor.getByTestId('route-map').boundingBox())!
  await tapMapAt(editor, { x: box.width * x, y: box.height * y })
}
