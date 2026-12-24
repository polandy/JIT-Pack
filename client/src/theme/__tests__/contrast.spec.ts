/** FR-21.2: every text ink clears WCAG AA on its planes, read from source (jsdom resolves no custom properties). */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

const css = readFileSync(resolve(process.cwd(), 'src/theme/palette.css'), 'utf8')

/** WCAG's minimum for body text. */
const AA_TEXT = 4.5

/** The neutrals that ink text, quietest first. */
const INKS = ['overlay0', 'overlay1', 'overlay2', 'subtext0', 'subtext1', 'text']
/** Every accent used as text; `larch-deep` is a gradient stop, never ink. */
const ACCENTS = [
  'larch',
  'glacier',
  'pine',
  'moss',
  'straw',
  'ember',
  'heather',
  'lupine',
  'alpenrose',
]
/** Page, card and sunken (G-14). */
const PLANES = ['mantle', 'base', 'crust']

/** The palette block of a flavour: Nacht is the first `:root`, Tag the `.jitpack-day` one. */
function flavour(selector: ':root {' | ':root.jitpack-day {'): Map<string, string> {
  const start = css.indexOf(selector)
  const block = css.slice(start, css.indexOf('}', start))
  return new Map(
    [...block.matchAll(/--ct-([a-z0-9-]+):\s*(#[0-9a-f]{6});/g)].map((m) => [m[1]!, m[2]!]),
  )
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

/** `share` of `over` mixed into `under`, as `color-mix(in srgb, …)` paints it. */
function mix(over: string, share: number, under: string): string {
  const channel = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16)
  return `#${[1, 3, 5]
    .map((i) => Math.round(channel(over, i) * share + channel(under, i) * (1 - share)))
    .map((c) => c.toString(16).padStart(2, '0'))
    .join('')}`
}

/** The due card's plane, as its token declares it (ADR-116). */
function duePlane(tokens: Map<string, string>): string {
  const share =
    /--jp-surface-due:\s*color-mix\(in srgb, var\(--ct-ember\) (\d+)%, var\(--jp-surface-card\)\);/.exec(
      css,
    )?.[1]
  expect(share, 'palette.css declares no --jp-surface-due').toBe('7')
  return mix(tokens.get('ember')!, Number(share) / 100, tokens.get('base')!)
}

function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

describe.each([
  ['Nacht', ':root {'],
  ['Tag', ':root.jitpack-day {'],
] as const)('%s', (_name, selector) => {
  const tokens = flavour(selector)

  it.each([...INKS, ...ACCENTS])(
    'inks %s at 4.5:1 or more on the page, the card and the sunken plane',
    (ink) => {
      const failing = PLANES.map(
        (plane) => [plane, ratio(tokens.get(ink)!, tokens.get(plane)!)] as const,
      ).filter(([, r]) => r < AA_TEXT)
      expect(failing).toEqual([])
    },
  )

  it.each(['text', 'subtext0', 'subtext1', 'ember', 'glacier'])(
    'inks %s at 4.5:1 or more on the due card',
    (ink) => {
      expect(ratio(tokens.get(ink)!, duePlane(tokens))).toBeGreaterThanOrEqual(AA_TEXT)
    },
  )

  it('inks today’s pill at 4.5:1 or more on its own tint over the due card', () => {
    const pill = mix(tokens.get('glacier')!, 0.14, duePlane(tokens))
    expect(ratio(tokens.get('glacier')!, pill)).toBeGreaterThanOrEqual(AA_TEXT)
  })
})
