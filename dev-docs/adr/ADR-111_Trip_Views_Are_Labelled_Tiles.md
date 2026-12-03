# ADR-111: The trip's views are labelled tiles in two rows — vs. a scrolling row of glyph pills

**Status:** Accepted
**Related:** ADR-050 (the page names itself, the bar's three-glyph budget), ADR-011 (one header bar, the back-target
contract), ADR-046 (one live page per route), ADR-077 (excursions), ADR-078 (the planner), ADR-092 (the meal plan),
UI-Spec G-2, G-8, G-9, G-12, G-13, G-14, M2, M4, M29, PRD §3.25, §3.29, FR-7.13, FR-19.3, FR-21.17, FR-21.21, FR-25.6,
FR-31, E2E-G2-02, E2E-G9-07, E2E-G12-06, E2E-G12-07, E2E-M4-57, E2E-M2-35

**Context.** A trip has ten views: the ideas it is planned from (§3.29), the packing list, the shopping list, the
tasks, the notes (FR-7.13), the excursions (FR-31), the day plan and the meal plan (FR-29.15, §3.33) — each worked in,
returned to across a trip — and the luggage and the analytics, each read about once a trip. The trip's screens name
them in a switcher inside the page head, rendered once by the frame from `meta.tripView`, so it yields with the name
where a screen collapses its head (FR-21.17).

That switcher was a single row: the current view in words, every other one a bare glyph with its name on a held
press, scrolling sideways with edge fades once it held more than six. The UX review of the running app read it off a
render: eight glyphs nobody had learned, a name that needed a hold to read, and a row whose ends sat behind a swipe
nothing invited. The same review found the bar above it carrying a settings gear and *Zuklappen* on the screen packing
is done on, and a Local Mode glyph in every header repeating a fact the device states once.

**Decision Drivers (in priority order):**
1. **Every worked-in view is visible and named without a gesture** (§3.25). A word read beats a glyph learned.
2. **Nothing scrolls sideways and nothing is cut**, at 360 px and on the Pixel 9 Pro's 410 px (G-13).
3. **Told once.** The frame renders the switcher and the bar from one table; no screen decides either.
4. **The bar holds what is done on the screen.** A control tapped once a session is a word in the ⋮.
5. **Height is not free**, and the head collapses on M4 while scrolling (FR-21.17).

---

## Considered Options

### Option A — Labelled tiles in two rows *(recommended, accepted)*

Each view is a tile: its G-12 glyph with its word under it, the count a badge on the corner. The tiles lay out in
⌈n/2⌉ equal columns, so six are 3 × 2, eight 4 × 2 and nine 5 × 2.

**Pros**
- Every view says its name; nothing is behind a hold, a swipe or a fade.
- Two rows hold up to ten at 360 px with a 48 px tap height; the column count is a rule, not a breakpoint.
- The current view is marked by the tile's colour, so the row still says where you are.

**Cons**
- Two rows, about 110 px of head, on every trip screen where the row was one; on M4 it collapses with the head.
- A word in a quarter of a 360 px phone is set at the smallest text step.

### Option B — Keep the glyph row, add the words below the glyphs

**Pros**
- One row high.

**Cons**
- Words under glyphs widen every pill; eight no longer fit 410 px at all, so the row scrolls further than before.

### Option C — The row of glyph pills as built, with the hold bubble

**Pros**
- The least height.

**Cons**
- Fails driver 1 (a hold to read a name) and driver 2 (a sideways scroll, a pill cut under a fade).

---

## Decision Matrix

| Driver | Weight | Option A | Option B | Option C |
|---|---|---|---|---|
| Visible and named | 5 | 5 — every word in sight | 4 — words, but scrolled | 2 — a hold per name |
| No sideways scroll | 4 | 5 — never | 1 — further than before | 2 — with fades |
| Told once | 4 | 5 — one table | 5 — same | 5 — same |
| The bar holds the screen's work | 3 | 5 — gear and fold in the ⋮ | 5 — same | 3 — unchanged |
| Height | 3 | 3 — two rows, collapses on M4 | 4 — one taller row | 5 — one row |
| **Total** | | **89** | 71 | 62 |

---

## Decision

**The switcher is labelled tiles in two rows** inside the page head, from `meta.tripView`. The tiles are the views a
trip is worked in, in `tripViewPills`' order — the ideas, the packing list, the shopping list, the tasks, the notes,
the excursions, the day plan and the meal plan, the last two only while the trip has both dates (`absentViews`) —
plus the view you stand on when it is none of them. They lay out in `tripViewColumns(n) = ⌈n/2⌉` equal columns. The
current tile wears the action colour, carries `aria-current="page"` and does nothing when tapped. A count is a badge;
the whole label (*„Einkaufen (12)"*) is the tile's `aria-label`. The hold bubble is gone.

A sibling is `router.push`; the packing list, the declared parent of the others, is `navigate(..., 'back',
'replace')`, so returning to it does not mount a second copy (ADR-046).

**The counts.** The shopping tile's is `buyRowCount` — things to buy, the aggregation FR-25.6 defines. The ideas count
the ones nobody has decided on, the excursions the ones ahead with something open. The notes count only what is new
for me, in the action colour (`countIsNew`); every other badge is grey.

**One table, two shapes.** `lib/tripViews.ts` holds each view's word, glyph and path; the tiles and the bar's ⋮ render
from it, and a menu entry keeps the tile's id.

**A ⋮ holds its own context.** *Gepäck* and *Auswertung* are packing's: the frame offers them as words heading the ⋮
of packing's views (M4, M11, M12) and nowhere else, so M6 and M25 have no ⋮. What changes the whole trip lives on M2.

**The bar holds packing's tools.** On a trip's view that has a ⋮, the settings gear is its last entry,
*Einstellungen*; elsewhere it stays a glyph. M4's *Alle zuklappen* is an overflow word; the bar keeps search and
filter.

**Local Mode says itself once.** The G-2 glyph draws nothing in Local Mode's quiet states — *on this device*, and the
moment a write is open — and appears for *not saved* and a waiting update. It stays in the markup, hidden, so its
state remains readable. M2 carries the chip *„Nur auf diesem Gerät"* under its head; tapping it opens the storage and
backup sheet, which the frame provides to it (`OPEN_SYNC_DETAIL`).

## Consequences

**Positive**
- Every worked-in view is named on every trip screen; nothing scrolls and nothing is cut at 360 px.
- The bar of M4 is two glyphs and the ⋮, all three tapped while packing.
- A Local Mode header carries nothing it does not need to say.

**Negative / accepted costs**
- The switcher takes two rows of head on every trip screen instead of one; on M4 it collapses while scrolling.
- Settings from inside a trip is two taps (⋮, *Einstellungen*) rather than one.
- In Local Mode, the storage and backup sheet is reached from M2 or M17, not from every header.
- A Local write in flight shows nothing; *not saved* still does.

**Neutral**
- E2E-G12-07 measures the tiles at 410 and 360 px on packing (eight) and luggage (nine): two rows, every tile wholly
  in the viewport, no horizontal overflow. E2E-G2-02 reads the chip and opens the sheet from it.

## Revisit Trigger

- An eleventh worked-in view: two rows of six columns stop fitting a word at 360 px.
- A family member missing settings inside a trip.
- The household asking for the Local glyph back in the bar.
