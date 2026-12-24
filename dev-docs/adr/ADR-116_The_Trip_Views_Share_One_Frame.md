# ADR-116: The trip views share one frame with a compact row — vs. a trip bar at the bottom or an icon row under the bar

**Status:** Accepted
**Related:** ADR-050 (superseded by this record), ADR-011 (one header bar), ADR-111 (the trip's views are labelled
tiles), ADR-114 (the wide frame), design concept sections 2, 4, 5 and 8, `dev-docs/mockups/frame/`, UI-Spec G-1, G-9,
G-12, M4, M6, M25, FR-21.17, FR-25.29

**Context.** The trip's views do not share a frame. The tab bar is hidden on the packing list alone, the packing list
keeps its rows in cards while the shopping list and the tasks run edge to edge, and what stays on screen over a list
differs per view: at 390 × 844 px, 326 px on the packing list with the head open and 309 px on the shopping list.
M4's head yields on a downward gesture only, then nothing says where one is or how far one has got, any upward gesture
brings the whole block back, and a jump nobody swiped leaves it standing over four rows. ADR-050 accepted the fixed
head as a cost; its revisit trigger, less than half the viewport left for rows, has not fired. The owner approved the
mockup and the wording in `dev-docs/mockups/frame/`.

**Decision Drivers (in priority order):**
1. A scrolled list gets the screen: one row of pinned chrome.
2. Nothing moves the row under the thumb.
3. Every view keeps its word (ADR-111).
4. Where one is, and how far the packing is, stays readable.
5. Switching views is cheap.

---

## Considered Options

### Option A — A compact row in the app bar *(recommended, accepted)*

The head scrolls with the list. Once the name has left the screen, the bar shows the compact row; the name is a button
that opens the view tiles in a bottom sheet. There is no tab bar inside a trip, and rows live in cards.

**Pros**
- 56 px pinned at the top and nothing at the bottom; at 844 px the list keeps 788 px.
- The tiles stay as ADR-111 decided them, at the top of the list and in the sheet.
- The head returns only at the top, so an upward scroll moves no row.

**Cons**
- Switching from a scrolled list takes two taps: the name, then the tile.
- Without the tab bar, the way from the shopping list to the overview is up to three taps instead of one.

### Option B — A trip bar at the bottom

Four of the trip's views and *Mehr* in a bar at the foot, no tiles in the head.

**Pros**
- Nearer to the thumb; the four views are one tap from anywhere in the list.

**Cons**
- 63 px pinned at all times.
- Four views hide behind *Mehr*, against ADR-111.

### Option C — An icon row under the bar

A row of eight view glyphs stays pinned below the app bar.

**Pros**
- One tap switches from anywhere in the list.

**Cons**
- 44 px more pinned.
- Glyphs without words, which ADR-111 rejected.

---

## Decision Matrix

| Driver | Weight | Option A | Option B | Option C |
|---|---|---|---|---|
| The list gets the screen | 5 | 5 — one row | 2 — two bands | 3 — 100 px pinned |
| Nothing moves under the thumb | 4 | 5 — head returns at the top | 5 — no tiles to return | 5 — row never moves |
| Every view keeps its word | 4 | 5 — tiles and sheet | 2 — four behind *Mehr* | 1 — glyphs only |
| Place and progress stay readable | 3 | 5 — name, figure, line | 4 — the current view is marked | 3 — a marked glyph |
| Switching is cheap | 2 | 3 — two taps | 4 — one for four views | 5 — one tap |
| **Total** | | **86** | 58 | 58 |

---

## Decision

**Below 1200 px a trip view's head scrolls away with its content, and the app bar then shows the compact row. Inside a
trip there is no tab bar, and every list is a card.** The rules, with their measures, are the design concept's
*The trip frame* (section 2).

This record replaces ADR-050's fixed head and its bar without a page title on the trip views below 1200 px. The rest
of what ADR-050 decided holds. Its main rules are these; the others (what a tab root's bar shows, the imports as ⋮
words, M9's sort, properties and selection, `AppHeader` holding the budget) are stated in UI-Spec G-12, M2 and M9:

- `PageHead` renders once in the frame, above the outlet and inside the content column, from what each screen
  registers: a title and an optional meta line. On every screen that is not a trip view, and in the wide frame, it
  stays put, and the bar renders no page title.
- The bar carries at most three glyphs, one on a tab root. The surplus becomes words in the ⋮, a count riding in the
  word.
- Back or the logo keep the bar's left corner, the sync glyph and the gear its right one; on a trip view that has a ⋮
  the gear is instead the last entry of that menu, *Einstellungen* (ADR-111). From 900 px the page's glyphs end at the
  content column's right edge. From 1200 px there is no bar (ADR-114).

ADR-111 stays valid: the tiles keep their words and their two rows.

## Consequences

**Positive**
- All trip views look and scroll alike.
- The name and the packing progress stay readable anywhere in a list.
- M6 and M25 share the gutter and the card of the packing list.

**Negative / accepted costs**
- Up to three taps from the shopping list to the overview.
- Rows on M6 and M25 are 32 px narrower.
- The head is finished in the direction of a gesture that ends inside it, which is scroll behaviour the client has to
  own and test.

**Neutral**
- The code and the lower sources still describe the old frame; each is corrected by the change that builds its part.
  They are FR-21.10, FR-21.17, FR-25.29, PRD §3.25 (the search field, the scroll behaviour, *Vollbild*, *Global top app
  bar*), G-1, G-9, G-12 (the search field, *What stays out of the cluster*), M4, M27, `client/CLAUDE.md`,
  `lib/headScroll.ts`, `composables/useHeadScroll.ts`, `components/shell/TabBar.vue` and
  `design-concept/index.html`.

## Revisit Trigger

- A family member losing the way out of a trip, or asking for the tab bar back inside one.
- The compact row needing a second line or a second control to say what the view is.
- Outside a trip, where the head stays fixed: a screen on which it leaves less than half the viewport for rows on a
  390 px phone. The head should then scroll away there too.
