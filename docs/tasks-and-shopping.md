# Tasks and the Shopping List

A trip's tasks (**Aufgaben**) and its shopping list (**Einkaufen**) work the same way: each is grouped under tags,
and the same gestures file, move and tick off what is on it.

## The task list

**Aufgaben** reads top to bottom in the order you need it:

- **The orange ＋** at the bottom right opens the field on top, wherever you are on the list, with the cursor in it;
  **✕** or Escape closes it again. On a trip with no tasks yet the field is already open. The field writes a new task
  and stays open for the next one. Under it, chips file the task as you type: **Vor der Reise** or
  **Unterwegs**, one of your task tags, and — once you have typed something — a day:
  **Heute**, **Morgen**, **Vor Abreise** (the day before the trip starts, for a task before the trip) or **Datum…**
  for the calendar. The phase and the tag stay chosen for the next task, so an errand's tasks are typed one after
  another; the day does not. Once the trip is under way — you tapped **Reise starten**, its first day has come, or
  you finished packing — the phase chips are gone and every new task is for the road; nor can a task be moved back
  into **Vor der Reise**. What already stands there stays, and you can still tick it or move it to the road.
  **＋ Tag** opens the same sheet the shopping list uses: the words you typed, the day, and a search field for your
  tags — pick one, or type a new name and tap **„…" neu anlegen** — then **Hinzufügen**.
- **Fällig** comes next, when anything is pressing: every task that is overdue, due today or in the next two days,
  from both phases and every tag, earliest first. Each row names its tag underneath, since it is not under its heading
  while it is up here.
- Then **Vor der Reise** and **Während der Reise**, each grouped under its tags. A task shows its words and, on a
  second line, its due label and the packing-list row it belongs to. Who has it sits at the right edge, just before
  the tick you tick it off with. Finished tasks fold away under one **N erledigt** line at the end of each phase.

To change a task, tap its words. The sheet shows the words themselves, which you can correct in place; **Erledigt**
as its main button (**Wieder öffnen** on a finished task); **Fällig** with the same day chips; the task's **Tag**
(search or create one; the ✕ on the chosen tag takes it off); the
button that moves it to the other phase; who wrote and finished it; and **Aufgabe entfernen**. A task has no ✕ on its
line: remove it from this sheet, or select several and use **Löschen**. A task that belongs to a packing-list row is
removed on that row.

## The shopping list

**Einkaufen** reads the way the task list does:

- **The field on top**, opened with the orange **＋** at the bottom right (and already open while the list is empty),
  adds something to buy, with chips under it: **Vor der Reise** or **Vor Ort** (only until
  the trip is under way, by the task list's rule — after that, everything new is for **Vor Ort**, and an item's sheet
  on the packing list no longer offers **Vorher kaufen** to an item not bought before already), your shopping tags
  (**＋ Tag** opens the entry sheet), and — once you have typed something — a day, with the same chips as a task.
- **Fällig** comes next, when anything is pressing: everything overdue, due today or in the next two days, from both
  lists, earliest first, each row naming where it comes from underneath — its tag, else the heading it would stand
  under (an excursion, **Essensplan**), else **Packliste**.
- Then **Vor der Reise** and **Vor Ort**, one under the other, each with how much is still open. Under each come
  the packing list's own positions (under **Packliste**), then an excursion's under its name and the
  [meal plan's](meal-plan.md) ingredients under **Essensplan**, then your entries under their tags, then the untagged
  ones under **Eingetragen**. Tick a line at its right edge; what you bought folds away under one **N gekauft** line at the
  end of each list, where you can untick it again. Opened, it sorts what was bought by day — **Heute**, **Gestern**,
  then the date — the latest first, each line saying who bought it and at what time.
- Bought it and need it again — milk, bread? Tap **＋ Nochmal** on its line under **gekauft**: it is back on the list
  with its tag, and the purchase stays where it is. While it stands open again the line says **Auf der Liste**.

To change an entry, tap its name: the sheet holds the name, the day, the tag and **Speichern**. An entry has no ✕ on
its line — remove it with **Entfernen** in that sheet, or select several and use **Löschen**.

## Who does it

On a trip you share with someone, every open task and every entry you typed into the shopping list has a small
circle at its right edge, just before the tick: dashed while it is nobody's, the person's initials once it is
somebody's. Tap it and pick who does the task or buys the entry — or **niemand** to hand it back. That person is
notified (see [Notifications & Push](notifications.md)), and **Rückgängig** in the snackbar takes the change back.

**Meine**, above the field on either list, shows only what is yours. The packing list's own positions on the shopping
list have no circle: who takes care of those is decided on the packing list.

The circle is only there when there is someone else on the trip — in Single-User and Local Mode it is not.

## When a part has nothing left to do

On both lists, a part with nothing open under its heading — say **Vor der Reise** once everything is bought or every
task is done — moves to the end of the screen as one line: *Vor der Reise · nichts offen*. That is also the case when
the only things still open stand in **Fällig** at the top; the line then says how many (*· 2 fällig*). When something in
it was bought or done, the line says how much (*· 2 gekauft*) and a tap on it shows those entries, where you can untick
one again. As soon as something is open under it again, the part is back in its place.

## Putting a row where it belongs

Every open row carries a grip (three short lines) at its left edge. Press it and drag: a small chip floats above your
finger with the row's name and where it would land, so your finger never hides the place you aim at; a thin line
shows the gap the row will land in, and letting go puts it there. Hold the row near the top or bottom of the screen
and the list scrolls, so a heading further down is in reach. The order is yours — the aisles of the shop you walk, or the order you
will do things in — and everyone on the trip sees it. New rows you type land at the end of their heading; a list you
never rearranged keeps the order it always had (tasks with a due day first, then by name). Positions that come from
the packing list or an excursion move too, but only inside their own heading, and they start at its top until you
move them.

Drag a row onto *another* heading and the heading lights up while it can take the row; letting go files it there, at
the gap you let go in, and a snackbar offers **Rückgängig** to take the new tag back. On the task list a heading is a
tag *inside a phase*, so dragging a task from *Vor der Reise* into a heading under *Während der Reise* changes both in
one move. A heading that cannot take the row you hold dims while you drag it.

The rows in **Fällig** keep their order by date there; one you drag from there into its heading keeps that place once
its day has passed. A finished list's rows have no grip.

## Changing several at once

Hold a row's name for half a second (or right-click it on a computer, or tap the select icon — two ticks — in the app
bar) to
start selecting. The app bar at the top turns into the selection's bar: **✕** on the left, how many are selected, and
**Alle** on the right. Nothing on the page moves, so the row you just held stays under your finger. Every row then
shows a checkbox; tap names to add or remove them, or tap **Alle** to take every row you can select. The field for a
new entry stays where it is but rests (dimmed) until you are done. A bar at the bottom offers what you can do with the
selection:

| List | Actions |
|---|---|
| Shopping list | **Tag vergeben** — file every selected entry under one tag; **Zuweisen** — one person buys them all; **Löschen** — remove them all (the toast's **Rückgängig** brings them back) |
| Tasks | **Erledigt** — tick them all off; **Fällig** — one day for all; **Tag**; **Zuweisen** — one person does them all; the other phase (**Vor der Reise** or **Unterwegs**, shown only where it would move something); **Löschen** — only when every selected task is the trip's own |

**Zuweisen** only appears when there is someone else on the trip.

Only what changes is written, and one **Rückgängig** undoes the whole batch. Tap **✕** in the app bar to leave
without doing anything.

On the task list, done tasks are folded away and are not part of a selection.

## The inventory selects the same way

**Artikel** (the inventory) starts a selection with the same hold or right-click — it has no select icon. There the whole row
is what you hold and tap: outside a selection a tap opens the item, inside one it adds or removes the row. The bar at
the bottom offers **Tag geben**, **Tag nehmen**, **⋯ Mehr** and **Stilllegen**, and **Alle** takes every row the
search and the tag filter leave on screen.

The inventory has no grip: its groups are each item's *main* tag, so moving rows between them is **Tag geben** with
**Als primären Tag setzen** switched on.

**Manage tags** (in the inventory's ⋮ menu) selects the same way too: hold a tag, or tap the checkbox icon beside the
sheet's ✕. The line under the sheet's title then counts the selection, **Alle** appears beside the checkbox icon, and
the bar at the bottom offers **Zusammenführen** once two tags are picked. Tap the checkbox icon again to leave. To change the order of the tags,
drag one by the grip at its left edge, the same grip the tasks and the shopping list use. The sheet that browses the
inventory from a packing list or a template (**Mehr aus dem Inventar…**) heads its groups the way the inventory does,
with each tag's mark and the number of items under it.

## Hidden master data and luggage too

Two more lists select with the same hold, right-click or select icon. Neither has a grip or headings.

**Hidden master data** (Settings → *Ausgeblendete Stammdaten*): while you select, each row's own buttons step aside
and the bar offers **Wiederherstellen** and **Löschen**.

- **Wiederherstellen** brings back every selected row whose name is still free. If an active item or template has
  taken a row's name in the meantime, that row is not restored: it stays selected, and a message says how many names
  are taken. Restore such a row on its own — select only it, or use its own button — and you are asked for a new name.
- **Löschen** removes for good only the rows that have a delete button of their own, i.e. nothing uses them any more.
  One confirmation says how many go; rows that are still used stay hidden and stay selected.

Switching between *Artikel* and *Vorlagen* ends the selection. Neither act can be undone from a snackbar — a restored
row is hidden again by deleting it, as before.

**Gepäck** (a trip's luggage): the rows under *Nicht zugeordnet* select. **In Gepäckstück …** on the bar opens the
usual "which bag?" picker once and puts every selected row into the bag you choose. Outside a selection, tapping a row
still opens the picker for that one row.

## When a task is due

Tap a task's words to open it, and pick the day it has to be done by under **Fällig** — **Heute**, **Morgen**,
**Vor Abreise**, or any day from **Datum…**. The chosen day is its own chip; tap it to take the date
off again — its time goes with it. A task with a date wears a small label on its line: **Überfällig** in red once
the day has passed, **Heute**, **Morgen** or **In 2 Tagen** when it is close, and the date itself further out.

Once a day stands, **Uhrzeit…** beside it gives the task a time on that day — *the office opens at 14:00*. The label
then reads **Heute 14:00**, and inside its day a task with a time comes first. Tap the time's chip to take it off;
moving the task to another day keeps it. A line under the chips says when the reminder will come.

What is due comes first: overdue tasks and those due within two days stand in the **Fällig** block at the top of the
task list, and inside a group the dated tasks lead, earliest first. The packing list's task window and the task block on the overview put
them first too.

On the morning before and on the day itself, the person the task is handed to is reminded — or everyone on the trip,
if nobody has it yet (see [Notifications & Push](notifications.md)). A task with a time is reminded on its day at that
time instead of in the morning, and the reminder the evening before names it (*„morgen um 14:00"*). In Local Mode,
where there is no server to send a reminder, the time stays on the task and the app says how many tasks are due when
you open it. Entries on the shopping list take a day only, never a time.

A step that prepares an [idea](ideas.md#preparing-an-idea) takes its day from the idea: its sheet shows the day and
how long before the idea it lies, and it moves when the idea is planned on another day. A step that prepares an entry
of the [day plan](day-plan.md#preparing-an-entry) works the same way, and names the entry under its words.

## The trip in your calendar

Hold a trip on the trip list (or right-click it) and choose **In Kalender**. You get a file named after the trip,
`<trip>.ics`, that your calendar app can import. It holds:

- the trip itself, as an all-day event from the first day to the last;
- every open task that has a due day — at its time where it has one, all day otherwise. A preparation is named with
  its item, for example *Kamera: Akku laden*.

The entry is there only for a trip with both a start and an end date. The file is a one-time copy, not a
subscription: import it again after a change. Most calendars then move the existing events instead of adding them
twice, but a task you have since finished or deleted stays until you remove it there. It works in every mode. If the
trip's tasks are not on the device yet and you are offline, the app says so instead of writing an incomplete file.

## Tasks every trip of a series gets

Some tasks come back every year: *book the hotel*, *renew the vignette*. Write them once on the series. Open it from
the trip list by tapping the series heading. Under **Aufgaben für jede Reise**, **+ Aufgabe** opens a sheet with the
words, how long before departure the task is due (**Kein Termin**, **Am Vortag**, **3 Tage**, **1 Woche**,
**2 Wochen**, **4 Wochen** or **8 Wochen**) and, on a server with more than one account, **Wer macht’s?**. A line on the sheet names the day this
gives the series' next trip. The list shows each task with its lead (*„1 Woche vor Abreise"*). Tap a task to change it.

A new trip created in the series gets these tasks automatically. The wizard's last step says how many it is carrying
over, beside the tasks from the Vorlagen. A task whose words are already on the trip from a Vorlage is not added a
second time. The person a task is handed to keeps it only if they travel on the new trip; otherwise it starts with
nobody.

On the trip, such a task names its series under its words (*„🔁 Samedan Sommer"*). Its day is counted back from the
trip's start, so **moving the trip's dates moves the task's day too**. Its sheet says so: *„… · 1 Woche vor
Abreise, verschiebt sich mit ihr"*. On a trip without dates yet, the line says the day will follow once the trip has
dates. Choosing a day yourself under **Fällig** fixes that day, and later date changes no longer move it;
**Rückgängig** in the message lets it follow the trip again.

A trip that joins a series later — picked under **Serie** in the trip's properties — is offered the series' tasks in
a sheet. Each one is ticked and shows its day. A task the trip already has reads **schon auf der Reise** and is not
added again. Untick what you don't want and tap **N übernehmen**, or **Nicht jetzt** to keep the trip as it is; the
trip stays in the series either way. A finished (archived) trip joins without the sheet, since it needs no
preparation anymore.

## When a purchase is due

Something on the shopping list can have a day too: pick it with the day chips under the field as you type, or tap an
entry's name, set **Fällig** in the sheet and tap **Speichern**. The entry wears the same label a task does and leads
its heading; one overdue or due within two days stands in the **Fällig** block on top. The shopping card on the
overview puts those entries first as well.

Only entries typed into the shopping list take a date; what comes from the packing list does not. On the morning
before and on the day itself, the person who buys it is reminded — or everyone on the trip, if it is nobody's yet
(see [Notifications & Push](notifications.md)).
The overview says what is due under its greeting, in every mode — *„2 Aufgaben (1 überfällig) · 3 Einkäufe
fällig"* — and tapping a count takes you to that block. Tasks count by tomorrow; purchases count exactly what the
**Fällig** block on the shopping list holds, so the two numbers always agree. Spread over several trips, the line
adds *„· über 2 Reisen"*.

## The overview during the trip

The overview's big card shows the trip that is next. Before the trip it is about packing: how much is packed, what is
still open, and the shopping card under it. **From the trip's first day** — or earlier, once you tap **Packen
abschliessen** — the card says **Vor Ort** and works the day in place, in this order: **Heute** (the day plan),
**Heute essen**, the shopping list and the tasks. Tick things off and add new ones right there. If the packing is not
finished, the packing list is one line at the bottom (*10/26 gepackt · 13 offen · Packliste*); tap it to finish
packing. A trip that has not started yet shows what is left to buy for it under **Geplant**, without a field — add to
that list on the trip's shopping list.

## Noting what went in

A packing row names a kind of thing — *Lange Hose* — and the bag holds a particular one. Once you tick a row off, the
message at the bottom offers **Notiz** beside **Rückgängig**: tap it, type up to 60 characters (*Jeans*) and press
Enter. Escape closes the field without saving, and **Rückgängig** still takes the packing back while it is open. The
note then leads the row's *packed* line (*„Jeans" · Andy, heute 14:02*).

Each traveller's share of a per-person item has its own note. The item's sheet shows the note at the top and has the
same field (**Packnotiz**) under **Details** for any row, packed or not — write the note there before packing, change it afterwards, or empty it to remove it.
Everyone on the trip sees and can change every note. A trip copied from this one keeps its notes, so next time the
list already says which trousers.

## When the packing is finished

**Packen abschliessen** on the packing list ends *before the trip*:

- Every open task for **Vor der Reise** moves to **Während der Reise**, and everything still to buy **Vor der
  Abreise** moves to **Vor Ort** on the shopping list. The confirmation says how many; **Rückgängig** takes all of it
  back.
- What moved says so. On the shopping list it stands first in **Vor Ort**, under **Von vor der Abreise** — unless you
  gave an entry a tag of your own, which it keeps. A task without a tag gets the task tag **Von vor der Abreise**
  (the app creates it the first time); a preparation for a packing item stays under **Aus Packliste**.
- Afterwards both *before* lists are a record, and nothing can be added to them, ticked or unticked there, or moved
  into them. On the task list, **Während der Reise** comes first and **Vor der Reise** is one folded line at the end
  (*Vor der Reise · 3 erledigt*); open it to read what was done. New tasks land in **Während der Reise**. The
  shopping list does the same: **Vor der Reise** is one folded line at the end (*Vor der Reise · 4 gekauft*), and
  new entries land in **Vor Ort**.
- **Wieder öffnen** on the packing list lifts this again. It moves nothing back.

**Reise starten** on the trip list asks the same question when the packing is still open: it opens the packing list
with the confirmation headed **Reise starten**. **Abschliessen und starten** finishes the packing and starts the trip
in one go, and **Rückgängig** takes back both. **Nur starten** starts the trip and leaves the packing open;
**Abbrechen** does neither.

## Moving between a trip's lists

Under the trip's name are the buttons for its lists: the packing list, the shopping list, the tasks, the
[notes](trip-notes.md), the [excursions](excursions.md) and the others, each with its icon and its name. A small number
says that something is open there — on the notes, in blue, what is new for you. Tap one to go there.

On a phone or tablet the buttons scroll away with the list, and the bar at the top then says which list you are on. The
packing list, an excursion, the excursions, the tasks and the shopping list add how far they have got
(*11 von 31 gepackt*, *7 offen*), the ideas how many nobody has decided on (*4 unentschieden*), and the notes of a trip
you share what is new; the day plan, the meal plan, the luggage and the analytics show their name alone. Tap that name
to get the same buttons at the bottom of the screen, from anywhere in the list.

## Which menu holds what

A **⋮** menu only holds what belongs to the screen it sits on:

- **Packliste**: **Gepäck**, **Auswertung**, **Packen abschliessen**, and *Namen aus dem Inventar* when the inventory
  has renamed something on the list.
- **Einkaufen**, **Aufgaben**, **Notizen** and the list of **Ausflüge** have no ⋮; a single excursion's ⋮ holds
  **Ausflug bearbeiten**, **Als Gruppe speichern** and **Ausflug löschen**. Reach the luggage and the analytics through the packing list.
- **The trip itself**: *Reise-Eigenschaften*, **Reise starten** and **Reise abschliessen** are on the trip list. Hold
  the trip (or right-click it); the card of the trip you are packing also shows them as buttons. **Reise abschliessen**
  opens the packing list in its closing pass, where you [judge the trip](#judging-a-trip-afterwards); **Fertig** there
  finishes the trip.

## Judging a trip afterwards

**Reise abschliessen** opens the packing list in its closing pass. It shows what went along (**Eingepackt**) and what
you left out on purpose (**Daheim geblieben**). Tap a row to give it one of three verdicts:

- **Unnötig dabei** — packed and never used.
- **Zu viel** — fewer would have done. Say how many you actually used (*Gebraucht 2 von 4*).
- **Hätte mit gemusst** — left at home, and then you needed it.

Each verdict takes a reason under **Warum?**, as one line or several. Something that was never on the list at all?
**+ Fehlte, stand gar nicht auf der Liste** adds it, already judged as missing. Judging is optional: **Fertig** works
with nothing marked.

A row has one verdict at a time, and you can change or clear it later. On a finished trip, open the row and use
**Urteil nach der Reise**.

The verdicts never change your groups by themselves. **Fertig** opens the **Rückblick**, which turns them into
suggestions you accept or skip one by one: *Zu viel* becomes *Menge in „Wandern" 4 → 2*, *Unnötig dabei* sets the
amount to 0, *Hätte mit gemusst* adds the item. An amount already lowered, or changed since the trip was built from the
group, is not suggested again. Each suggestion quotes the reasons written on its rows. The reasons
are ordinary comments on the row. They appear in the item's **Kommentare aus Reisen** and on the next trip's
**Letztes Mal vergessen** card.

Suggestions always change a group, so a trip whose rows come from no group gets none, whatever you judged. The
**Rückblick** says so and takes you to the inventory, where you can record it yourself.

## Single-User and Local Mode

Both work the same in every mode: grouping, dragging, selecting, due dates and the finished packing all happen on your
device, and so do the verdicts and the review after a trip. On a server, a reason names who wrote it; on a
single-user instance and in Local Mode it stands without a name. Only the reminders differ: a server sends them (a single-user one too), and Local Mode sends none — there, as
everywhere, the overview's line under the greeting says what is due.
