# M31 — Essen (A Trip's Meal Plan, §3.33) — *built*

* **What it is:** what the family eats on each day of the trip — the meals, who cooks them and what is still to buy
  for them (Addendum §3.33, ADR-092). The rendered concept is `mockup-meal-plan.html`, the screen's layout
  `mockup-meal-plan-agenda.html` (2026-10-04). The screen is the meals module's (`client/src/meals/MealPlanPage.vue`).
* **Where it lives:** the last tile of the G-9 switcher, after *Tagesplan*, glyph `restaurantOutline`
  (`/trips/:id/meals`, `meta.tripView: 'meals'`, `trip-view-meals`), **drawn only while the trip has both dates**, as
  the day plan's (`absentViews`). The page's name is *Essen*, its meta line the trip's name. Back is M4. A trip without
  both dates opened on the route says *„Der Essensplan braucht Start- und Enddatum der Reise."* (`m31-no-dates`).
  Scrolled below 1200 px, the app bar says *Essen* alone (G-1).
* **The shopping bar** (`m31-shop`), at the top while any ingredient is open: *„🛒 7 Zutaten noch zu kaufen"* over
  *„3 davon für heute"* (*„nichts davon für heute"*), and *Einkaufen ›* at its end; a tap opens M6.
* **Only what is planned.** Meals are planned now and then, not for every day, so the plan shows the planned days and
  nothing else (the owner's choice of the agenda in `mockup-meal-plan-agenda.html`, over a strip of days and a flat
  list). From today on during the trip, the whole trip before and after it:
  * **The meals already eaten** — on a day before today — fold into one line above (`m31-past`), *„› 2 Mahlzeiten
    schon gegessen"*, which opens their days in place, dimmed, and closes again (*„⌃ Vergangene Tage einklappen"*).
  * **A day with a meal** (`m31-day-<YYYY-MM-DD>`): a head with the day (*„Mo., 12.10."*), *heute* as a pill on today,
    *🚗 Anreise* / *🚗 Abreise* on the first and last day, else the first excursion of the day (*„🪧 Gletscher"*), and
    a ＋ at its end (`m31-add-<YYYY-MM-DD>`) for another meal that day — on its dinner while that is free, then lunch,
    then breakfast; then one card holding **its meals only**, in the order they are eaten.
  * **A meal** (`m31-meal-<id>`, `data-slot`): the slot's short name in the label role (*Morgen*, *Mittag*,
    *Znüni/Zvieri*, *Abend*) in a column as wide as *Morgen*, *Znüni/Zvieri* breaking at its slash (G-13), the dish in
    the heading weight with *„· 12:30"* where it has a time, and under it who cooks (avatar and *„Lena kocht"*, FR-33.8)
    and *„3 von 4 Zutaten eingekauft"* (*alles eingekauft*, *keine Zutaten*), *„· 🎒 mit auf Gletscher"* where it goes on
    an excursion; eaten out *„🍴 auswärts · Pizzeria Mulin"*, the dish led by 🍴. At its end the ring of its bought share
    (`m31-ring-<id>`), in the done tone when full, absent without ingredients. A tap opens its sheet.
  * A meal is moved to another day by its grip (FR-33.15, G-21)** — `DragGrip` at the row's leading edge
    (`m31-grip-<id>`, *„Raclette verschieben"*) on every meal from today on; one already eaten holds the grip's place
    with the dashed ring. Lifted, **every run of free days opens into its rows** (`m31-plan-<day>`), each a place to
    drop with its event (*🪧 Gletscher*), and the days behind fold away, so every day ahead is a target; the list glides
    open around the meal, shifted so its row stays under the finger, and glides shut on the drop; held at the top or
    bottom edge, it scrolls to the days beyond (G-21). The chip above the finger says *„Raclette ABEND"* over *„→ Do.,
    15.10."*, or *„bleibt am Mo., 12.10."* over its own day and over nothing; the round ＋ steps aside meanwhile. **The
    slot is chosen in the chip** (G-21): it spans the row, and under its head *„bleibt Abend · Morgen · Mittag ·
    Znüni/Zvieri · Abend"* stand over the list's columns (a field narrower than its name breaks it at its slash) —
    sliding right lights the slot over the finger, *„→ Do., 15.10. · Mittag"*; on its own day too, so a dinner becomes a
    lunch in place. The day under the finger takes M6's frame and tint and says *hier ablegen* in place of its ＋; its
    own day takes nothing and frames nothing. Letting go moves its day, and its slot where another was chosen — cook,
    note and ingredients stay, a time goes with a changed slot, and two meals of one slot on a day are fine, so there is
    never a question — and the meal slides from the chip into its new place. The toast *„„Raclette" ist jetzt am Do.,
    15.10."* carries **Rückgängig**, *„„Raclette" ist jetzt am Do., 15.10. · Mittag"* with a new slot, *„· ohne Uhrzeit,
    sie war 19:00"* where a time went, and *„· 🎒 nicht mehr im Rucksack für Bernina Express"* (*„· 🎒 jetzt im Rucksack
    für …"*) where its excursion changed with it. The mockup is the "Mahlzeit verschieben" artifact (2026-10-05).
    (E2E-M31-11, E2E-M31-13) Moved more than a day later with fresh ingredients already bought (FR-33.13), it ends *„· 🌿
    Brot ist schon gekauft – reicht es bis Sa.?"*, *„· 🌿 Brot, Rucola sind schon gekauft …"* for two, *„· 🌿 Brot, Rucola
    + 2 weitere sind schon gekauft …"* for more — the new day as its weekday, last of the notes, and the sheet's
    **Speichern** toast carries it too; a toast carrying it stays 8 s, never a dialog to acknowledge; durable or
    unbought ones are never named. The mockup is the "Frische Zutaten verschoben" artifact (2026-10-05). (E2E-M31-14)
  * **A run of free days** between, before or after the planned ones is **one dashed line** (`m31-gap-<first day>`,
    `data-days`): *„Di., 13.10. · nichts geplant · ＋"*, *„Di. – Do., 15.10. · nichts geplant · ＋"* for several. A tap
    opens it in place into a slim dashed row per day (`m31-plan-<YYYY-MM-DD>`, *„Mi., 14.10. · ＋ planen"*), which
    opens a new meal on that day, on its dinner.
* **Outside the trip** — a meal on a day the trip does not have, because its dates moved — is listed under
  *Außerhalb der Reise* (`m31-outside`) below the days with its count, looking as M29's: each with its day and dish
  (`m31-outside-<id>`), by day. It has no grip and is not in the line of eaten meals; a tap opens its sheet, whose line
  reads *„Mo., 12.10. · Außerhalb der Reise"* and whose day chips bring it back. (E2E-M31-20)
* **An empty plan** (`m31-empty`) is a start, not a wall of slots: the knife and fork, *„Noch nichts geplant"*, *„Plant
  hier, was ihr kocht oder wo ihr esst. Die Zutaten landen von selbst auf der Einkaufsliste."*, *＋ Mahlzeit planen*
  (`m31-empty-plan`, tonight's dinner during the trip, the first day's before it) and, where there are earlier dishes
  (FR-33.4), *„Früher gekocht – ein Tipp plant es zum Abendessen"* over up to four chips (`m31-empty-dish-<n>`), each
  opening that dinner with the dish and its ingredients taken.
* **„+" (the FAB, `m31-fab`, `FAB_ANCHOR.m31`, *„Neue Mahlzeit"*)** opens a new meal on the first empty one of
  breakfast, lunch and dinner from today on — **the meal sheet, not M6's composer** (FR-21.24): a meal carries a slot,
  a day and its ingredients. The „+" on a day head stays: it carries the day.
* **The meal sheet** (`meal-sheet`), *„Neu: Abendessen"* or *„Abendessen"* (`meal-sheet-title`, the slot's
  long word, §3.33) over *„Mo., 12.10. ·
  Tag 3 von 8"*, ✕ (`meal-sheet-close`):
  * **Gericht** (`meal-title`, *„z. B. Älplermagronen, Grillieren"*), focused on a new meal. Under it, on a new cooked
    meal, **Früher gekocht** (`meal-earlier`): up to four chips (`meal-earlier-<n>`) of FR-33.4's dishes in a row that
    scrolls (G-13's sideways row), each the dish over *„4 Zutaten · Tessin, Mai 2026"*, filtered by what is typed (*Von
    früheren Reisen*). A chip fills the dish and the ingredients, marked *aus „Tessin, Mai 2026"* in the done tone
    beside *Zutaten* (`meal-earlier-from`), and the row goes.
  * ***🍳 Selbst kochen | 🍴 Auswärts*** (`meal-kind`), a segmented control.
  * **Mahlzeit** (`meal-slot-<slot>`) as chips in the slots' short names (*Morgen*, *Mittag*, *Znüni/Zvieri*, *Abend*),
    one row that wraps rather than cuts a word; **Tag** (`meal-day-<YYYY-MM-DD>`) as chips in one row that scrolls by
    G-13's sideways-row rule — faded on the side that has more, **the chosen day centred** when the sheet opens and
    whenever another is chosen (E2E-M31-16). A day that already has another meal wears a dot (`data-planned`), *„· ●
    schon etwas geplant"* beside the label, so a free day is found from the sheet too. Another day chosen for a saved
    meal moves it without the drag (FR-33.15): the head's line reads *„Mo., 12.10. → Do., 15.10. · Tag 6 von 8"* and the
    day it leaves keeps a dashed chip (`data-moved-from`).
  * **Uhrzeit** (`meal-time`, 24 h, the slot's time as its placeholder) beside **Notiz** (`meal-note`, *optional*).
  * **Wer kocht** (`meal-cook-<userId>`, *niemand* last, `meal-cook-none`), cooked meals in Server Mode with more
    than one member; the chips wrap.
  * **🎒 Mit auf den Ausflug „…"** (`meal-excursion`, `role="switch"`), a cooked meal not at dinner on a day an
    excursion covers (the first one, by its first day): *„Steht als eine Zeile im Rucksack. Die Zutaten bleiben auf der
    Einkaufsliste."* under it.
  * **Zutaten** (`meal-ingredients`), cooked meals: *„2 von 4 eingekauft"* at the label's end; a row per ingredient
    (`meal-ingredient-<name>`) — a round tick (`meal-ingredient-tick-<name>`, `aria-pressed`), the name (struck
    through once bought, *„gekauft von Lena"* under it in Server Mode), the amount at the row's end, and under the
    name two small chips, so the name and its amount keep the row's width: its freshness (FR-33.13,
    `meal-ingredient-fresh-<name>`, `aria-pressed`) — *🌿 frisch* in the done tone or *haltbar* quiet, a tap toggling
    it, written by the button — and its list (*Vor Ort* / *Vor der Reise*, `meal-ingredient-list-<name>`, a toggle
    only before the trip's first day and on an open ingredient); ✕
    (`meal-ingredient-remove-<name>`). Last, the field *„Zutat, z. B. 500 g Hörnli"* (`meal-ingredient-add`) with its
    ＋, Enter adding too and keeping the focus. Between the field and ＋, while a leading amount is typed, the amount
    the field reads stands as a chip in the action tone (`meal-ingredient-preview`, *„2 Zehen"*; only *„2"* where the
    unit is not in `units.ts`). From the first letter a card of **remembered ingredients** stands under
    the field (FR-33.12, `meal-ingredient-suggestions`), at most five rows (`meal-ingredient-suggestion-<name>`): the
    name in bold with *🌿* where fresh, under it *„7× · zuletzt Engadin"*, and on the right the amount it would bring —
    one typed in front of the name, else the one used last. A tap adds it and empties the field. Under the list:
    *„Steht in Einkaufen unter Essensplan, fällig am Mo., 12.10."*.
  * **Wo** (`meal-place`, *„Restaurant, Hütte …"*), a meal eaten out, and under it **Von der Ideen-Shortlist**: a 💡
    chip per shortlisted idea (`meal-place-idea-<id>`) that fills *Wo* and an empty dish. The chips wrap, so a long
    idea name stands whole; one wider than the sheet breaks onto a second line inside its chip.
  * **Hinzufügen** / **Speichern** (`meal-save`), full width, on once the meal has a dish or a place; it toasts
    *„„Raclette" steht am Mo., 12.10. · 3 Zutaten auf der Einkaufsliste"*. Ticking an ingredient writes at once, as on
    M6; everything else is written by the button.
  * **Mahlzeit löschen** (`meal-remove`) on an existing meal — a destructive confirmation (`meal-remove-confirm`)
    *„„Raclette" löschen?"* / *„2 offene Zutaten verschwinden von der Einkaufsliste. Die Mahlzeit verschwindet für alle,
    die an der Reise teilnehmen."* (the first sentence only where some are open).
  The same sheet opens from M29's meal line and from M1's block.
* **Elsewhere:** M29 draws the meals as lines (FR-33.5, `data-kind="meal"`), M6 the ingredients under *Essensplan*
  (FR-33.3, `m6-group-source-Essensplan`), M27 a picnic as a line of the excursion's list (FR-33.6,
  `m27-extra-meal:<id>`), M1 *Heute essen* (FR-33.7, `dashboard-meals-<trip>`).
* **Modes:** all three; Single-User and Local Mode name nobody.
* (E2E-M31-01…20)
