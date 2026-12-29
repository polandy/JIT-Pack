# Status

## Harness smoke

Mode: `local` · File: [`smoke.spec.ts`](../../client/e2e/smoke.spec.ts)

- E2E-M19-01 — full since 2026-08-30 — the choice itself, the persistence request and the reload
- E2E-M19-04
- E2E-G7-01 — the Dashboard's half

## Harness: a sheet takes no press before it has arrived

Mode: `local` · File: [`sheet-arrival.spec.ts`](../../client/e2e/sheet-arrival.spec.ts)

no case id — a guarantee of the suite, not of a screen: a modal and an action sheet held halfway in cannot be hit, and
take the press once they stand (`sheetsArriveFirst` in `fixtures.ts`)

## Harness: a tap and a drag on the route map wait for the editor

Mode: `local` · File: [`planner/routeEdit.spec.ts`](../../client/e2e/planner/routeEdit.spec.ts)

no case id — the map helpers of `planner/helpers/m28.ts` steer the pointer themselves, so they are held to the same
guarantee

## M1 dashboard (populated)

Mode: `local` · File: [`dashboard.spec.ts`](../../client/e2e/dashboard.spec.ts)

- E2E-M1-01 — card, open count, three previews, the remainder, and the card into M4
- E2E-M1-02 — a row's preparation in the one *Aufgaben* card with its chip since FR-7.6 — resolved in M5, which
  clears it; listing only since 2026-09-18
- E2E-M1-06/06b — the departure-day section
- E2E-M1-07 — the chip on a task opens its row — the prep card's item name until FR-7.6; its head, count and card
  role since FR-21.28
- E2E-M1-03b — no delegation section without accounts
- E2E-M1-08 — the planned-trips section, and that starting a trip moves it; its head, count and card role since
  FR-21.28
- E2E-M1-10 — FR-7.4 trip todos reported read-only, and the way into the trip
- E2E-M1-11 — the task check and the packing share move independently
- E2E-M1-28/29 — the hero on the road: the day first and the packing one line below on day three; a trip a week out
  keeps the packing hero — UX-02
- **E2E-M1-30** — FR-7.11, UX-15: the head's due line with the overdue apart, no toast on arrival, the count unfolding
  and bringing its block into view, a tick taking a task off the count — since 2026-10-08
- **E2E-M1-31** — UX-15: with no block on M1 the count opens the trip's tasks — since 2026-10-08
- **E2E-M1-32** — FR-7.10: the day plan's empty line in the hero sits tighter than a block with a field — since
  2026-10-25

## Login screen — the third answer

Mode: `local` · File: [`login-screen.spec.ts`](../../client/e2e/login-screen.spec.ts)

- E2E-M19-05 — a `/auth/config` that is neither the endpoints nor the 501 is reported as a failure, never as "no login
  needed"; the sign-in stays

## Navigation / one header bar

Mode: `local` · File: [`navigation.spec.ts`](../../client/e2e/navigation.spec.ts)

- E2E-G9-03 … E2E-G9-08

## M3 trip creation

Mode: `local` · File: [`trip-creation.spec.ts`](../../client/e2e/trip-creation.spec.ts)

- E2E-M3-01
- E2E-M3-03
- E2E-M3-14 — incl. the FR-25.9 absence check
- E2E-M3-05
- E2E-M3-10
- E2E-M3-19
- E2E-M1-05
- E2E-M3-20 — FR-2.1d, no inverted range
- E2E-M3-22 — G-18 one create per press
- **E2E-M3-25** — FR-2.1c/G-16: dates from step 1, the footer measured at 412 px on every step — since 2026-10-07
- **E2E-M3-27** — G-16/D10b: no tab bar, one back that steps back, a flat disabled *Weiter* — since 2026-12-03

## Global navigation & app bar

Mode: `local` · File: [`global-nav.spec.ts`](../../client/e2e/global-nav.spec.ts)

- E2E-G9-09
- E2E-G9-17
- E2E-G1-06
- E2E-G9-10
- E2E-G9-11
- E2E-G9-12
- E2E-G9-13
- E2E-G9-14
- E2E-G9-15
- E2E-G9-16 — UX-17 content column
- E2E-G9-20 — FR-21.26 tablet-gap measure
- E2E-G9-19 — ADR-050 a tab root's head, M1 included since FR-21.27
- E2E-G9-21 — the build names itself once, header vs M17
- E2E-G9-22 — M24 from M9's ⋮ and back, FR-24.12
- **E2E-G9-25** — a view tapped while the page change before it still runs is the one shown, three and four quick taps
  included — since 2026-12-23
- **E2E-G9-26** — back tapped twice during a page change goes back twice — since 2026-12-23
- **E2E-G9-27** — the browser's back among quick taps, then every view still opens — since 2026-12-24
- E2E-G1-01 — partial
- E2E-G1-02 — no tab bar on any screen inside a trip or on the wizard, each left by *‹* from a cold start (ADR-116)
- **E2E-G1-08** — a bottom toast on a trip view stands above the safe area — since 2026-12-25
- **E2E-G1-09** — FAB, thread composer, selection bar, wizard footer and page end clear the safe area without a tab bar — since 2026-12-25
- **E2E-G1-10** — every trip view, the modules' included, at 390×844: one row of 56 px, the head whole or gone — since 2026-12-25
- **E2E-G1-11** — the name in the bar opens the view tiles — since 2026-12-25
- **E2E-G1-12** — a page that does not scroll keeps its head, one that barely does lets it go whole — since 2026-12-25
- **E2E-G1-13** — the bar's figure on the tasks and the excursions — since 2026-12-25
- **E2E-G1-14** — a long name in the bar ends before the glyphs at 1000 px — since 2026-12-25
- ~~E2E-G1-03~~ — retired by D10b → E2E-M3-27
- E2E-G1-04
- E2E-G1-05
- E2E-G1-07
- E2E-G12-01 — partial
- E2E-G12-02
- **E2E-G12-10** — "/" opens the search of the screen on view, and no other — since 2026-12-24
- E2E-G8-02
- E2E-G2-02
- E2E-G2-03
- E2E-G2-08
- E2E-G2-09
- E2E-G7-02
- E2E-G12-05
- E2E-G12-06
- E2E-G12-07 — since 2026-09-25 M6 and M25 carry no ⋮; since 2026-09-26 the fifth pill, *Ausflüge*; since
  2026-09-27 the first, *Ideen*, and the row at 410 px scrolling with the current pill wholly in view; since 2026-12-03
  labelled tiles in two rows at 410 and 360 px, ADR-111
- ~~E2E-G12-08~~ — retired by ADR-111 → E2E-G12-07
- **E2E-G12-09** — FR-29.7: the day plan's tile only with both dates, wholly in view where you stand — since
  2026-10-01
- E2E-G20-01 — G-20: a selection wears the app bar, the first row measured still
- E2E-M3-15
- E2E-M3-16
- E2E-M4-32

## The wide frame (ADR-114)

Mode: `local` · File: [`desktop-wide.spec.ts`](../../client/e2e/desktop-wide.spec.ts)

- **E2E-G9-23** — from 1200 px a labelled sidebar and no bar; the head's crumb, actions and *Hinzufügen*, the tiles
  in one row
- **E2E-G9-24** — M2 and M4 take the wide measure, Settings keeps 600 px
- **E2E-G9-28** — from 1200 px the head creates in place of the FAB on M9, M7 and M8
- **E2E-G9-29** — the same on M11, M25 and M26
- **E2E-G9-30** — the same on M27 and on one excursion
- **E2E-G9-31** — an open pane puts the head's actions on their own row and keeps the clicked line in view
- **E2E-G12-11** — the wide head shows "/" on *Search*; the key opens it on M2 and M4 — since 2026-12-29
- **E2E-M2-37** — stacked sections, planned trips as cards
- **E2E-M4-164** — the summary beside the list, the groups in two columns from 1600 px — since 2026-12-03, at 1280
  and 1920 px
- **E2E-M27-27** — excursions as cards side by side, two at 1280 px and three at 1920 px — since 2026-12-29

## M5 item detail

Mode: `local` · File: [`item-detail.spec.ts`](../../client/e2e/item-detail.spec.ts)

- E2E-M5-09 … E2E-M5-14
- **E2E-M5-37** — D10c: a single item packs with a labelled toggle — since 2026-12-03
- E2E-M5-32 — the indicator's spoken half
- E2E-M5-17
- **E2E-M5-35** — FR-30.8: a trip under way sends no new row to *Vorher kaufen* — since 2026-10-19
- E2E-M5-05 — a note becomes a task
- E2E-M5-23 — the companion offer
- E2E-M5-31 — FR-7.3: the preparation is ticked at the end of its line, measured
- E2E-G8-01 — no delegation picker
- E2E-G4-01 — the notification's landing

## M4/M5 names from the inventory

Mode: `local` · File: [`inventory-names.spec.ts`](../../client/e2e/inventory-names.spec.ts)

- E2E-M4-103 — FR-27.16: the ⋮ sheet, „All", undo, and the entry gone once the names agree
- E2E-M4-104 — and on an archived trip
- E2E-M5-30 — the one-row line in M5

## M4 forgotten radar

Mode: `local` · File: [`forgotten-radar.spec.ts`](../../client/e2e/forgotten-radar.spec.ts)

- **E2E-M4-158** — FR-9.5: the series' archived trip named, its missing item with the comment and no author in Local
  Mode, *Auf die Liste* adds the row and the card goes — since 2026-10-21
- **E2E-M4-159** — *Ausblenden* holds across a reload and only for that trip

## FR-9.6 three verdicts and a reason

Mode: `local` · File: [`trip-verdicts.spec.ts`](../../client/e2e/trip-verdicts.spec.ts)

- **E2E-M4-160** — the closing pass: a skipped row offers only *Hätte mit gemusst*, its reason saved with it; the *+
  Fehlte* line adds a row already judged — since 2026-10-22
- **E2E-M5-36** — M5 on an archived packed row: the verdict moves from *Unnötig dabei* to *Zu viel* with its stepper,
  the reason joins the thread
- **E2E-M14-09** — a *zu viel* „2 von 4" proposes *weniger* 4 → 2 with the reason quoted; *Übernehmen* writes the
  line, and the review opened again proposes nothing

## M4 packing list

Mode: `local` · File: **five files since 2026-09-20** — the unit was one file worth 15 % of the suite's test-seconds,
which is what defeated every attempt to balance the CI legs:
[`packing-list.spec.ts`](../../client/e2e/packing-list.spec.ts) (the list and its rows),
[`packing-list-sheet.spec.ts`](../../client/e2e/packing-list-sheet.spec.ts) (M5 over the list, and what stays rendered),
[`packing-list-shape.spec.ts`](../../client/e2e/packing-list-shape.spec.ts) (head, line and measured layout),
[`packing-list-adding.spec.ts`](../../client/e2e/packing-list-adding.spec.ts) (how a row gets on),
[`trip-tasks.spec.ts`](../../client/e2e/trip-tasks.spec.ts) (FR-7.4/7.6, which is not a packing row at all)

- E2E-M12-06
- E2E-M4-01
- E2E-M4-04
- E2E-M4-36
- E2E-G6-02
- E2E-M4-18 — both directions
- E2E-M4-20
- E2E-M4-21
- E2E-M4-22
- E2E-M4-23
- E2E-M4-44
- E2E-M4-45
- E2E-M4-46
- E2E-M4-47
- E2E-M4-110/111/112 — FR-25.29: per-traveler rings add up to the trip line, taps pick several; none for one traveler;
  none during the closing pass
- E2E-M4-107 — FR-24.11: a new name through the create sheet, offer above the partial hit
- E2E-M4-108 — FR-24.11: the other umlaut spelling adds at once, then „schon drin"
- E2E-M4-163 — FR-25.13b: a picked suggestion adopts its category, a typed name lands in Sonstiges
- E2E-M4-114 — FR-25.13j: the browse-sheet searches and creates a missing name in place
- **E2E-M4-148** — G-14: the figures are a card lined up with the tasks card
- **E2E-M4-147** — FR-25.13d/ADR-075: the browse sheet heads its groups with M9's own heading, count included —
  since 2026-09-24
- E2E-M4-15 — partial
- E2E-M4-02 — partial
- E2E-M4-28 — partial
- E2E-M4-56 — UX-9 name column, revised with the 2026-09-06 row
- E2E-M4-68 — a done row sinks
- E2E-M4-69 — FR-25.22: the reveal bar and the Erledigte switch carry one number
- E2E-M4-57 — UX-13 bar overflow
- E2E-M4-59 — FR-25.13e hide-carried
- E2E-M4-60 … E2E-M4-63 — FR-25.13f: the browse-sheet's two verbs, on a free line and a carried one, and the line's
  own undo
- **E2E-M4-161** — FR-25.13f: ✓ on a per-person set packs the open row and leaves the skipped one skipped — since
  2026-10-26
- **E2E-M4-162** — FR-25.13f/i: a set packed beside its skipped row, nothing open, is settled — no ✓ or ✕, and
  the reset brings both rows back — since 2026-10-27
- E2E-M4-25 — + E2E-M4-08, the prep lifecycle
- E2E-M4-24 — the stamp's time, and that it clears
- **E2E-M4-156** — FR-25.33: the pack snackbar's *Note* opens the note bar with the undo kept; Enter writes the note
  the row and M5 read; E2E-M4-157: its undo takes the tick back — since 2026-10-21
- E2E-M4-11 — the shopping count
- E2E-M4-19 — the shared bucket's word
- E2E-G12-03
- E2E-G12-04
- E2E-G6-01 — the hold, and the row gesture that was swallowing it
- E2E-G6-03 — a near miss beside the checkbox still packs the row
- **E2E-G6-04** — G-6/D8: the stepper's − and ＋ answer a 44 px square — since 2026-12-03
- E2E-M4-66 — FR-20.4: the quick-add names the companions it pulled
- E2E-M4-67 — FR-25.4a: only the unusual mode is drawn
- E2E-M4-70 — ADR-116: the page head leaves with the list and is back at its top only
- E2E-M4-135 — ADR-116: a scroll nobody made moves neither the head nor the rows under it
- **E2E-M4-150** — ADR-116: a focus ends the gesture, so the scroll it brings is not finished — since 2026-09-26
- E2E-M4-71 — FR-21.26: one content measure, kept by every screen the reader steps to; UX-14: the bar's cluster ends
  at the column's right edge, pane shut and open — since 2026-10-07; at 1100 px since ADR-114, which has no bar from
  1200 px
- E2E-M4-72 — FR-21.19: a lone per-person row starts its name where every other row does
- **E2E-M4-153** — UX-03: the *who* column is the lead slot — one x for every name on *Kleidung* at 412 px, the
  column measured — since 2026-10-06
- **E2E-M4-154** — UX-03/FR-25.28: *For whom …* in the row's and the head's menu opens the strip — since
  2026-10-06
- **E2E-M4-155** — UX-18/FR-25.11k: the search opens in the app bar in the name's place and holds there while the list
  scrolls; its ✕ is the round control — since 2026-10-08, in the bar since 2026-12-25
- **E2E-M4-165** — ADR-116: five whole rows after one swipe, the share and its line in the bar — since 2026-12-25
- E2E-M4-73 — FR-21.20: a cluster head stands in the name column and its people step in
- E2E-M4-74 — FR-21.22: the reveal bar wears a button's edge and says which way it goes
- E2E-M4-75 — FR-21.23: the header line as a ring, a sentence and a track
- E2E-M4-76 — FR-21.24: one door to the quick-add
- E2E-M4-77 — FR-24.2: a generated row is filed under the item's tag
- E2E-M4-83/84 — FR-25.13i: a settled line is reset after the sheet was reopened, and the decided-only filter that
  finds it
- E2E-M4-85 — FR-25.11l: the Status facet overrides Erledigte for the picked bucket
- E2E-M4-87 — FR-25.25: the late-packer flag set from the row's own menu, and the way back off it
- E2E-M4-119 — FR-5.9: *Vor Ort kaufen* from the row's menu, read back on the row and in M6, and *Doch mitnehmen* back
- E2E-M4-89 — FR-25.25/G-8: Local Mode offers no assignment seat — the negative half of E2E-M4-90
- E2E-M4-93/94 — FR-25.27: a flagged row sinks to the end of its group, and the *Spätpacker* switch puts those rows
  away without letting the remainder read as done
- ~~E2E-M4-96~~ — moved 2026-09-21 to E2E-M25-01, FR-7.7 — the trip's own tasks are written on M25 now
- E2E-M4-97 — FR-7.4: the todos head the list, open while owed, with a figure in the header
- ~~E2E-M4-105~~ — moved 2026-09-21 to E2E-M25-02, FR-7.7 — E2E-M4-106 still holds the rule for a preparation
- E2E-M4-106 — the same for a preparation, ticked in the task section since FR-7.6
- ~~E2E-M4-134~~ — moved 2026-09-21 to E2E-M25-03, FR-7.7 — which also asserts the *Meine* chip's absence; its
  positive half, ~~E2E-M4-133~~, moved to E2E-M25-05 in the server row
- E2E-M4-136 — FR-7.6: a row's preparation stands among the trip's tasks under its own chip, counted in the one
  figure, and the chip leads to the row
- E2E-M4-137 — FR-7.6/FR-5.8: removing the row takes its preparation with it, and the undo brings both back
- E2E-M4-138 — FR-7.6/UI-Spec M4: both kinds of task are ticked at the row's own edge, measured against the packing
  row's control in the same frame
- **E2E-M4-144** — FR-7.7: finishing the packing moves the open before-tasks to the trip itself, the question counts
  them off the same plan the write reads, and one undo takes rows and tasks back together — since 2026-09-21
- **E2E-M25-07/08/09** — FR-7.8: a task carries one tag of its own, the groups it makes, the drag between them and the
  heading that refuses what it could not head — since 2026-09-21
- **E2E-M25-01/02/03/04** — FR-7.7: M25, a trip's tasks in two phases — the first three moved here from M4, the
  fourth is the salve leaving the packing list and coming back — since 2026-09-21
- ~~E2E-M25-10~~ — moved 2026-09-25 to E2E-M26-01, FR-7.13 — the notes have a view of their own
- **E2E-M25-12** — FR-7.8/ADR-075: a hold selects instead of lifting, and the selection is tagged and moved to the
  other phase in one act each — since 2026-09-24
- **E2E-M25-13** — FR-7.11: a due day set on the task's sheet wears its pill, leads its group and survives a reload,
  and Local Mode says it when the app opens — since 2026-09-25
- **E2E-M4-149** — FR-7.12: finishing the packing moves both kinds of purchase to the destination under one undo,
  closes *before* on M6 and M25, and reopening lifts it — since 2026-09-25; M25's *before* read as the folded line at
  the end since FR-7.14
- **E2E-M25-14/15/16/17** — FR-7.14: M25 reworked — a task filed with tag and day as it is typed and read in the
  *Fällig* block on top, the FAB to the field; words corrected on the sheet and *Erledigt* as its first act; the
  selection dated, ticked off and deleted in one act each; a trip under way files a new task for the road — since
  2026-09-25
- **E2E-M25-19** — FR-7.14/FR-30.8: a trip started ahead of its date takes nothing new *before* — M25's composer,
  sheet and selection, and M6's composer — since 2026-09-26
- **E2E-M25-20** — FR-7.17: a task put in place by hand inside its group, drawn with the insert line and kept across a
  reload — since 2026-09-30
- **E2E-M6-41** — FR-30.14: a bought entry put back on the list from its row as a new entry, the purchase kept; *On
  the list* while it stands open; the toast's undo — since 2026-10-04
- **E2E-M25-21** — FR-21.24: the composer behind the ＋ — open on a trip with no task, ✕ and Escape close it,
  closed on arrival once there is a task — since 2026-10-07
- **E2E-M25-22** — FR-7.18: a reminder time beside the due day, worn on the pill across a reload and taken off again
  — since 2026-10-23
- **E2E-M25-24** — FR-7.8: a batch that changes nothing says so, with no undo — since 2026-10-27
- **E2E-M25-25** — ADR-116: M6-47's cards on M25, and the due card painted in its own plane — since 2026-12-24
- **E2E-M25-23** — FR-13.4/ADR-106: a series task names its series, its pill moves with the start; a day chosen on the
  sheet replaces the lead and stays put — since 2026-10-23

## FR-25.21 membership · FR-25.8 per-person quick-add · FR-25.28 the for-whom strip

Every case in this row runs through the strip since 2026-09-18; the membership sheet is gone.

Mode: `local` · File: [`membership.spec.ts`](../../client/e2e/membership.spec.ts)

- E2E-M5-33 — G-13: *Gemeinsam* and every name whole at 360/412 px, M5 and quick-add
- E2E-M5-34 — five travelers scroll the line under the fades
- E2E-M5-18
- E2E-M5-19
- E2E-M5-20
- E2E-M5-24 — FR-21.16: the head is set louder than its children, read off computed type
- E2E-M5-21 — the state follows the numbers — implemented since 2026-08-30 and missing from this row until the M5
  audit
- E2E-M5-26 — FR-25.21c: *Alle* adds the missing travelers and keeps a chosen amount; its row-layout clause was
  retired with the sheet it measured
- E2E-M4-12/E2E-M4-58 — one cluster, not N items
- E2E-M4-14 — packing one instance does not flatten the other
- E2E-M4-64 — G-8: the strip is absent
- ~~E2E-M4-65~~ — retired 2026-09-18: no editor follows an add, so the sheet has nothing to make way for —
  E2E-M4-102 holds the opposite rule
- E2E-M4-100 — FR-25.28: the seat unfolds a strip that follows its item from row to cluster; at most one; the head's
  people chip since UX-03
- E2E-M4-101 — the last traveler leaves silently, progress kept
- E2E-M4-102 — a browse-sheet add is deaf to the composer's strip
- E2E-M5-29 — M5 closes with the row it stood on
- E2E-M4-78/79 — FR-25.13g: „für alle" on a free line and on a carried one
- E2E-M4-80/81 — FR-25.13h: assigning travelers, multi-select — the avatar buttons up to three, the long-press menu
  above
- E2E-M4-82 — FR-25.23: the cluster folds, starts shut, and the shut head answers with faces and an open count
- E2E-M4-113 — FR-25.30: filtered to one traveler the instance is a plain row, ticked without opening; clearing the
  filter restores the cluster
- E2E-M4-88 — FR-25.26: the head sets the late-packer flag on every instance, asserted per instance in M5, and takes
  it back off
- E2E-M4-117 — FR-25.26 widened: the head's *Menge* reaches each child, its skip takes the whole cluster and one undo
  returns it
- E2E-M4-118 — the head removes every instance behind one undo
- E2E-M4-132 — FR-5.9 from the head: every instance bought there, read per child in M5, *Doch mitnehmen* undone back
  per instance

## Insecure context (NFR-SEC)

Mode: `local` · File: [`insecure-context.spec.ts`](../../client/e2e/insecure-context.spec.ts)

- E2E-NFR-SEC-01 … E2E-NFR-SEC-05 — the id source, an inventory item, a trip, a group and a Local Mode photo without
  `crypto.subtle`

## M4 per-person progress

Mode: `local` · File: [`traveler-progress.spec.ts`](../../client/e2e/traveler-progress.spec.ts)

- E2E-M4-110
- E2E-M4-111
- E2E-M4-112

## G-3 packing claim

Mode: `local` · File: [`lock-claim.spec.ts`](../../client/e2e/lock-claim.spec.ts)

- E2E-M4-49
- E2E-M4-50

## FR-9.3 judging a trip

Mode: `local` · File: [`closing-pass.spec.ts`](../../client/e2e/closing-pass.spec.ts)

- E2E-M4-51 … E2E-M4-55

## FR-5.10 finishing the packing · FR-30.8 the list that is now

Mode: `local` · File: [`close-packing.spec.ts`](../../client/e2e/close-packing.spec.ts)

- E2E-M4-139 — the step asks, decides, says so, and one undo takes it all back including the stamp
- E2E-M4-140 — variant P1: a half-packed row keeps what is in the bag — asserted on the trip's figure, which a skip
  would have left at 0/0
- E2E-M4-141 — a finished list still takes an addition, and takes it as packed without reopening
- E2E-M4-142 — *Wieder öffnen* lifts the stamp and leaves every decision standing — the half the undo does not
  cover
- E2E-M4-143 — the last row packed raises the same question by itself, and *Later* changes nothing
- **E2E-M4-146** — FR-5.11: on a closed list the composer asks *packed* or *forgotten*; *forgotten* records a thing
  that stayed home — neither packed nor open, in its own words — since 2026-09-21
- **E2E-M4-145** — FR-25.2/FR-25.11e: the reveal bar over what the close decided counts a skipped row under a word
  that is true of it — *„Show 2 done"*, the same in the other direction, and *„All done 🎉"* in the empty state
  above it — since 2026-09-21
- E2E-M1-25 — the dashboard drops the packing figure and names the phase in the date line — no finished line since
  FR-7.10
- E2E-M1-26 — the hero's task block adds, ticks, folds; adding to a folded block moves its count and not the fold
- E2E-M1-27 — the shopping block adds and buys; no control inside a link
- E2E-M6-30 — M6 opens at the destination once the packing is closed, on a trip still *planning*
- **E2E-M4-151** — FR-7.16: M2's *Start* on an open packing asks on M4; *Finish and start* is one act under one undo;
  what it carried stands under *„From before departure"* on M6 and M25
- **E2E-M4-152** — *Start only* leaves the packing open
- **E2E-M6-38** — the carried heading holds what the close carried, not what was written afterwards

## Typography

Mode: `local` · File: [`typography.spec.ts`](../../client/e2e/typography.spec.ts)

- E2E-G13-01 … E2E-G13-06

## Colour anchors

Mode: `local` · File: [`colour-anchors.spec.ts`](../../client/e2e/colour-anchors.spec.ts)

- E2E-G11-02
- E2E-G11-03
- E2E-G11-04
- E2E-G11-05
- E2E-G11-06
- E2E-G11-07 — FR-7.3 preparation badge ink

## Start animation (G-22, FR-21.29, since 2026-10-08)

Mode: `local` · File: [`splash.spec.ts`](../../client/e2e/splash.spec.ts)

- E2E-G22-01 … E2E-G22-07

## Toasts one at a time (G-23, FR-6.2, since 2026-10-27)

Mode: `server` · File: [`multi-user.spec.ts`](../../client/e2e/server/multi-user.spec.ts)

- E2E-G23-01
- E2E-G23-02

Mode: `local` · File: [`group-to-trip.spec.ts`](../../client/e2e/group-to-trip.spec.ts)

- **E2E-G23-03** — one toast at the bottom, since 2026-12-29

## Boot and error states (G-24, since 2026-12-02)

Mode: `single`, `local` · File: [`server-unreachable.spec.ts`](../../client/e2e/single/server-unreachable.spec.ts),
[`boot-error-states.spec.ts`](../../client/e2e/boot-error-states.spec.ts)

- E2E-G24-01
- E2E-G24-06 — `single`
- E2E-G24-02 … E2E-G24-05 — `local`

## What is new after an update (G-25, since 2026-12-29)

Mode: `local` · File: [`whats-new.spec.ts`](../../client/e2e/whats-new.spec.ts)

- E2E-G25-01 … E2E-G25-10

## Visual baselines

Mode: `local` · File: [`visual.spec.ts`](../../client/e2e/visual.spec.ts)

- E2E-VIS-01 … E2E-VIS-17 — VIS-13 M25 since 2026-09-21, VIS-14 M26 since 2026-09-25 — the list and a thread's
  view; VIS-15 M10 and VIS-16 M17 in Local Mode since 2026-10-27; VIS-17 M1's hero after the packing

## Pack-out & undo

Mode: `local` · File: [`pack-out.spec.ts`](../../client/e2e/pack-out.spec.ts)

- E2E-M4-33
- E2E-M4-34
- ~~E2E-M4-35~~ — reversed by FR-25.31 → E2E-M4-120

## Every act on the list can be undone (FR-25.31)

Mode: `local` · File: [`undo-every-act.spec.ts`](../../client/e2e/undo-every-act.spec.ts)

- E2E-M4-120 — un-pack
- E2E-M4-121 — amount, ＋ step, confirmed removal
- E2E-M4-122 — late packer from the menu
- E2E-M4-123 — closing-pass verdict, saved from the sheet
- ~~E2E-M4-124~~ — moved 2026-09-21 to E2E-M25-06, FR-7.7 — a task is removed where it now lives
- E2E-M4-125 — unskip, claim
- E2E-M4-126 — cluster fan-out, in `membership.spec.ts`

## Search lifts the reveal switches (FR-25.32), the Erledigte switch keeps its tick, a short list does not jump

Mode: `local` · File: [`packing-list.spec.ts`](../../client/e2e/packing-list.spec.ts)

- E2E-M4-127
- E2E-M4-128
- E2E-M4-129

## Deliberately not packed

Mode: `local` · File: [`skip-item.spec.ts`](../../client/e2e/skip-item.spec.ts)

- E2E-M4-37 … E2E-M4-42
- E2E-M5-16

## Taken off the list (FR-5.8)

Mode: `local` · File: [`remove-item.spec.ts`](../../client/e2e/remove-item.spec.ts)

- E2E-M4-91
- E2E-M4-92
- E2E-M4-95
- E2E-M4-115 — ADR-065: the unused inventory item goes along
- E2E-M4-116 — FR-25.21: one traveler's instance goes, the other's stays packed

## Surfaces

Mode: `local` · File: [`surfaces.spec.ts`](../../client/e2e/surfaces.spec.ts)

- E2E-G14-01
- E2E-G14-02
- E2E-G14-03
- E2E-G14-04
- E2E-G14-05
- E2E-G14-06
- E2E-G14-07
- E2E-G14-08

## M7 template scopes

Mode: `local` · File: [`template-list.spec.ts`](../../client/e2e/template-list.spec.ts)

- E2E-M7-04
- E2E-M7-05 — the header icon into M18
- E2E-M7-06 — both empty states
- E2E-M7-07 — three tests here plus the include half in the M8 unit
- E2E-M7-08
- E2E-M7-09
- E2E-M7-10 — two tests
- E2E-M7-12 — FR-18.2 share, three tests
- E2E-M7-13 — FR-21.11 head inset

## M8 template editor

Mode: `local` · File: [`template-editor.spec.ts`](../../client/e2e/template-editor.spec.ts)

- E2E-M8-01
- E2E-M8-02
- E2E-M8-03
- E2E-M8-04
- E2E-M8-05
- E2E-M8-06 — its own test only since the 2026-08-30 audit
- E2E-M8-07 — incl. E2E-M7-07's include half
- E2E-M8-08
- E2E-M8-10
- E2E-M8-11 — editor half
- E2E-M8-12
- E2E-M8-13
- E2E-M8-14
- E2E-M8-15
- E2E-M8-16
- E2E-M8-17
- E2E-M8-21
- E2E-M8-22
- E2E-M8-23 — two tests
- E2E-M8-18
- E2E-M8-24 — two tests
- E2E-M8-26 — FR-7.4 trip tasks, one test per scope
- E2E-M8-27 — FR-24.11: an unknown name becomes a position only through the create sheet
- E2E-M8-28 — FR-28.8 on the fold row and the quick-add card
- E2E-M8-29 — FR-21.11 head inset
- E2E-M8-30 — FR-27.14 footer inside a phone screen

## M6 shopping

Own entries, packing rows by projection, FR-25.11j reveal, FR-25.6 aggregation, FR-30.4 purchase stamp, FR-30.15 bought
by day.

Mode: `local` · File: [`shopping/shopping.spec.ts`](../../client/e2e/shopping/shopping.spec.ts)

- E2E-M6-29 — `single`, `shopping/single/purchase-stamp.spec.ts`: the buyer named from the server
- E2E-M6-26/27/28 — FR-30: an entry reaches no packing figure; bought, put back, removed across reloads; a packing row
  is listed exactly while its mode says so
- E2E-M6-31 — FR-30.9: one tag per entry, the open list grouped by it, a reveal filed by day, not tag, that names the
  tag, the check-off at the end of the row
- E2E-M6-32 — FR-30.9: several entries, tagged or not, retagged in one act via an inline selection, entered by a long
  press or the header icon, with an undo
- E2E-M6-33 — FR-25.11j: a bought row leaves smoothly with its own undo toast, ahead of the reveal
- E2E-M6-34 — FR-30.9: a grip drags one entry into another tag via `useDragToGroup`, and refuses a packing-projected
  heading
- E2E-M6-35 — FR-30.10: a due day set in the entry sheet — the pill, the entry in the *Fällig* block since
  FR-30.11, M1's card and its due line since UX-15
- **E2E-M6-36** — FR-30.11: M6 reads like M25 — both lists on one screen, the *Fällig* block above them, the
  composer's list and day chips, an entry removed from its sheet — since 2026-09-26; the tab-, ✕- and reveal-reading
  cases revised the same day
- E2E-M6-01/04
- E2E-M6-17 — **with E2E-FLOW-03**, whose journey it already was — since 2026-08-31 it also reads the state the row
  arrives in
- E2E-M6-22
- E2E-M6-05
- E2E-M6-06
- ~~E2E-M6-21, E2E-M6-25~~ retired with M6's composer (FR-30.2)
- **E2E-M6-39** — FR-30.13: an own entry and a packing line put in place by hand inside their headings, kept across a
  reload — since 2026-09-30
- **E2E-M6-40** — FR-30.9: a selection across two groups removed in one act; one undo puts every entry back under its
  tag, kept across a reload — since 2026-09-30
- **E2E-M6-42** — FR-30.15: purchases on three days filed under *Today*, *Yesterday* and a date, the latest first, the
  stamp the time alone — since 2026-10-05
- **E2E-M6-46** — from 1200 px the head creates in place of M6's FAB
- **E2E-M6-48** — G-1/ADR-116: the bar's figure, and the ＋ brings the head back with the composer — since 2026-12-25
- **E2E-M6-47** — ADR-116: every row in a card on the 16 px gutter, nothing past the page's edge, at five widths — since
  2026-12-24
- **E2E-M6-45** — FR-30.9: a batch that writes nothing says so, with no Undo — since 2026-10-28
- **E2E-M6-44** — FR-30.10, UX-15: the due line's purchase count unfolds M1's *Einkaufen* block and brings it into
  view — since 2026-10-08
- **E2E-M6-43** — FR-21.24: the composer behind the ＋ — open on an empty list, ✕ and Escape close it, closed on
  arrival once there is an entry; E2E-M6-15 now opens it from a scrolled list — since 2026-10-07

## M9/M10 inventory & item editor

Mode: `local` · File: [`inventory-list.spec.ts`](../../client/e2e/inventory-list.spec.ts),
[`inventory-search.spec.ts`](../../client/e2e/inventory-search.spec.ts),
[`inventory-bulk.spec.ts`](../../client/e2e/inventory-bulk.spec.ts),
[`inventory-tags.spec.ts`](../../client/e2e/inventory-tags.spec.ts),
[`item-editor-create.spec.ts`](../../client/e2e/item-editor-create.spec.ts),
[`item-editor-tags.spec.ts`](../../client/e2e/item-editor-tags.spec.ts),
[`item-editor-sections.spec.ts`](../../client/e2e/item-editor-sections.spec.ts),
[`item-editor-rear-view.spec.ts`](../../client/e2e/item-editor-rear-view.spec.ts)

- E2E-M9-01
- E2E-M9-06
- E2E-M9-05
- ~~E2E-M9-08~~ — retired with the tag axis, FR-24.8
- E2E-M9-10 — search filters
- E2E-M9-14 — three chips + the filter sheet, FR-24.8
- E2E-M9-15 — the jump, FR-24.8
- E2E-M9-16 — the bulk refile, FR-24.9
- **E2E-M9-35** — a batch that writes nothing says so, with no Undo — FR-24.9, since 2026-10-28
- **E2E-M9-31** — a hold selects, a tap picks, outside the mode a tap opens — FR-24.9/ADR-075, since 2026-09-24
- **E2E-M9-26** — the bulk link, both directions and the undo — FR-24.9 widened/FR-20.1, since 2026-09-20
- E2E-M9-17 / E2E-M9-18 / E2E-M9-19 — the tag manager: rename, the refused delete, the merge — FR-24.10
- **E2E-M9-28** — several tags merged in one act — FR-24.14, since 2026-09-20
- **E2E-M9-32** — the tag manager selects like the lists: a hold picks, the merge waits in the bulk bar —
  FR-24.14/ADR-075, since 2026-09-24
- **E2E-M9-33** — a tag is dragged by its grip to another place on the axis — FR-24.10/ADR-075, since 2026-09-24
- **E2E-M9-30** — two duplicate items merged into one, and the loser says where it went — FR-24.15/ADR-069, since
  2026-09-20
- **E2E-M9-36** — a merge that cannot copy the photo changes nothing, FR-24.15/ADR-069 — `single`,
  `single/item-photo.spec.ts`, since 2026-12-28
- E2E-M9-20 — the hidden items are named, FR-24.3 — lives in `restore-retired.spec.ts`
- E2E-M9-21 / E2E-M9-22 — the search creates what it did not find, FR-24.11
- E2E-M9-23 — a retired name is offered back, FR-24.11 — lives in `restore-retired.spec.ts`
- E2E-M10-21 — the chip's two targets, FR-24.9
- E2E-M10-22 — the same while creating, FR-24.9
- E2E-M9-11 — umlaut + tag search, FR-24.7
- E2E-M9-12 — the filtered dead end, FR-24.7
- E2E-M9-13 — the tool bar stays, FR-24.6
- E2E-M9-04 — empty state → M15
- E2E-M10-07
- E2E-M10-08
- E2E-M10-10 — renumbered 2026-08-30 — they ran as M10-01 … M10-05
- E2E-M10-03
- E2E-M10-04 — new 2026-08-30
- **E2E-M10-34** — a photo picked offline says it was not uploaded, FR-22.1 — `single`, `single/item-photo.spec.ts`,
  since 2026-12-28
- E2E-M10-20 — new 2026-09-12
- E2E-M10-23–28 — both dependency pickers create and restore, FR-24.11
- E2E-M10-13 — German-seeded
- **E2E-M10-16** — FR-24.1: every tag offered, folded to two measured lines; one tap opens the rest, and it stays open
  for the session — revised 2026-10-20
- **E2E-M10-32** — FR-24.1/24.5, G-5: weight and price kept across the create, an edit and a reopen — since
  2026-10-10
- **E2E-M10-33** — D10d: the tags head is a name, the hint under it — since 2026-12-03

## FR-1.9 no default assignee in Local Mode (G-8)

Mode: `local` · File: [`item-editor-create.spec.ts`](../../client/e2e/item-editor-create.spec.ts)

- E2E-M10-30

## FR-24.3 lifecycle delete

Mode: `local` · File: [`lifecycle-delete.spec.ts`](../../client/e2e/lifecycle-delete.spec.ts)

- E2E-M10-14
- E2E-M10-15
- E2E-M7-11

## M24 cleanup, tag marks, creating a tag where it is given

Mode: `local` · File: [`inventory-cleanup.spec.ts`](../../client/e2e/inventory-cleanup.spec.ts)

- E2E-M24-01 — the untagged rule: M9's count, the reasoned suggestion, filed on M9
- E2E-M24-02 — *Tag wählen* creates the tag
- E2E-M24-03 — *Behalten* survives a reload
- E2E-M24-04 — a rule switched off, M9's count agrees
- E2E-M9-24 — FR-24.9: the give sheet creates the tag it did not find, and the undo removes it
- E2E-M9-25 — FR-24.13: a tag's mark, set in the manager, on the heading and lent to a row under a search
- E2E-M9-34 — G-15, UX-19: under its own heading the row stops borrowing — Technik shows only Kamera's and
  Powerbank's marks; the alphabetical run lends again. *Lange nicht gebraucht* is unit-only — no clock seam to date a
  trip months back

## FR-24.3 restore (M23)

Mode: `local` · File: [`restore-retired.spec.ts`](../../client/e2e/restore-retired.spec.ts)

- E2E-M23-01
- E2E-M23-02
- E2E-M23-03
- E2E-M23-04 — the Vorlage half
- **E2E-M23-06** — a right-click selects, a batch restores the free names and leaves the taken one selected —
  ADR-075, since 2026-09-24
- E2E-M4-109 — FR-24.11: the composer restores a retired name instead of creating it again

## §3.28 the item mark

Mode: `local` · File: [`item-mark.spec.ts`](../../client/e2e/item-mark.spec.ts)

- E2E-M10-11
- E2E-M10-12
- E2E-M9-07
- E2E-M4-48
- E2E-G15-01
- E2E-G15-02
- E2E-G15-03
- E2E-M5-15

## M11 containers

Mode: `local` · File: [`containers.spec.ts`](../../client/e2e/containers.spec.ts)

- E2E-M11-02
- E2E-M11-04
- E2E-M11-05 — incl. M11-01's create/edit and, since 2026-08-30, FR-25.15's absent Save button
- E2E-M11-06 — incl. M11-01's delete, M11-03 folded in
- E2E-M5-22 — M5 moves an item between two of them
- E2E-M11-07 — UX-8 empty state
- **E2E-M11-08** — a right-click selects unassigned rows, one pick assigns them all — FR-10.2/ADR-075, since
  2026-09-24
- **E2E-M11-09** — no two bucket rows read alike — the traveller on the second line, UX-13, since 2026-10-07

## M12 analytics

Mode: `local` · File: [`analytics.spec.ts`](../../client/e2e/analytics.spec.ts)

- E2E-M12-01 — rewritten 2026-08-30: the Gepäck dimension over a real bag, FR-10.4
- E2E-M12-02 — incl. the UX-11 tile absences
- E2E-M12-03 — both halves since 2026-08-21
- E2E-M12-04
- E2E-M12-05
- E2E-M12-07
- E2E-M12-08 — several bars picked into one facet

## M2 trip list rows

Mode: `local` · File: [`trip-list.spec.ts`](../../client/e2e/trip-list.spec.ts)

- E2E-M2-12 — locale dates, UX-5
- E2E-M2-08 — the *Imported* chip
- E2E-M2-03 — the traveller pile
- **E2E-M2-36** — UX-20: a planned row is three lines at 412 px — no ring, one FR-27.4 chip with both counts, its
  sheet and the way to the trip — since 2026-10-08, in
  [`group-refresh.spec.ts`](../../client/e2e/group-refresh.spec.ts)
- E2E-M2-02 — series grouping → M16
- E2E-M2-16 — the empty state

## M2 hero (FR-21.15)

Mode: `local` · File: [`trip-list.spec.ts`](../../client/e2e/trip-list.spec.ts)

- E2E-M2-17 — the running trip is a card, keeps its actions and the row menu, and is not also a row
- E2E-M2-35 — M1's phase and day counter, no glyph row, the ⋮ opens the menu's words
- E2E-M2-35b — no ⋮ on touch

## M2 row actions (the hold / right-click menu; a slide until 2026-09-24)

Mode: `local` · File: [`trip-list.spec.ts`](../../client/e2e/trip-list.spec.ts)

- **E2E-M2-34** — the trip's properties and lifecycle steps are the row's alone; *Finish trip* opens M4's closing
  pass, 2026-09-25
- **E2E-M2-19** — a right-click opens the menu, *Start* moves the trip off *Planned*, and a tap still opens a trip —
  since 2026-09-24
- E2E-M2-06 — no Share without a session
- E2E-M2-07 — export, both branches
- E2E-M2-38 — the calendar file, and no entry on an undated trip

## M2 opening segment (FR-2.8)

Mode: `local` · File: [`trip-list.spec.ts`](../../client/e2e/trip-list.spec.ts)

- E2E-M2-13
- E2E-M2-13b
- E2E-M2-13c
- E2E-M2-13d

## FR-27.4 group changes

Mode: `local` · File: [`group-refresh.spec.ts`](../../client/e2e/group-refresh.spec.ts)

- E2E-M8-09
- E2E-M8-19

## M3 composed templates

Mode: `local` · File: [`trip-composition.spec.ts`](../../client/e2e/trip-composition.spec.ts)

- **E2E-M3-02** — FR-13.1/13.2: series defaults prefill empty chips only
- **E2E-M3-06** — FR-2.2/2.3/15.2: deduped count, overlap with strategy, season exclusion with reason
- **E2E-M3-08** — FR-14.1/14.2: template quantity and the one-tap history suggestion
- **E2E-M3-09** — FR-13.3: the series checklist offered on step 4, ticked it lands on the trip, unticked it stays
  behind — all since 2026-11-19
- E2E-M3-11
- E2E-M3-13
- E2E-M3-18
- E2E-M3-21 — FR-2.5b empty roster
- **E2E-M3-07** — FR-20.3/20.4: the footer names the required companion, step 4 says which main item brought it and
  which one was already a position, and the suggested one joins only once ticked — since 2026-11-19
- E2E-M3-23 — FR-7.4 trip tasks deduplicated, and no preparation
- **E2E-M3-26** — FR-13.4: the series' tasks carried over beside the Vorlage's, each text once on M25, the lead's day
  on the pill — local leg, since 2026-10-23; the seat half is below, under "Two accounts on one instance",
  `server/multi-user.spec.ts`

## FR-27.10 group into a running trip

Mode: `local` · File: [`group-to-trip.spec.ts`](../../client/e2e/group-to-trip.spec.ts)

- E2E-M4-26 — two cases
- E2E-M4-27
- E2E-M8-20

## M15 spreadsheet import

Mode: `local` · File: [`spreadsheet-import.spec.ts`](../../client/e2e/spreadsheet-import.spec.ts)

- E2E-M15-06
- E2E-M15-07
- E2E-M15-08
- E2E-M15-10 — G-17 file trigger
- E2E-M15-03
- E2E-M15-11
- E2E-M15-12 — all three new 2026-08-30
- E2E-M15-13
- E2E-M15-02
- E2E-M15-04b — the three promises built 2026-08-31
- **E2E-NFR-07** — the state behind the refusal, 2026-09-01

## M2 trip progress

Mode: `single` · File: [`single/server-sync.spec.ts`](../../client/e2e/single/server-sync.spec.ts)

- E2E-M2-10

## Clone without opening the source

Mode: `single` · File: [`single/server-sync.spec.ts`](../../client/e2e/single/server-sync.spec.ts)

- E2E-M2-11

## Sync paging

Mode: `single` · File: [`single/server-sync.spec.ts`](../../client/e2e/single/server-sync.spec.ts)

- E2E-SYNC-01

## G-5 optimistic write, refused

Mode: `single` · File: [`single/server-sync.spec.ts`](../../client/e2e/single/server-sync.spec.ts)

- E2E-G5-01

## M2 opening segment, settled guard

Mode: `single` · File: [`single/opening-segment.spec.ts`](../../client/e2e/single/opening-segment.spec.ts)

- E2E-M2-14

## M2 empty state waits for the list (ADR-033, G-7)

Mode: `single` · File: [`single/opening-segment.spec.ts`](../../client/e2e/single/opening-segment.spec.ts)

- E2E-M2-18

## M16 series tasks, Single-User (G-8)

Mode: `single` · File: [`single/series-tasks.spec.ts`](../../client/e2e/single/series-tasks.spec.ts)

- **E2E-M16-06** — FR-13.4: no default-assignee picker and no seat — the directory holds the one user — since
  2026-10-24

## A derived figure waits for its rows too (ADR-033, G-7)

Mode: `single` · File: [`single/empty-state-hydration.spec.ts`](../../client/e2e/single/empty-state-hydration.spec.ts),
[`single/opening-segment.spec.ts`](../../client/e2e/single/opening-segment.spec.ts)

- E2E-M6-24 — M6's tab counts, trip partition
- E2E-M23-05 — M23's segment counts, master partition; M4's header figure is E2E-M4-86's new clause plus
  `PackingListPage.spec.ts`

## Every G-7 state waits for its rows (ADR-033, swept 2026-09-13)

Mode: `single` · File: [`single/empty-state-hydration.spec.ts`](../../client/e2e/single/empty-state-hydration.spec.ts)

- E2E-M4-86 — the trip partition, held pull; since 2026-09-16 it also pins the header figure's absence and its return;
  the master-partition and fetch-backed screens are unit-proved one spec each — `DashboardPage.spec.ts`,
  `TemplateListPage.spec.ts`, `ItemInventoryPage.spec.ts`, `RetiredMasterPage.spec.ts`, `TripMembersPage.spec.ts`,
  `ContainerPage.spec.ts`, `ShoppingPage.spec.ts`, `ConflictLogPage.spec.ts`

## Single-User is discovered, not configured (invariant 5)

Mode: `single` · File: [`single/mode-discovery.spec.ts`](../../client/e2e/single/mode-discovery.spec.ts)

- E2E-M19-02 **/ E2E-NFR-02** (the `single` destination; the `server` one is `loginAs`)

## Editable display name and profile circle (FR-17.13, FR-23.4a)

Mode: `single` · File: [`single/settings-profile.spec.ts`](../../client/e2e/single/settings-profile.spec.ts)

- E2E-M17-04

## Avatar pan/zoom crop and upload (FR-17.13)

Mode: `single` · File: [`single/settings-profile.spec.ts`](../../client/e2e/single/settings-profile.spec.ts)

- E2E-M17-12

## Profile under an OIDC session: picture editable, name not (FR-17.13, revised 2026-08-29)

Mode: `server` · File: [`server/settings-profile.spec.ts`](../../client/e2e/server/settings-profile.spec.ts)

- E2E-M17-05
- E2E-M17-05b

## M18 backup & restore (restore list)

Mode: `local` · File: [`backup-restore.spec.ts`](../../client/e2e/backup-restore.spec.ts)

- E2E-M18-05
- E2E-M18-06
- E2E-M18-07
- E2E-M18-08
- E2E-M18-09
- E2E-M18-10
- E2E-M18-11
- E2E-M18-12
- **E2E-M18-13** — a damaged document in a backup is reported and skipped — since 2026-12-29

## Local Mode honest (FR-19.10–19.12)

Mode: `local` · File: [`global-nav.spec.ts`](../../client/e2e/global-nav.spec.ts)

- **E2E-G2-18** — the full copy from G-2
- **E2E-G2-19** — a second tab waits, then takes over
- **E2E-G2-20** — a refused write shows *not saved* — since 2026-12-03

## Local Mode full copy restore (FR-19.10)

Mode: `local` · File: [`backup-restore.spec.ts`](../../client/e2e/backup-restore.spec.ts)

- **E2E-M17-20** — a full copy replaces another device's contents; a wrong file is refused — since 2026-12-03

## M18 portable import (merge preview)

Mode: `local` · File: [`backup-restore.spec.ts`](../../client/e2e/backup-restore.spec.ts)

- E2E-M18-01
- E2E-M18-02
- E2E-M18-03
- E2E-M18-04

## M14 review

Mode: `local` · File: [`review.spec.ts`](../../client/e2e/review.spec.ts)

- E2E-M14-01
- E2E-M14-02
- E2E-M14-03 — pair scope
- E2E-M14-04 — +04b, and the FR-27.12 peek since 2026-08-30
- E2E-M14-05
- E2E-M14-06 — both the archive that skips and the empty state, since 2026-08-30
- E2E-M14-10 — flags but no group row: the reason and the way to the inventory
- **E2E-FLOW-04** (the loop closing, since 2026-08-31) + a G-9 back case

## M16 series & destination profile

Mode: `local` · File: [`series.spec.ts`](../../client/e2e/series.spec.ts)

- E2E-M16-01
- E2E-M16-02
- E2E-M16-03
- E2E-M16-04
- **E2E-M16-05** (FR-13.4: a series task written through the lazy profile, its lead edited in place; local leg — no
  seat, since 2026-10-23; the seat half is below, under "Two accounts on one instance", `server/multi-user.spec.ts`) + a
  G-9 back case

## M21 template from trip

Mode: `local` · File: [`template-from-trip.spec.ts`](../../client/e2e/template-from-trip.spec.ts)

- E2E-M21-01
- E2E-M21-02 — +02b
- E2E-M21-03 — +03b, +03c
- E2E-M21-04
- E2E-M21-05
- **E2E-M21-06** — one line per thing, *per person* naming them — UX-13, since 2026-10-07
- E2E-M4-43
- **E2E-FLOW-09** — the year-long round trip, since 2026-08-31

## M22 trip properties

Mode: `local` · File: [`trip-properties.spec.ts`](../../client/e2e/trip-properties.spec.ts)

- E2E-M22-01
- E2E-M22-02
- E2E-M22-03
- E2E-M22-04
- E2E-M22-05
- E2E-M22-07
- E2E-M22-08
- E2E-M22-09 — toast geometry, above the safe area on a screen without a tab bar
- E2E-M22-10
- E2E-M22-11
- **E2E-M22-15** — the series set on an archived trip, since 2026-10-21
- **E2E-M22-16** — FR-13.4: a trip joining a series is offered its tasks — one already on it, one unticked, *Not
  now*, none for an archived trip — since 2026-10-23
- E2E-M22-06 — in `global-nav.spec.ts`
- **E2E-M22-17** — NFR-4.2a: a name field left untyped follows a rename from the account's other device and writes
  nothing back; no side-scroll at 360, 390 and 1194 px — mode `server`, in
  [`server/trip-properties-two-devices.spec.ts`](../../client/e2e/server/trip-properties-two-devices.spec.ts), since
  2026-12-26
- **E2E-M22-18** — FR-27.4: a traveller added leaves the group's own change open as a question — since 2026-12-29

## App shell offline (NFR-4.13)

Mode: `local` · File: [`pwa-offline.spec.ts`](../../client/e2e/pwa-offline.spec.ts)

- E2E-PWA-01
- E2E-PWA-02 — rewritten 2026-09-01
- E2E-PWA-03
- **E2E-PWA-04** — the update policy, new 2026-09-01
- **E2E-PWA-05 / E2E-PWA-05b** — FR-19.7 — applying it now, and *Später*, new 2026-09-02
- **E2E-PWA-07** — no module preload under the worker — the start that stayed blank, since 2026-10-02
- **E2E-PWA-09** — on a trip view the banner clears the head, and rises to the bar once that is gone — since 2026-12-25
- **E2E-NFR-01** — the offline *write*, 2026-09-01
- **E2E-PWA-08** — server-mode cold start offline from the row cache, ADR-112, `single` —
  `single/server-sync.spec.ts`, new 2026-12-03

## Storage durability (NFR-4.11)

Mode: `local` · File: [`storage-durability.spec.ts`](../../client/e2e/storage-durability.spec.ts)

- E2E-NFR-03
- E2E-NFR-03b

## Storage durability, server connection (NFR-4.11)

Mode: `server` · File: [`server/storage-durability.spec.ts`](../../client/e2e/server/storage-durability.spec.ts)

- E2E-NFR-08

## Web Push registration (NFR-4.6)

Mode: `server` · File: [`server/push.spec.ts`](../../client/e2e/server/push.spec.ts)

- E2E-NFR-06
- E2E-NFR-09
- E2E-NFR-09b

## Two accounts on one instance

Mode: `server` · File: [`server/multi-user.spec.ts`](../../client/e2e/server/multi-user.spec.ts)

- E2E-FLOW-01 — server half: convergence, membership, attribution
- **E2E-FLOW-01b** — the member's pack on the owner's screen, since 2026-09-01
- **E2E-FLOW-01c** — the member's packing moves the owner's progress figure and ring, since 2026-09-19
- E2E-G3-01 (identity half) + E2E-G3-03 (identity half)
- E2E-G3-02 — takeover half
- E2E-G3-04 — membership lock
- E2E-FLOW-02 — delegation, and with it E2E-M4-30 + E2E-M4-31's header guard
- E2E-M4-10 / E2E-M4-24 — attribution, inside FLOW-01
- E2E-M2-05 — delete is the owner's alone
- E2E-M17-01 — a preference silences one kind
- **E2E-M22-13** — M22 records a traveller as an account, since 2026-09-12
- **E2E-M22-14** — and adds one as an account in a single act, since 2026-09-13
- **E2E-M10-29** — FR-1.9: an item's default assignee reaches the linked traveler in M3, since 2026-09-18
- **E2E-M4-90** — FR-25.25: a row is handed over from its own avatar, and taken back the same way — since 2026-09-14
- **E2E-M25-05** — FR-7.5/FR-7.7: a task is handed over from its seat; the assignee is told and sees it on M25 and M1
  — since 2026-09-19 as ~~E2E-M4-133~~, moved with the screen on 2026-09-21
- **E2E-M3-24** — M3 adds an account as a traveller, and the account is a member of the new trip — since 2026-09-18
- **E2E-M17-18** — FR-2.5a: an account picked as a default traveller starts the wizard linked and a member — since
  2026-09-18
- **E2E-M4-130** — FR-5.1: a late-packer flag set by one account shows on the other's screen live and after a reload,
  and clears the same way — since 2026-09-19
- **E2E-M9-27** — FR-1.9 over FR-24.9: two inventory rows assigned to Bob in one act, read back in M10 — since
  2026-09-20
- **E2E-M9-29** — FR-1.9 over FR-24.4/24.7: the inventory row names the account and the search finds it by that name
  — since 2026-09-20
- **E2E-M6-37** — FR-30.12: a purchase is handed over from its seat at the row's edge; the assignee is told, sees it
  on M6, and *Meine* keeps it — since 2026-09-26
- **E2E-M25-18** — FR-7.14: a task row with its seat and nothing under its words is exactly as tall as a shopping row
  — since 2026-09-26
- **E2E-M16-05** — FR-13.4: the server half — the lazy profile's seat picker offers the instance directory and fills
  the row with the pick, read back after a reload; the lead and its day are the local leg above — since 2026-10-23
- **E2E-M3-26** — FR-13.4: the server half — a series task's default assignee survives into the seat only because he
  was shared onto the wizard's own roster before composition read it; the count and dedup are the local leg above —
  since 2026-10-23

## M3 sharing at creation

Mode: `server` · File: [`server/wizard-share.spec.ts`](../../client/e2e/server/wizard-share.spec.ts)

- **E2E-M3-04** — FR-4.5/4.7: a share made on step 2 grants its role, the picker omits the creator, and Olga as Admin
  may manage members where Bob as Editor reads the roster — since 2026-11-19

## Notifications speak the recipient's language (NFR-4.12)

Mode: `server` · File: [`server/multi-user.spec.ts`](../../client/e2e/server/multi-user.spec.ts)

- E2E-NOTIFY-01

## Trip notes across identities (FR-7.9, since 2026-09-22; threads FR-7.13, since 2026-09-25)

Mode: `server` · File: [`server/trip-notes.spec.ts`](../../client/e2e/server/trip-notes.spec.ts)

- ~~E2E-M25-11~~ — moved to E2E-M26-03
- **E2E-M26-03** — a thread is new for a second member, counted on the notes pill, *Read* in the thread clears both,
  and the first note names who has read it — decision 3/4
- **E2E-M26-04** — a reply re-opens a read thread for the other traveller with only the reply unseen and the divider
  above it; replying is not ticking; *Edit* in the menu for the author only
- **E2E-M1-14** — M1's *Neue Notizen* card, amended: a thread by its newest unseen entry, ticked from the card, back
  with a reply, and its words open the thread's own view — all three revised 2026-09-25 by the UX rework

## M26 trip notes (FR-7.13, since 2026-09-25)

Mode: `local` · File: [`trip-notes.spec.ts`](../../client/e2e/trip-notes.spec.ts)

- **E2E-M26-01** — a view of its own, M25 one list again, a note written from the FAB's sheet, a card named by title
  or first line that shows its words, the code chip and the `tel:` link in the thread, the delete from the menu
- **E2E-M26-02** — a thread read top to bottom with the field at the bottom, a reply lifts its thread and is quoted on
  its card, one level, the author's edit from the menu with *edited*, the delete naming its replies — both revised
  2026-09-25 by the UX rework
- **E2E-M26-05/06** — FR-7.15: a note names its excursion from the sheet's chips, card and thread name it, the thread
  and the excursion's list lead to each other, the author unlinks it without *edited*; a deleted excursion leaves its
  note a trip note — since 2026-09-29
- **E2E-M26-07** — FR-7.13: the thread view heads with its title or *Note*, so an untitled note's words stand once —
  since 2026-10-08

## M27 excursions (FR-31, since 2026-09-26)

Mode: `local` · File: [`excursions.spec.ts`](../../client/e2e/excursions.spec.ts)

- **E2E-M27-01** — M27 by its pill, created from a group with days, a *für alle* cluster and a *vor Ort* line, the
  missing thing on the packing list with M4's borrowed line, the undo toast
- **E2E-M27-02** — the link shares no tick, both ways
- **E2E-M27-03** — a trip under way: nothing written to the packing list, *nicht im Gepäck*, *Vor Ort besorgen* onto
  M6 under the excursion's name, bought there
- **E2E-M27-04** — the composer's *Alle* over the participants
- **E2E-M27-05** — a joiner gets the *für alle* lines, one undo
- **E2E-M27-06** — saved as a group, deleted without touching the packing list
- **E2E-M27-23** — a name typed while the prompt arrives is the name saved — since 2026-12-23
- **E2E-M27-24** — ADR-116: upcoming, undated and past excursions each in a card on the 16 px gutter — since 2026-12-24
- **E2E-M27-07** — bought on the spot, taken onto the packing list and into the inventory
- **E2E-M27-08** — a line opens M5's sheet, packs there, changes for whom
- **E2E-M27-09** — a line for the excursion alone: off M4 and M9 until *Ins Inventar*, left out of a saved group
- **E2E-M27-10** — M4's row menu and snackbar undo, the amount popover
- **E2E-M27-11** — search, the person filter by several people, fold-all, M4's empty states
- **E2E-M27-12** — `?line=`, back closes it, the side panel on a desktop
- **E2E-M27-13** — the inventory sheet's *packen* and its undo
- **E2E-M27-14** — the days as one range inside the trip's
- **E2E-M27-25** — NFR-4.2a: a day moved on one device leaves the other day another device moved — mode `server`, in
  [`server/excursion-days-two-devices.spec.ts`](../../client/e2e/server/excursion-days-two-devices.spec.ts), since
  2026-12-28
- **E2E-M27-21** — a free thing added *gepackt* or *nicht einpacken* from the inventory sheet, not open — since
  2026-10-10
- **E2E-M27-22** — a leaver's packed line on its child row: *nicht mehr dabei*, *Herausnehmen* takes it off — since
  2026-10-26

## M27 excursion tracks (FR-31.15, since 2026-10-01)

Mode: `local` · File: [`excursionTracks.spec.ts`](../../client/e2e/excursionTracks.spec.ts)

- **E2E-M27-15** — two tracks on the route card above the list, the map from a line with pauses, rename, download,
  reload, the fifth's limit, removal, the list's summary
- **E2E-M27-16** — a route drawn from the ⋮, edited from the map's *Bearbeiten*, saved as a variant

## M27 an excursion's way there and back (FR-29.18, since 2026-10-03)

Mode: `local` · File: [`excursionJourney.spec.ts`](../../client/e2e/excursionJourney.spec.ts)

- **E2E-M27-17** — no slot without a day, *Hin* and *Zurück* by hand, a reload, the time on the spot with and without
  a track, M27's line, the day plan's labels with the excursion between its ways

## M27 the timetable search in the slots (FR-29.18, since 2026-10-03)

Mode: `local` · File: [`excursionJourney.spec.ts`](../../client/e2e/excursionJourney.spec.ts)

- **E2E-M27-18** — *Nach* seeded from the track's start, stops, results, the way back reversed with its slack, an
  unknown stop leaves the hand fields
- **E2E-M27-19** — the slot opens at the step, saved *as way there*, the way drawn beside the route
- **E2E-M27-20** — *Ändern* searches from the way's own stops and departure, the hand fields hold them — since
  2026-10-05

## M28 ideas (§3.29, since 2026-09-27)

Mode: `local` · File: [`planner/ideas.spec.ts`](../../client/e2e/planner/ideas.spec.ts)

- **E2E-M28-01** — the empty board, a link refused, an idea with its link read as a site, tag and rain mark, counted
  on the pill, the link opening outside
- **E2E-M28-02** — moved by the first block's buttons and the ⋮ on `?idea=` — no state segment since UX-12 — the
  snackbar's undo, a closed idea's way back, back closes the detail
- **E2E-M28-03** — a word counted on the card, edited in place and taken back, an edit of the idea
- **E2E-M28-04** — the chips: only the segment's tags, a tag, ☂, *All*
- **E2E-M28-05** — deleted only when confirmed; alone on the device no votes and no author
- **E2E-M28-30** — at 1280 px the frame's side panel beside the board, swapped by a second card, back to the first,
  ✕ — since 2026-10-26
- **E2E-M28-31** — from 1200 px the head creates in place of the FAB
- **E2E-M28-32** — G-1/ADR-116: the bar's figure, the same on every segment — since 2026-12-25

## M28 votes across identities (FR-29.3, since 2026-09-27)

Mode: `server` · File: [`planner/server/votes.spec.ts`](../../client/e2e/planner/server/votes.spec.ts)

- **E2E-M28-06** — the author named for the other member, a vote with its voter's name on card and detail, the second
  tap withdrawing it

## M28 pictures (FR-29.5, since 2026-09-28)

Mode: `local` · File: [`planner/ideas.spec.ts`](../../client/e2e/planner/ideas.spec.ts)

- **E2E-M28-07** — the banner and the mosaic, *2 pictures*, the viewer paging and making the cover, a removal asked
  first, a reload

## M28 a link alone is an idea (FR-29.16, since 2026-09-28)

Mode: `local` · File: [`planner/ideas.spec.ts`](../../client/e2e/planner/ideas.spec.ts)

- **E2E-M28-10** — the site suggested grey in the title field, nothing filled before *Use it*, Local Mode shows no
  read, saved under the site

## M28 a link fills the idea (FR-29.16, ADR-082, since 2026-09-28)

Mode: `server` · File: [`planner/server/link-preview.spec.ts`](../../client/e2e/planner/server/link-preview.spec.ts)

- **E2E-M28-09** — the page's words suggested at each field — grey in a blank one, a line under a typed one — and
  taken field by field with *Use it*; the picture shown coming in the sheet and on the card, reaching the card after the
  save; the routes' answers planted — the fetch is Go's

## M28 pictures across identities (FR-29.5, ADR-081, since 2026-09-28)

Mode: `server` · File: [`planner/server/pictures.spec.ts`](../../client/e2e/planner/server/pictures.spec.ts)

- **E2E-M28-08** — a picture one member adds is on the other's card and in their mosaic, fetched with their own
  session

## M28 notifications (FR-29.8, since 2026-09-30)

Mode: `server` · File: [`planner/server/notifications.spec.ts`](../../client/e2e/planner/server/notifications.spec.ts)

- **E2E-M28-11** — a new idea, a comment and the Shortlist each told to the other account in its whole sentence, the
  notice opening the idea, the author not told of her own idea

## M28 GPX tracks (FR-29.17, ADR-085, since 2026-10-01)

Mode: `local` · File: [`planner/tracks.spec.ts`](../../client/e2e/planner/tracks.spec.ts)

- **E2E-M28-12** — figures and the time — hiked, with a child, with breaks, by bike — the board's line and chip,
  all kept over a reload
- **E2E-M28-14** — two tracks on one map, the new one chosen, Landeskarte in Switzerland and OSM with one outside, the
  full-screen switch, offline lines
- **E2E-M28-15** — a file with no track refused; rename, download byte for byte, replace keeping the settings, a
  removal asked first

## M28 editing a route (FR-29.20, ADR-088, since 2026-10-01)

Mode: `local` · File: [`planner/routeEdit.spec.ts`](../../client/e2e/planner/routeEdit.spec.ts)

- **E2E-M28-18** — a dragged point re-routed along stubbed paths, the change coloured over the dotted original, saved
  as a variant with the original's child and breaks; arrows on both maps
- **E2E-M28-19** — a doubled path asks which pass, *End here*, a replacement undone from the toast
- **E2E-M28-20** — drawn from nothing as a bike tour, a straight leg with heights, undo and redo, leaving asked, saved
- **E2E-M28-21** — offline locks *Draw route*, ⋮ and the full-screen *Edit*; discarding keeps the track

## M28 GPX tracks across identities (FR-29.17, ADR-085, since 2026-10-01)

Mode: `server` · File: [`planner/server/tracks.spec.ts`](../../client/e2e/planner/server/tracks.spec.ts)

- **E2E-M28-13** — a track one member adds is on the other's card and detail and downloads with their own session; an
  instance with tiles off draws the lines alone

## M28 where I am on the map (FR-29.19, ADR-087, since 2026-10-01)

Mode: `local` · File: [`planner/location.spec.ts`](../../client/e2e/planner/location.spec.ts)

- **E2E-M28-16** — the 📍 refused, then allowed after a reload; no sharing alone

## M28 where the others are (FR-29.19, ADR-087, since 2026-10-01)

Mode: `server` · File: [`planner/server/location.spec.ts`](../../client/e2e/planner/server/location.spec.ts)

- **E2E-M28-17** — nothing before sharing is switched on; then the sharer's mark, named, hidden and shown by the
  other's switch, gone with the stop

## M28 the bridge to the packing side (FR-29.13, since 2026-10-02)

Mode: `local` · File: [`planner/bridge.spec.ts`](../../client/e2e/planner/bridge.spec.ts)

- **E2E-M28-22** — an excursion, a task and a shopping entry made from a shortlisted idea, each creator pre-filled,
  each result naming it, `‹` back to the idea, the excursion offered once
- **E2E-M28-23** — the idea deleted, its task kept without the 💡 line
- **E2E-M28-24** — at 412 px: the sheet left for M25 does not lead back to the board
- **E2E-M28-25** — UX-12, since 2026-10-07: *Einplanen…* on the idea opens M29's sheet with it chosen, lands on its
  day and line, `‹` back to the idea naming the day, *Kein Tag*

## M28 an idea's preparation (FR-29.21, ADR-104, since 2026-10-22)

Mode: `local` · File: [`planner/preparation.spec.ts`](../../client/e2e/planner/preparation.spec.ts)

- **E2E-M28-26** — a step on an undecided idea waits with its lead, counted on the card; the plan sheet names its due
  day; planned, it carries its pill and is on M25 with the 💡 line
- **E2E-M28-27** — a deleted idea takes its due step off M25

## M28 an idea's links (FR-29.22, ADR-107, since 2026-10-24)

Mode: `local` · File: [`planner/ideas.spec.ts`](../../client/e2e/planner/ideas.spec.ts)

- **E2E-M28-28** — three links, one named, the third dragged to the top by its grip and badged *Titel & Bild*; the
  card's *tirano.it +2*; the detail's cards in order; the sheet reopened on that order, a link removed

## M28 a further link named from its page (FR-29.22, FR-29.16, since 2026-10-24)

Mode: `server` · File: [`planner/server/link-preview.spec.ts`](../../client/e2e/planner/server/link-preview.spec.ts)

- **E2E-M28-29** — a second link's page title grey in its name until *Use it*; only the first link's picture fetched;
  the detail names the unnamed first by its site; the routes' answers planted

## M29 day plan (FR-29.14/29.15, since 2026-10-01)

Mode: `local` · File: [`planner/dayplan.spec.ts`](../../client/e2e/planner/dayplan.spec.ts)

- **E2E-M29-01** — the pill only with both dates, the strip, arrival and departure
- **E2E-M29-02** — an entry of its own by its time, edited, deleted when confirmed
- **E2E-M29-03** — an idea planned from M28 and from the pool, the card's day, *Done* set where it opens striking its
  line through
- **E2E-M29-04** — an excursion on its days, *Start*/*Return*, opening M27
- **E2E-M29-19** — an entry for Sia alone, *for Sia* on its line and none on an entry for everybody, *Everybody*
  again, an excursion narrowed on M27 saying its people — since 2026-10-05
- **E2E-M29-20** — the plan narrowed to Sia, then Sia and Leonardo, what it leaves out said, a new entry starting on
  them, remembered over a reload, *Show all* — since 2026-10-05
- **E2E-M29-21** — FR-21.24: the ＋ named with the title of the day's sheet it opens — since 2026-10-07
- **E2E-M29-22** — UX-09: each kind's trailing shape — named rings, the task's checkbox, nothing on idea, entry and
  eaten-out meal — and the time column's time, slot, *ganztags* or nothing — since 2026-10-07
- **E2E-M29-24** — FR-7.18: a task's reminder time in the time column, ahead of an untimed task — since 2026-10-29

## M29 an entry's preparation (FR-29.21, since 2026-10-29)

Mode: `local` · File: [`planner/entryPreparation.spec.ts`](../../client/e2e/planner/entryPreparation.spec.ts)

- **E2E-M29-25** — a step written in the entry's sheet with its lead and due pill, the entry's ⏰ line, the step on
  its day's plan naming the entry, ticked off
- **E2E-M29-26** — M25 naming the entry, the entry deleted taking its steps along
- **E2E-M29-27** — a step on a day of its own, listed on that day
- **E2E-M29-28** — from 1200 px the head creates in place of the FAB, named by the day in view

## M29 connections (FR-29.18, since 2026-10-01)

Mode: `local`, `server` · File: [`planner/connections.spec.ts`](../../client/e2e/planner/connections.spec.ts),
[`planner/server/connections.spec.ts`](../../client/e2e/planner/server/connections.spec.ts)

- **E2E-M29-05** — a pasted SBB link read at once, written on its own day, its legs opened in place
- **E2E-M29-06** — a connection outside the trip, edited, deleted
- **E2E-M29-07** — an unknown link, the hand fields, a night arrival, the kept link, an edit
- **E2E-M29-08** — the clipboard button, Chromium only
- **E2E-M29-09** — a short link followed through the server's page read
- **E2E-M29-14** — an entry gains a connection later and loses it, tapped
- **E2E-M29-15** — what a connection fills, swap, *Later*, back
- **E2E-M29-16** — from *My location* with the walk; a refusal, Chromium only
- **E2E-M29-17** — the small and the full map, *Map ›*, none by hand
- **E2E-M29-18** — offline: link and hand as the step

## M29 idea and excursion as one line, a connection on an excursion (FR-29.13/29.18, since 2026-10-03)

Mode: `local` · File: [`planner/bridge.spec.ts`](../../client/e2e/planner/bridge.spec.ts)

- **E2E-M29-13** — one *Excursion* line naming its idea, a connection added in the excursion's *Hin* slot, then
  labelled *Way there* with the excursion on the plan
- **E2E-M29-23** — the excursion deleted, the plan holds neither it nor the idea, the idea kept without its day —
  since 2026-10-12

## M29 opening and M1's *Heute* (FR-29.7, since 2026-10-02)

Mode: `local` · File: [`planner/opening.spec.ts`](../../client/e2e/planner/opening.spec.ts)

- **E2E-M29-10** — a trip ahead on its last view and on *Ideen* on a first visit, one under way on the day plan from
  M2 and M1, one past on the packing list
- **E2E-M29-12** — an empty day under way on *Einkauf*, on *Aufgaben* while nothing is to buy, back on the day plan
  once today has an entry
- **E2E-M29-11** — the *Heute* card's three lines and its remainder, none on a trip ahead, the idea's line without a
  tick, the way onto M29 on today

## M30 activity (§3.32, since 2026-09-30)

Mode: `server` · File: [`server/activity.spec.ts`](../../client/e2e/server/activity.spec.ts)

- **E2E-M30-01** — a member's two packs one line on the owner's screen, named, opened to its parts
- **E2E-M30-02** — another account's new inventory item in the inventory's activity, from M9's ⋮
- **E2E-M30-03** — a member's vote a *voted* line under *Ideas* — the planner's reader bound; Local Mode's M4 ⋮
  without it inside E2E-G12-07

## M31 meal plan (§3.33, since 2026-10-04)

Mode: `local`, `server` · File: [`meals/mealplan.spec.ts`](../../client/e2e/meals/mealplan.spec.ts),
[`meals/ingredients.spec.ts`](../../client/e2e/meals/ingredients.spec.ts),
[`meals/server/cook.spec.ts`](../../client/e2e/meals/server/cook.spec.ts)

- **E2E-M31-16** — G-13: every chip in the sheet whole at 360/412 px in German, the chosen day centred under the fades
- **E2E-M31-17** — G-13: *Morgen* and *Znüni/Zvieri* whole on the rows, the drag chip and M1
- **E2E-M31-19** — from 1200 px the head creates in place of the FAB
- **E2E-M31-18** — §3.33/UX-10: one short word per slot on M29's time column and M1, *Mahlzeit* as M29's label, the
  long word only as the sheet's title, no *zw.* — since 2026-10-07
- **E2E-M31-01** — the pill only with both dates, the empty plan's start, only planned days standing, free days one
  line that opens
- **E2E-M31-02** — planned with ingredients, changed, deleted when confirmed, eaten out
- **E2E-M31-03** — the ingredients as M6's lines, bought both ways, *Due* on the day, a past meal folded and off the
  list
- **E2E-M31-04** — an earlier trip's dish offered on the empty plan and by what is typed
- **E2E-M31-05** — a meal on M29 at its slot's place, opened there
- **E2E-M31-06** — a picnic on the excursion's list, packed and counted, named on M29, left again
- **E2E-M31-07** — M1's *Eating today*
- **E2E-M31-08** — who cooks, the buyer named
- **E2E-M31-09** — ingredients remembered across trips, fresh or durable
- **E2E-M31-10** — one name summed on M6, fresh food across a day only, its parts opened and bought together
- **E2E-M31-11** — FR-33.15/ADR-094: a meal dragged by its grip onto a free day — the free days opened on the lift,
  the chip above the finger naming the day, the toast's undo putting it back, a picnic leaving its excursion's rucksack,
  and the sheet's day chips moving it too — since 2026-10-05
- **E2E-M31-12** — G-21: a meal held at the bottom edge scrolls the plan to the trip's last day, past the toast over
  the edge, and lands there — since 2026-10-05
- **E2E-M31-13** — FR-33.15/G-21: a dinner made a lunch from the chip's fields above the finger, its time dropped and
  brought back by the undo, a picnic made a dinner leaving the rucksack — since 2026-10-05
- **E2E-M31-14** — FR-33.15: a meal with bought fresh ingredients moved more than a day later — by drag or the sheet
  — asks whether they last, naming only the fresh bought ones; a one-day move asks nothing — since 2026-10-05
- **E2E-M31-15** — FR-21.24: the ＋ named *New meal*, opening the meal sheet — since 2026-10-07
- **E2E-M31-20** — FR-33.1: a meal the moved dates left behind listed *Outside the trip* and brought back by its sheet

## M17 API tokens (FR-23.7)

Mode: `server` · File: [`server/api-token.spec.ts`](../../client/e2e/server/api-token.spec.ts)

- E2E-M17-13
- E2E-M17-13b

## M20 instance administration

Mode: `server` · File: [`server/admin.spec.ts`](../../client/e2e/server/admin.spec.ts)

- E2E-M17-09
- E2E-M20-01
- E2E-M20-02
- E2E-M20-03 — name half
- E2E-M20-03b — avatar half
- E2E-M20-04
- E2E-M20-05 — the OIDC non-admin half; the `single`/`local` half is hidden by construction and unassertable
- E2E-M20-06
- **E2E-M20-07** — a deactivation reaches the sharing picker, since 2026-09-05

## G-10 trip presence

Mode: `server` · File: [`server/presence.spec.ts`](../../client/e2e/server/presence.spec.ts)

- E2E-G10-01 — facepile, the in-sync badge, the tap
- E2E-G10-02 — the lagging half over the wire
- **E2E-G10-03** — the cloud sheet names who has a shared trip open and stops when they leave, FR-4.9, since
  2026-09-19
- **E2E-G10-04** — tapping a roster row opens that trip

## Instance currency

Mode: `single` · File: [`single/instance-currency.spec.ts`](../../client/e2e/single/instance-currency.spec.ts)

- E2E-M9-09

## M3 series list during a pull (FR-13.1)

Mode: `single` · File: [`single/series-picker.spec.ts`](../../client/e2e/single/series-picker.spec.ts)

- **E2E-M3-28** — a series arriving under M3's open series list moves no option, since 2026-12-24
- **E2E-M3-29** — a series the server refused under the open list cannot be picked, its namesake can, since 2026-12-24

## M3 trip with a refused series (FR-13.1)

Mode: `single` · File: [`single/refused-series.spec.ts`](../../client/e2e/single/refused-series.spec.ts)

- **E2E-M3-30** — a trip made offline keeps its list and travellers when its new series is refused, since 2026-12-24

## Single-User backend sync

Mode: `single` · File: [`single/server-sync.spec.ts`](../../client/e2e/single/server-sync.spec.ts)

- E2E-FLOW-01 — partial
- E2E-FLOW-06
- E2E-G2-01
- E2E-FLOW-08 / E2E-NFR-04 — partial
- E2E-G2-04
- E2E-G2-05
- E2E-G2-21 / E2E-G2-22 / E2E-G2-23 / E2E-G2-24 / E2E-G2-25 / E2E-G2-26 / E2E-G2-27 / E2E-G2-28 / E2E-G2-29 / E2E-G2-30
  — [`single/unsent-changes.spec.ts`](../../client/e2e/single/unsent-changes.spec.ts), since 2026-12-23
- E2E-G2-06
- E2E-G2-07
- E2E-G2-10
- E2E-G2-11
- E2E-G2-12
- E2E-FLOW-10
- E2E-G3-01 (partial) + E2E-G3-03
- E2E-G3-02 — mode gate only
- E2E-M15-05
- E2E-M15-09
- **E2E-FLOW-05** — the migrated history on a second device, since 2026-08-31
- **E2E-FLOW-07** — the move off Local Mode, since 2026-08-31
- **E2E-G2-13** / **E2E-G2-14** — a dead socket is dialled again, and coming back pulls at once — since 2026-09-01
- **E2E-G2-17** — the queue count takes no room in the bar, since 2026-09-29
- **E2E-G9-18** — a trip sub-screen opened cold, since 2026-09-05

## Language choice (NFR-4.12)

Mode: `local` · File: [`i18n.spec.ts`](../../client/e2e/i18n.spec.ts)

- E2E-M17-10
- E2E-M17-11

## M17 device settings (theme, backup reminder, G-8)

Mode: `local` · File: [`settings.spec.ts`](../../client/e2e/settings.spec.ts)

- E2E-M17-06
- E2E-M17-07
- E2E-M17-07b
- E2E-M17-08
- **E2E-M17-14b** — FR-19.8's guard, both directions, since 2026-09-02
- **E2E-M17-21** — the move card names what stays behind, since 2026-12-24
- **E2E-M17-22** — FR-2.5c: a traveller's document expiry date survives a reload and can be removed — since
  2026-12-24

## M17 leaving Local Mode (FR-19.8, ADR-045)

Mode: `single` · File: [`single/leave-local-mode.spec.ts`](../../client/e2e/single/leave-local-mode.spec.ts)

- **E2E-M17-14** — the whole move on one device, read back from the server
- **E2E-M17-14c** — skip is not restore — both since 2026-09-02

## Connection repair (FR-19.6 / FR-19.9)

Mode: `single` · File: [`single/connection-repair.spec.ts`](../../client/e2e/single/connection-repair.spec.ts)

- **E2E-G2-15** — the sheet names the request that failed
- **E2E-G2-16** — and says when the last sync completed, since 2026-09-19
- **E2E-G2-31** — *syncing*, not *synced*, while the first pull is held, since 2026-12-25
- **E2E-M17-15** — the connection is forgotten and M19 asks again — the others since 2026-09-13

## The release check (FR-23.8, ADR-062)

Mode: `single` · File: [`single/instance-update.spec.ts`](../../client/e2e/single/instance-update.spec.ts)

- **E2E-M17-17** — a default instance says nothing about releases — since 2026-09-15

## Logging out (FR-19.9)

Mode: `server` · File: [`server/logout.spec.ts`](../../client/e2e/server/logout.spec.ts)

- **E2E-M17-16** — the session ends and stays ended across a reload — since 2026-09-13

## The outbox's owner (FR-19.9, Sync-API §5.1)

Mode: `server` · File: [`server/account-switch.spec.ts`](../../client/e2e/server/account-switch.spec.ts)

- **E2E-M17-19** — one account's waiting change is set aside, not sent, when another logs in — since 2026-12-03

## A page left open across a login change (Sync-API §5.1, C2)

Mode: `server` · File: [`server/account-change-open-page.spec.ts`](../../client/e2e/server/account-change-open-page.spec.ts)

- **E2E-M17-23** — a page open while another tab signs in as another account restarts as it — since 2026-12-25

## M17 data export under a session (NFR-4.5)

Mode: `server` · File: [`server/data-export.spec.ts`](../../client/e2e/server/data-export.spec.ts)

- E2E-M17-03 **/ E2E-NFR-05**


**What this ledger does and does not say.** Every unit names the cases that exist; it
does not claim the screen behind it is finished. Since the 2026-08-30/09-02 audits
every screen has been read promise by promise against the build, and spec §3's global
patterns, §5's ten flows and §6's non-functional journeys all have cases — but a
promise that turned out not to be assertable through the UI was **retired in the
spec** rather than covered here, and each retirement is recorded in the sections
below. Read those before concluding that a missing case is owed.

**A green `e2e` job is not a verified UI.** It says the implemented cases passed.
