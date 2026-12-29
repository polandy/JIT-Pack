# Notifications & Push

JIT-Pack notifies people when someone else's action concerns them, and reminds them of what is due. Twelve things
trigger a notification, and only these:

- **Delegation** — someone hands you the responsibility for packing an item, either directly or by assigning the
  item to a traveler linked to your account (see [Linking a person to an account](command-line.md#linking-a-person-to-an-account)),
  or hands you one of the trip's tasks — either a chore of the trip itself or something a
  packing element needs done first. You find both under **Aufgaben** on the trip. It also covers something on the
  shopping list handed to you to buy; tapping that one opens the trip's shopping list.
- **Mention** — a comment names you with `@display-name`.
- **Task** — a comment on an item is flagged as a task; the item's packer is notified.
- **Row taken over** — you had started packing a row and somebody else took it over (see [Two people, one row](multi-user-setup.md#6-two-people-one-row)).
- **Note** — a co-traveller writes a trip note (a key-box code, a courier's phone number — see
  [Trip notes](trip-notes.md)). Everyone on the trip is notified except whoever wrote it, whether or not the note
  names anyone by `@display-name`. Tapping it opens the note.
- **Reply to a note** — somebody answers a note you wrote or answered yourself. Only the people who took part in
  that thread are told, never the whole trip, and never whoever answered. Tapping it opens the thread.
- **New idea** — a co-traveller puts up an [idea](ideas.md) for the trip. Everyone on the trip is told except whoever
  wrote it. Tapping it opens the idea.
- **Comment on an idea** — somebody writes about an idea you wrote or commented on yourself. Only those people are
  told, never the whole trip, and never whoever wrote the comment.
- **Shortlist** — an idea is moved to the shortlist. Everyone on the trip is told except whoever moved it. Votes
  notify nobody.
- **Task due** — a task is due tomorrow or today. Nobody sets this one off: the server sends it once a day at the time
  you configure (see [Task reminders](configuration.md#task-reminders)) — on the day itself at the task's own time,
  when it has one — to the person the task is handed to, or to
  everyone on the trip when it is nobody's in particular. Tapping it opens the trip's **Aufgaben**.
- **Purchase due** — something on a trip's shopping list is due tomorrow or today. The same daily run sends it, to
  the person it is handed to, or to everyone on the trip when it is nobody's in particular. Tapping it opens the
  trip's shopping list.
- **Excursion** — an [excursion](excursions.md) starts tomorrow or today and something on its list is still open. The
  same daily run sends it, to the people who go on it (their accounts), or to everyone on the trip when it names nobody.
  Tapping it opens the excursion's list.

Only people on the trip are ever notified about it. Someone removed from a trip hears nothing more about it, even
where a row still names them as its packer or as the one who had started packing it.

The first nine exist **only in multi-user mode** — in Single-User Mode there is no second person whose act could
concern you. **Task due, purchase due and excursion are the exception**: a single-user instance reminds its one user
too, and Settings there shows just those three switches and the push toggle. Local Mode has no server at all, so nothing
reaches a closed app; the overview says under its greeting what is due, in every mode (*„2 Aufgaben
(1 überfällig) · 3 Einkäufe fällig"*): tasks due by tomorrow, purchases as the shopping list's **Fällig** block counts
them.

Every notification arrives in-app (a toast while the app is open, and the notification list). Toasts come one at a time at the top of the screen, each for six seconds or until you tap or swipe it away, so none hides another; a notice counts as read only once its toast has been shown. If more than three new ones are waiting when you open the app, a single *„5 neue Benachrichtigungen"* toast stands in for them and the list holds the detail. **Web Push** additionally delivers it to a device while the app is closed — that is the part with operational requirements, and the rest of this page.

Notifications are written in the **language the recipient's device is set to**, not the sender's — including the ones the operating system shows while the app is closed. One case is worth knowing about: a device that has been sent a push but has never actually had the app open (a fresh browser profile, or one where site storage is blocked) shows a neutral *„You have a new notification"* instead of the detail. Opening the app once is all it takes; the notice itself is then written in full, in the right language.

## What the server needs: nothing

Web Push is zero-configuration on the server. The VAPID keypair that authenticates your instance to the browser vendors' push services is **generated on first use and persisted in the database** — there is no key to create, mount, or rotate.

The one optional knob is `JITPACK_PUSH_CONTACT` (e.g. `mailto:ops@example.com`). It becomes the VAPID `sub` claim — the contact a push service's operator sees if your instance misbehaves. It is purely informational: delivery works identically with or without it, and an unset value falls back to a built-in placeholder. Set it if the instance serves more than your own household; nothing breaks if you don't.

Three things *around* the server do matter:

- **HTTPS is a hard requirement.** Service workers and the Push API only exist in a secure context, so an instance served over plain HTTP can never register for push (`localhost` is the sole exception, for development). If you followed [Installation](installation.md), your reverse proxy already terminates TLS.
- **The server must reach the push services directly.** It sends to public addresses over HTTPS only and uses no outbound proxy (`HTTPS_PROXY` is ignored). A push service of your own on a private address is refused.
- **The service worker must be served.** Push lands in `sw.js`, which ships in the SPA build at the site root. Any static host that serves the built client serves it too — this only goes wrong with a proxy rule that catches `/sw.js` and sends it somewhere else.

## What each person does: opt in per device

Push is off until someone turns it on, and the choice is **per device** — a phone and a laptop register separately.

1. Open **Settings** in the app on that device — the gear in the top bar; on a trip screen with a **⋮** it is that menu's last entry.
2. Turn on the push toggle and accept the browser's permission prompt.

**Push belongs to the account that turned it on.** Logging out, *Reset connection*, or a session that ends by itself turns it off on that device, so nobody who uses the device next sees the previous person's notifications. After logging in again, turn the toggle back on.

Where the browser cannot do push, the toggle is disabled and says *Not supported by this browser*. The case that surprises people is the iPhone: **iOS delivers Web Push only to web apps installed on the home screen** (iOS 16.4 or later), so in a plain Safari tab the toggle stays disabled. Install the app to the home screen via the share sheet first, open it from there, and then enable push in Settings.

Beside the toggle, Settings has per-type switches (delegation / mention / task / taken over / trip notes / replies to notes / new ideas / comments on ideas /
ideas on the shortlist / tasks due / purchases due / excursions). Switching a type off stops those notifications at the source — nothing is created, so nothing is pushed to any device either.

## Verifying delivery end to end

The realistic test needs two accounts and one shared trip:

1. On device A, log in as person A, enable push in Settings, then **close the app** (on iOS: actually close the installed app, don't just background the tab).
2. On device B, log in as person B, open the shared trip, and assign an item to person A.
3. Device A should show an OS notification within a few seconds.

To check a reminder instead, give a task (or a shopping-list entry) a due date of tomorrow and restart the server after the configured reminder
time: it sends the day's reminders at start-up — unless it has already sent them that day.

If nothing arrives:

- **Was a notification created at all?** Reopen the app on device A — if the notification is in the in-app list, creation works and the problem is confined to the push leg. If not, check that both accounts are members of the same trip, that the notification type is switched on, and that you are not on a single-user instance.
- **Check the server log.** Push delivery is fire-and-forget: failures never surface to any user, but each one is logged. A push service answering `404` or `410` means the browser has dropped the registration — the server deletes such subscriptions automatically, and re-enabling the toggle on the device registers a fresh one.
- **Deactivated accounts get nothing.** [Deactivating a user](user-management.md#deactivate-and-reactivate) drops their push subscriptions.
- **Push registrations do not survive a database reset.** After [an upgrade that started from a fresh database](upgrades.md), every device must re-enable the toggle once.
