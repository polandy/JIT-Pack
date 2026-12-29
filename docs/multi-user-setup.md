# Multi-user setup

You have a multi-user instance running behind HTTPS ([Installation](installation.md)) with an OIDC provider wired up ([Authentication](authentication.md)). This page takes it the rest of the way: from "the server is up" to "everyone in the household has an account, one of you is the admin, and you are packing the same trip".

## 1. Create the people at the identity provider

JIT-Pack has **no sign-up form and no user-creation endpoint** — identity belongs entirely to your OIDC provider. So the roster is created there, not in JIT-Pack: one account per person, in Authelia's user file, Keycloak's realm, or wherever your IdP keeps its users.

Two claims matter beyond the credentials:

- **A display name** (the `name` claim, or `preferred_username`). It is what everyone else sees on packed items, comments and the presence row — "Mama" beats `user2`.
- **A verified e-mail address** for whoever will administrate the instance — the admin role match requires it (next step).

## 2. Name the admin

Put the admin's address in the server's environment **before** first logins:

```bash
JITPACK_ADMIN_EMAILS=you@example.com
```

The semantics are worth knowing precisely (the full detail is in [Configuration](configuration.md#instance-admins)):

- The match is against the e-mail the IdP reports **and asserts as verified** (`email_verified`). On an IdP where people can edit their own profile, an unverified address must not be able to claim the admin role — so it can't.
- The role is **granted at login and refresh**: an added address takes effect the next time that person logs in or their session refreshes, not the moment you restart the server.
- The list cuts both ways — a removed address loses the role **when the server restarts** with the new list, whether or not that person ever comes back.
- **An admin cannot be deactivated** while the role is stamped; the server refuses with `409 admin_undeactivatable`. To off-board an admin: remove their address from the list, restart the server, then deactivate. [User Management](user-management.md#deactivating-an-instance-admin) walks through it.

## 3. Everyone logs in once

Accounts appear by **just-in-time provisioning**: the first completed login creates the account, keyed to the OIDC subject, with the name and e-mail the IdP reports ([the exact rules](user-management.md#how-accounts-come-into-existence)). There is nothing to pre-create in JIT-Pack and no invitation to send — hand each person the URL and their IdP credentials.

So the rollout is literally: everyone opens `https://jitpack.example.com` on their own phone, taps sign in, and logs in at the IdP once. Worth doing in the same sitting:

- **Install it to the home screen.** On iOS this is also what makes [push notifications](notifications.md) possible at all.
- **Enable push in Settings** on each device that should be notified.
- **Check the display name** that arrived. With an OIDC session the name is read-only in the app — Settings says *Your display name comes from your identity provider* — so a wrong name is fixed at the IdP and catches up at the next login or refresh. The name matters most for `@mentions` in comments.
- **The profile picture is the exception, and everyone sets their own.** No identity provider hands one out, so JIT-Pack does not take it from yours: each person opens **Settings → Profile**, picks a photo and positions the circular crop, and the app does the rest — it is never asked about resolution, format or file size. Until someone does, their initials stand in wherever a face appears. Nothing about this needs configuring on your side.

## 4. Check the roster on the admin page

As the admin, open **Settings → User administration** (the `/admin` page). It lists every provisioned account with its identity source and role — after step 3 it should show everyone. This page is also where you later [deactivate an account](user-management.md#deactivate-and-reactivate) or [reset a display name or avatar](user-management.md#reset-a-display-name-or-an-avatar).

If your own row does not show the admin role, log out and back in (the stamp happens at login), then see [the troubleshooting entry](troubleshooting.md#an-admin-gets-403-forbidden-on-apiv1admin) for the remaining causes — the usual one is an e-mail the IdP has not marked verified.

## 5. Share a trip

Master data — items, tags, templates — is **instance-wide**: everyone sees and extends the same inventory, so whoever curates the packing templates does it once for everyone. Because there is only one set, **a template, group or trip-series name can exist only once on the instance** — capitalisation aside. If someone tries to create a second "Sommer", the app says which one already has the name and offers to open it instead of quietly making a duplicate nobody could tell apart. Trips, by contrast, are **membership-scoped**: a trip is visible only to its members, and the creator adds the others on the trip's **Members** screen (on the trip list, hold the trip — or right-click it on a computer — and choose **Share**) — or already while creating the trip: in the travellers step, *Add account…* adds an existing account as a traveller, and that account becomes a member of the trip from the start. Once everyone is a member, packing is live for all of them — a checkmark on one phone lands on the others as it happens.

### Who usually packs what

An inventory item can name the person it is usually somebody's job for — open the item and choose **Usually assigned to**. It is optional; most items have nobody. For several items at once, use the inventory's selection mode: the select icon (two ticks) in the app bar, tick the rows, then **⋯ More → Usually assigned to …**. The same sheet carries **Nobody**, which takes the assignment off again. It only appears once at least two accounts have signed in — there is nothing to choose between before that.

The inventory can show it, too: **View** (the *All N tags* chip under the search, *View* while you have no tags) **→ Assignee** under *Show in the rows* puts the name on every row that has one (rows with nobody stay blank), and typing an account's name into the inventory search finds the items assigned to them. Like the setting itself, the switch only appears once at least two accounts have signed in, and it is remembered per device rather than for the account.

It takes effect when a trip is created: on the trip's second step, give each traveler the account they are (the choice appears once the trip is shared with somebody). An item that is on the list once for the whole trip — not one per person — then starts out assigned to the traveler with that account. A traveler without an account, or an item nobody is set for, changes nothing, and per-person items still get a row for everyone. It is only a starting point: you can hand any row to somebody else on the trip afterwards, and changing the item later does not touch trips that already exist.

## 6. Two people, one row

When somebody starts packing a row, everyone else's device shows it as theirs — with their name — and will not let it be changed. Two people cannot pack the same thing twice, and nobody overwrites anybody's count.

**The reservation has no time limit.** It ends when the person packs the row, when they give it back, or when somebody else **takes it over**. There is no window after which it quietly stops counting: while the row says Sia has the tent, Sia has the tent, however long she takes.

Taking a row over is one action, and it is not free:

- The app names who you are interrupting and asks you to confirm it.
- The row becomes *yours* — it does not go free in between, because you take it over in order to pack it.
- **The person you took it from is told**, in the app and, if they turned it on, on their phone. They can turn that notification off like any other (see [Notifications](notifications.md)).
- The trip keeps a record of it: who took what from whom, and when.

The cost of having no window is worth knowing: if somebody starts packing a row and then walks away, that row stays theirs until a person takes it. It is not stuck — every member can take it in one action, and the row says whose it is, so in a household the usual fix is to ask them.

In Single-User Mode and Local Mode none of this appears: there is no second person to take a row from. Giving your own row back works everywhere.

### Changes made while a device was offline

- **Changing how many of an item you take** never unpacks it. If somebody packed the one pair of socks while you raised the amount to three, the row reads *1 of 3* on every device. If you lower the amount below what somebody else has already packed, the server refuses your change and the row stays as they packed it; the change is listed as [not sent](troubleshooting.md#the-sync-glyph-shows-a-warning-and-a-number).
- **Deleting something that somebody else changed after you** does not delete it. It comes back on your device with everything in it: an excursion with its list, an idea with its discussion, a whole trip with its rows.

### A form left open

Saving a form writes only what you changed in it since you opened it. Somebody else, or you on another device, may change the same thing while your form is open: add a link to an idea, an ingredient to a meal or a person to a day-plan entry or an excursion, move the trip's dates, or rename the trip, an excursion or a series task. Your save leaves that change alone. The text of your own trip note works the same way when you edit it on two devices. This covers the trip's own page too: leaving its name field without typing writes nothing, and moving only the end date in the date picker writes only the end date. If the two moves together would end the trip before it starts, the server refuses the one that reaches it second; the trip keeps the dates it has, and the refused change is listed as [not sent](troubleshooting.md#the-sync-glyph-shows-a-warning-and-a-number). An excursion's dates are never refused: if the two moves cross, it runs from the earlier of the two days to the later. Where both of you changed the same field, the save made last wins.

The question *for whom* an item is asks about the people you tapped. If somebody adds a traveller to the item before you answer, your answer keeps that traveller. If the question would now read differently, the app asks it again.

From here it is normal operation: [Backup](backup.md) for keeping the database safe, [Upgrades](upgrades.md) for moving versions without losing the history.
