# ADR-114: From 1200 px the frame is a labelled sidebar and a head without a bar — vs. the phone frame stretched

**Status:** Accepted
**Related:** ADR-050 (the page names itself, the bar's cluster), ADR-064 (the detail pane), ADR-111 (the trip's views
as tiles), ADR-011 (the back-target contract), UI-Spec G-1, G-2, G-9, G-12, M2, M4, FR-21.26, E2E-M4-71, E2E-G9-23,
E2E-G9-24, E2E-M2-37, E2E-M4-164

**Context.** From 900 px the frame swaps the tab bar for an 80 px rail and caps the content at `--jp-measure`, 600 px
(FR-21.26). That is the phone's layout with a rail beside it. On a 1920 px monitor the render showed what it costs:
1240 px of empty page either side of a 600 px list, the bar's logo and gear in the window's corners and the page's
actions at the column's edge — three groups of controls on one line, far apart (D10e). M2 asked for a segment tap to
see the archived trips beside the planned ones, and M4's eight view tiles took two rows on a screen with room for one.
The owner approved four decisions on a mockup (`plan.md` of slice 13, decisions A–D); this ADR records them.

**Decision Drivers (in priority order):**
1. **A wide screen shows more at once**: every trip on M2, the summary beside the list on M4.
2. **One place for a screen's controls**: the actions next to the name they act on, not spread over the window.
3. **Phones and the 900–1199 px band stay exactly as they are**; their visual baselines do not move.
4. **Settings rows keep a short line**: a label and its control stay close (FR-21.26's reason still holds there).

---

## Considered Options

### Option A — A wide frame from 1200 px: labelled sidebar, no bar, a wide measure for lists *(accepted)*

From 1200 px the rail becomes a 232 px labelled sidebar (wordmark, the four anchors with words, the sync indicator and
*Einstellungen* at its foot). The bar is not drawn: its back chevron becomes a crumb above the page's name, and the
page's G-12 actions stand labelled on the name's right, the FAB's action as a filled button among them. List screens
(M2 and the trip's views) take `--jp-measure-wide`, `min(100% − 64 px, 1440 px)`; everything else keeps 600 px.

**Pros**
- Every control of a screen sits in one band beside its name; the window's corners hold nothing.
- M2 shows its three slices as stacked sections of cards; M4 puts progress and people beside the list.
- One media query; below it the DOM and CSS paths are the ones the phone and rail baselines already hold.

**Cons**
- Two measures again, though only from 1200 px: going from a trip to settings changes the column's width there.
- A second shape of the header (`AppHeader` inline), so both shapes need cases.

### Option B — The same, from 900 px

**Pros**
- One desktop breakpoint instead of two.

**Cons**
- A 232 px sidebar leaves 668 px on a 900 px window, too little for M4's two columns; the rail band would need its own
  layouts anyway.

### Option C — Keep the bar and the 600 px column, add the sidebar only

**Pros**
- The smallest change; FR-21.26 stays unrevised.

**Cons**
- Fails driver 1 (the column is as narrow as before) and driver 2 (the bar's corners stay 1300 px apart).

---

## Decision Matrix

| Driver | Weight | Option A | Option B | Option C |
|---|---|---|---|---|
| Shows more at once | 5 | 5 — sections, two columns | 4 — cramped below 1200 px | 1 — 600 px |
| One place for controls | 4 | 5 — head band | 5 — same | 2 — corners and column |
| Phones and rail unchanged | 4 | 5 — behind one query | 2 — the rail band changes | 5 — same |
| Settings keep a short line | 3 | 5 — 600 px kept | 5 — same | 5 — same |
| **Total** | | **80** | 63 | 48 |

---

## Decision

**Breakpoints.** 900 px stays the rail and the M5 pane; `useWideLayout()` (`min-width: 1200px`) switches the frame.
Nothing below 1200 px changes.

**The sidebar.** `NavRail` in its `wide` shape: the wordmark linking to M1, the four anchors as labelled rows, and at
its foot the G-2 sync indicator and *Einstellungen*, the latter carrying the back-target origin as the gear did
(`settingsHref`).

**No bar.** `App.vue` does not draw the top `AppHeader` from 1200 px; it renders it `inline` inside the head instead,
one grid with `PageHead`: the crumb (`‹ Zurück`, the back-target contract unchanged), then the name and meta line on
the left and the actions on the right, then the trip's view tiles in one row. The actions are labelled pill buttons;
the ⋮ keeps everything the cap sends there. An action registered `primary` (G-12) is the filled button at the end, and
the page's FAB is not drawn; M2 (*Neue Reise*) and M4 (*Hinzufügen*) register one. The bar's gear and sync glyph
move to the sidebar; the head's collapse on scroll does not apply.

**Measures.** A route with `meta.wideMeasure` (M2) or `meta.tripView` (every trip view, so the views keep one width
as ADR-111 needs) takes `--jp-measure-wide`; the rest keep `--jp-measure`.

**M2.** The segments give way to three stacked sections — active (with the hero), planned, archived — each headed and
counted, an empty one left out. Active and planned trips are a grid of cards (`auto-fill, minmax(340px, 1fr)`);
archived ones stay a list of rows.

**M4.** Two columns: the summary (progress, per person, the tasks to do while packing) in a 300 px sticky aside —
340 px from 1600 px — and the list. From 1600 px, with no item open in the pane, the groups flow in two columns.

## Consequences

**Positive**
- A 1920 px window shows a trip's summary, its whole list and its controls without scrolling sideways or far.
- The window's corners no longer hold controls the page owns.

**Negative / accepted costs**
- From 1200 px the trip's views and M2 are wider than settings and forms, so FR-21.26's one measure holds per band.
- A screen floats its FAB at wide until it registers a primary action; the feature modules' screens still do.
- The header has two shapes to keep in step; `AppHeader` holds both, from one list of registered actions.

**Neutral**
- The behaviour suite's chromium, webkit, single and server projects run at 1100 px, inside the rail band, so the
  existing cases keep the shapes they were written against; the wide frame has its own cases and visual baselines.

## Revisit Trigger

- A third list screen (M7, M9) asking for the wide measure; then the per-route flag becomes a rule.
- A user on a 1200–1400 px window finding M4's two columns cramped.
- The family asking for the bar back on desktop.
