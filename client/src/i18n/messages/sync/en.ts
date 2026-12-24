/** English messages for the sync indicator, its detail sheet, the outbox and the conflict log (G-2, NFR-4.2a, NFR-4.12). Assembled in ../en.ts. */
export const syncEn = {
  // G-2 sync indicator.
  'sync.synced': 'Synced',
  'sync.syncing': 'Syncing…',
  'sync.offline': 'Offline',
  'sync.local': 'On this device',
  'sync.unsentLabel': 'Sync: {n} not sent',
  'sync.unsaved': 'Not saved',
  'sync.offlineQueued': 'Offline ({n} queued)',

  // G-2 detail sheet (FR-19.6): what the glyph's state means, and what to do about it.
  'sync.detail.explain.synced': 'Every change made on this device has reached the server.',
  'sync.detail.explain.syncing': 'A change is on its way to the server and is not confirmed yet.',
  'sync.detail.explain.offline':
    'The server cannot be reached. Your changes are kept on this device and sent as soon as it is back.',
  'sync.detail.explain.local':
    'Local Mode: there is no server. Everything you enter stays in this browser, on this device.',
  'sync.detail.explain.unsaved':
    'This device refused to save a change, so it exists only in this tab. Use "Back up now" first — that file is built from what is on screen — then free up storage and reload.',
  'sync.detail.lastSynced': 'Last synced: {when}',
  'sync.detail.online': 'Packing right now',
  'sync.detail.onlineNobody': 'Nobody else is packing right now.',
  'sync.detail.live':
    'Live updates are connected — changes from other devices arrive as they happen.',
  'sync.detail.liveGap':
    'Live updates are not connected right now. Reconnecting — until then, changes from other devices arrive with the next sync.',
  'sync.detail.lastFailure': 'Last failed request, {when}: {status} on {method} {path}',
  'sync.detail.lastFailureUnreachable':
    'Last failed request, {when}: no answer from {method} {path}',
  'sync.detail.lastFailureHint':
    'Read that line out when you report a problem — it says what failed, not just that something did.',
  'sync.detail.pending': '{n} change waiting to be sent | {n} changes waiting to be sent',
  'sync.detail.conflicts': 'Conflicts in this trip',
  'sync.detail.conflictsMaster': 'Conflicts in inventory, groups and trip data',
  'sync.detail.storage': 'On-device storage',
  'sync.detail.storageUsage': '{used} MB of {quota} MB used',
  'sync.detail.storageUnknown': 'This browser does not report how much space it uses.',
  'sync.detail.persistent': 'Marked as persistent — the browser will not clear it on its own.',
  'sync.detail.eviction':
    'Not marked as persistent: the browser may clear this data when space runs short.',
  'sync.detail.backup': 'Backup',
  'sync.detail.backupNever': 'Never backed up',
  'sync.detail.backupToday': 'Last backup today',
  'sync.detail.backupAge': 'Last backup {n} day ago | Last backup {n} days ago',
  'sync.detail.backupNow': 'Back up now',
  'sync.detail.backupEmpty': 'Nothing to back up yet — no trips and no templates on this device.',
  'sync.detail.backupHint':
    'Trips and templates with their packing progress, as YAML — restore it under Import, here or on a server.',
  'sync.detail.fullCopy': 'Save a full copy',
  'sync.detail.fullCopyHint':
    'Everything on this device — shopping, tasks, notes, excursions, ideas, meals, photos and tracks. It restores only onto a device in Local Mode, replacing what that holds.',
  'sync.detail.backupSaved': 'Backup saved: {file}',
  'sync.detail.fullCopyFailed':
    'The full copy could not be read from this device. Back up now still saves what is on screen.',
  'sync.detail.updateReady':
    'A new version of JIT-Pack is ready. It takes over the next time you open the app — or now.',

  // U7 — Local Mode is open in another tab of this browser.
  'sync.otherTab.title': 'JIT-Pack is open in another tab',
  'sync.otherTab.body':
    'Local Mode keeps one copy in this browser, and two tabs would overwrite each other. Close the other tab — this one takes over by itself.',

  // B2/NFR-4.1 — the durable outbox.
  'sync.detail.pendingDurable':
    'They are saved on this device and go out as soon as it is back online.',
  'sync.detail.pendingFragile':
    'This device could not save them — closing the app now would lose them.',
  'sync.detail.pendingFragileServer':
    'The browser has not agreed to keep this app’s storage, so they are kept only as long as the browser allows.',
  'sync.conflictToast':
    'Another device overwrote {n} field of your change | Another device overwrote {n} fields of your changes',
  'sync.conflictToastOpen': 'Show',
  'sync.detail.conflicted':
    '{n} field of your changes was overwritten by another device | {n} fields of your changes were overwritten by another device',
  'sync.detail.unsent.title': 'Not everything was sent',
  'sync.detail.unsent.explain': 'These changes are only on this device.',
  'sync.detail.unsent.changes': 'Changes',
  'sync.detail.unsent.none': 'Not sent',
  'sync.detail.unsent.noneHint': 'Nothing was left behind.',
  'sync.detail.unsent.checkingTitle': 'Checking…',
  'sync.detail.unsent.checkingExplain': 'Looking for changes that were not sent.',
  'sync.detail.unsent.unknownTitle': 'Maybe not everything was sent',
  'sync.detail.unsent.unknownExplain':
    'It is unknown whether every change made on this device was sent.',
  'sync.detail.unsent.reading': 'Looking for unsent changes…',
  'sync.detail.unsent.incomplete': 'Some unsent changes are missing from this list.',
  'sync.detail.unsent.unknown': 'This device could not read its unsent changes.',
  'sync.detail.unsent.quoted': '“{name}”',
  'sync.detail.unsent.what.insert': '{subject} added',
  'sync.detail.unsent.what.upsert': '{subject} changed',
  'sync.detail.unsent.what.delete': '{subject} removed',
  'sync.detail.unsent.resend': 'Send again',
  'sync.detail.unsent.discard': 'Discard',
  'sync.detail.unsent.discarded': 'Change discarded',
  'sync.detail.unsent.undo': 'Undo',
  'sync.detail.unsent.blocked.otherAccount': 'Only that account can send it.',
  'sync.detail.unsent.blocked.never':
    'It cannot be sent again: its timestamp is unusable, and the server would refuse it every time.',
  'sync.detail.unsent.blocked.notBefore':
    'It cannot be sent again before {when}: it is dated more than a day ahead.',
  'sync.detail.unsent.refusedAgain': 'Refused again: {when}.',
  'sync.detail.unsent.resendFailed':
    '{subject} was not sent: this device could not read it. Try again.',
  'sync.detail.unsent.sent': '{subject} sent',
  'sync.detail.unsent.copyAll': 'Copy all',
  'sync.detail.unsent.resendAll': 'Send all again',
  'sync.detail.unsent.copied': '{n} entry copied | {n} entries copied',
  'sync.detail.unsent.copyFailed':
    'Could not copy — the list shows everything but the server’s own words',
  'sync.detail.unsent.sentAll': '{sent} sent, {left} not sent',
  'sync.detail.unsent.resendAllFailed':
    'Nothing was sent: this device could not read the changes. Try again.',
  'sync.detail.unsent.copy.trip': 'Trip',
  'sync.detail.unsent.copy.when': 'When',
  'sync.detail.unsent.copy.why': 'Reason',
  'sync.detail.unsent.copy.server': 'Server',
  'sync.detail.unsent.master': 'Not part of one trip',
  'sync.detail.unsent.tripGone': 'A trip this device no longer holds',
  'sync.detail.unsent.reasonUnknown': 'The server refused it and gave no reason this app knows.',
  'sync.rejectionToast':
    'The server refused {n} change — it has been undone | The server refused {n} changes — they have been undone',
  'sync.rejectionToastKept':
    '{n} entry is saved, without its link to something the server did not take. | {n} entries are saved, without their link to something the server did not take.',
  'sync.detail.rejected.notAuthorized': 'You are not allowed to make that change.',
  'sync.detail.rejected.outOfScope': 'It named a trip other than the one it was sent for.',
  'sync.detail.rejected.stillReferenced':
    'Other data still refers to it — deleting it would take that with it, so the server kept it.',
  'sync.detail.rejected.templateScope':
    'It would break the rule that a Vorlage contains groups and a group contains items.',
  'sync.detail.rejected.constraintViolated':
    'Its name is already taken, or something it refers to is not on the server.',
  'sync.detail.rejected.malformedHlc':
    'The change carried an unusable timestamp — this device produced it wrongly.',
  'sync.detail.rejected.clockAhead':
    "This device's date is more than a day ahead of the server — check the device's date.",
  'sync.detail.rejected.rowDeleted':
    'Somebody deleted the entry after you made this change — the server did not bring it back.',
  'sync.detail.rejected.notATripMember':
    'That person is not a member of this trip — invite them before linking their account.',
  'sync.detail.rejected.otherAccount': 'Made while another account was logged in.',
  'sync.detail.rejected.unconfirmed':
    'The server already knows this change but does not say whether it took it. Check whether it is there before you send it again.',

  // G-2 conflict log (NFR-4.2a).
  'conflicts.title': 'Conflict log',
  'conflicts.takeoverSection': 'Items taken over',
  'conflicts.takeoverLine': '{to} took the item over from {from}',
  'conflicts.titleMaster': 'Conflicts · shared data',
  'conflicts.unavailable': 'Conflict log unavailable — offline?',
  'conflicts.listUnknown': 'Loading the log …',
  'conflicts.empty': 'No conflicts — every change merged cleanly',
  'conflicts.emptyMaster':
    'No conflicts in inventory, groups or trip data — every change merged cleanly',
  'conflicts.emptyValue': '—',
  'conflicts.revert': 'Revert',
  'conflicts.reverted': 'Reverted',
  'conflicts.revertHint':
    'Reverting writes the losing value again — as an ordinary change that reaches every device.',
  'conflicts.entity.trips': 'Trip',
  'conflicts.entity.trip_items': 'Item',
  'conflicts.entity.items': 'Inventory item',
  'conflicts.entity.templates': 'List',
  'conflicts.entity.tags': 'Tag',
  'conflicts.entity.travelers': 'Traveler',
  'conflicts.entity.containers': 'Container',
  'conflicts.entity.comments': 'Comment',
  'conflicts.entity.trip_series': 'Series',
  'conflicts.entity.shopping_entries': 'Shopping entry',
  'conflicts.entity.ideas': 'Idea',
  'conflicts.revertFailed.alreadyReverted': 'This conflict has already been reverted.',
  'conflicts.revertFailed.rowDeleted': 'That entry has since been deleted.',
  'conflicts.revertFailed.refused': 'Cannot revert: the item has since been packed.',
  'conflicts.revertFailed.forbidden': 'You may not change this entry.',
  'conflicts.revertFailed.generic': 'Revert failed — offline?',
  // U1 — the server did not answer before anything arrived.
  'unreachable.title': 'Server not reachable',
  'unreachable.note': 'Changes stay on this device until it answers.',
  'unreachable.retry': 'Try again',
  'unreachable.retrying': 'Trying …',
  'unreachable.change': 'Change connection',
} as const
