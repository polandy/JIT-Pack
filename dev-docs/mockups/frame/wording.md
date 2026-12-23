# Wording for dev-docs/design-concept.md

Proposed text for E6, E1, E2 and E3. Not committed. Each block names the place it goes to; everything else in the
concept stays as it is. The page beside this file (index.html) shows the result.

## 1. Section 2, table: replace the first three rows

| Width | Frame | Navigation | Content column | Create action | Detail |
|---|---|---|---|---|---|
| < 600 px (phone, reference 412 px) | app bar 56 + page head | tab bar, 4 anchors; none inside a trip | full width, gutter 16 | FAB | bottom sheet |
| 600–899 px (tablet) | same | same | `--jp-measure` = 92vw | FAB | bottom sheet |
| 900–1199 px (desktop) | same | rail 80 px | `--jp-measure` = 600 px, centred | FAB | pane 400 px |

## 2. Section 2: replace the bullet "The frame is fixed, the column scrolls"

- **The bar is fixed, the page head scrolls.** App bar, tab bar, rail, sidebar and a pane never scroll with the
  content. Below 1200 px the page head of a trip view scrolls away with it; on every other screen, and in the wide
  frame, it stays. A list under a FAB ends with `--jp-fab-clear` so its last row is reachable.

## 3. Section 2: add a subsection "The trip frame" after the bullets

### The trip frame

A trip view is every screen a trip's tiles or its ⋮ lead to. All of them share one frame.

- **Height budget.** Below 1200 px, once a trip view has scrolled, its pinned chrome is one row of 56 px at the top and
  nothing at the bottom, safe areas aside. At 390 × 844 px the list keeps 788 px. Whatever else a view wants to pin
  (progress, filter chips, a day strip) scrolls with the content. An open search field takes the name's place in the
  row. What appears for a moment (toast, banner, bulk bar) lies over the content and does not count.
- **The compact row.** When the page head's name has scrolled under the app bar, the bar shows it: the view's name in
  18.5 px, its one figure below („11 von 29 gepackt") and, on the packing list, the progress as a 3 px line in the done
  colour on the bar's lower edge. The name is a button. It opens the trip's view tiles in a bottom sheet.
- **Whole or gone.** The head is never left half visible by the reader's own scroll: a gesture that ends inside it is
  finished in its direction. It returns only at the top of the list, never on an upward scroll further down, because
  that would move every row under the thumb. A scroll nobody made (a focus, a control brought into view) finishes
  nothing.
- **Five rows.** After one swipe on the packing list at 390 × 844 px, at least five rows are fully visible and clear of
  the FAB. The Playwright case measures it.
- **No tab bar inside a trip.** Below 900 px the tab bar stands on every screen outside a trip and on none inside one.
  ‹ leads out.
- **Rows live in cards.** Every list in a trip view is a `.jp-card` on the 16 px gutter, with its section head on the
  same edge. No row runs to the screen edge. A due section is a card too, tinted 7 % ember with an ember edge; its name
  still says „Fällig". A drag grip takes the row's lead slot.

## 4. Section 4, component table: replace these rows

| Component | Job | Specific states and rules |
|---|---|---|
| `AppHeader`, `PageHead` | the frame's two bands; the bar names no page while the head is in sight | at most 3 glyphs, 1 on a tab root; in a trip view the compact row (section 2) takes over once the head has scrolled away; in the wide frame the glyphs become labelled pills |
| `TabBar`, `NavRail`/sidebar | the four anchors | active = brand ink on a brand-tinted pill; one list (`router/anchors.ts`); no tab bar inside a trip |
| Trip view tiles (`TripViewNav`) | switch between a trip's views | in the page head, and in the sheet the compact row opens (68 px tall there); current tile in the action colour and inert; badge on the corner, count in the `aria-label` |
| `QuantityStepper` | packing progress (G-6) | quantity 1 is a checkbox; circles 28 px drawn, their centres and the figure's 44 px apart, so all three targets answer at 44 px without overlapping; `large` 44 px in a sheet; tap ±1, hold completes or clears; full = done colour |
| `QuantityEditor`, `NeededStepper` | how many to bring, how many were needed | `QuantityEditor`: buttons and suggestion chips 44 px drawn, chips 8 px apart; `NeededStepper`: the geometry of a row's `QuantityStepper` |

## 5. Section 4, component table: add this row after "ProgressRing, ProgressFigure"

| Component | Job | Specific states and rules |
|---|---|---|
| `TravelerProgressStrip` | who has packed how much, and a filter by person | below 1200 px compact cards, three to a row, and a dashed *Gemeinsam* line; from 1200 px one card in the 300 px aside with one 52 px row per person (ring, name, „x von y") and *Gemeinsam* as its last row. A name is never cut for the figure's sake, the figure never wraps |

## 6. Section 5: replace the bullet "Touch targets"

- **Touch targets.** Every control answers at least 44 × 44 px (`--jp-hit`), and neighbouring targets do not overlap.
  A control drawn smaller takes `.jp-hit`. It grows visibly instead in two cases: its hit area would reach into a
  neighbour's, or it destroys something and is drawn too small to be recognised. Then it is 44 px in the layout and its
  icon 22 px. 40 px and 36 px targets are defects, not variants.

## 7. Section 8, check 3 "Layout": replace

3. **Layout** — gutter 16 px shared by head and card; only 900 and 1200 as breakpoints; the right measure; the last
   row clears the FAB; a trip view keeps the trip frame of section 2 (56 px pinned once scrolled, no tab bar, rows in
   cards).

## 8. Section 9: remove each line in the PR that fixes it

- „Page gutter differs per screen at 412 px" and „M6 and M25 rows sit on the page, not in a card" (E6).
- „M4's wide aside truncates names in the per-person chips" (E3).
- From „Targets under 44 px without `.jp-hit`": `NeededStepper`, `QuantityEditor`, `MealSheetBody` and
  `WizardReviewStep` (E2).

„M4's FAB covers the group count and the last visible row's control on a phone" stays: nothing here solves it.

## What these sentences contradict today

To be corrected in the PR that builds them, not in the concept:

- **ADR-050** says the bar renders no page title, and that the head is a fixed band. The compact row and the scrolling
  head need a new ADR that supersedes this part. ADR-050's own revisit trigger covers the case (head plus header line
  leave less than half of a 390 px phone for rows).
- **FR-21.17, M04, G-9 and `lib/headScroll.ts`** collapse the head on a downward gesture and bring it back on any
  upward one. The new rule replaces that.
- **G-1, G-9 and `TabBar.vue`** hide the tab bar on the packing list only.
- **FR-25.29 and M04** describe the per-person cards three to a row at every width.
- **ADR-111 stays valid**: eight tiles with words, two rows, at the top of every trip view.
