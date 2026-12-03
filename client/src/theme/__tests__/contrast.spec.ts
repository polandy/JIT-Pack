/**
 * Every ink is legible (FR-21.2, WCAG AA): text tokens against the planes text sits on, in both flavours.
 *
 * Read from the source, like `colour-anchors.spec.ts`: jsdom resolves no custom properties.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const css = readFileSync(
  resolve(process.cwd(), "src/theme/palette.css"),
  "utf8",
);

/** WCAG's minimum for body text. */
const AA_TEXT = 4.5;

/** The neutrals that ink text, quietest first. */
const INKS = [
  "overlay0",
  "overlay1",
  "overlay2",
  "subtext0",
  "subtext1",
  "text",
];
/** Every accent used as text; `larch-deep` is a gradient stop, never ink. */
const ACCENTS = [
  "larch",
  "glacier",
  "pine",
  "moss",
  "straw",
  "ember",
  "heather",
  "lupine",
  "alpenrose",
];
/** Page, card and sunken (G-14). */
const PLANES = ["mantle", "base", "crust"];

/** The palette block of a flavour: Nacht is the first `:root`, Tag the `.jitpack-day` one. */
function flavour(
  selector: ":root {" | ":root.jitpack-day {",
): Map<string, string> {
  const start = css.indexOf(selector);
  const block = css.slice(start, css.indexOf("}", start));
  return new Map(
    [...block.matchAll(/--ct-([a-z0-9-]+):\s*(#[0-9a-f]{6});/g)].map((m) => [
      m[1]!,
      m[2]!,
    ]),
  );
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

describe.each([
  ["Nacht", ":root {"],
  ["Tag", ":root.jitpack-day {"],
] as const)("%s", (_name, selector) => {
  const tokens = flavour(selector);

  it.each([...INKS, ...ACCENTS])(
    "inks %s at 4.5:1 or more on the page, the card and the sunken plane",
    (ink) => {
      const failing = PLANES.map(
        (plane) =>
          [plane, ratio(tokens.get(ink)!, tokens.get(plane)!)] as const,
      ).filter(([, r]) => r < AA_TEXT);
      expect(failing).toEqual([]);
    },
  );
});
