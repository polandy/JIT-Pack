/** German messages for the sync indicator, its detail sheet, the outbox and the conflict log; exactly the key set of ./en.ts. */
import type { syncEn } from './en'

export const syncDe: Record<keyof typeof syncEn, string> = {
  'sync.synced': 'Synchronisiert',
  'sync.syncing': 'Synchronisiert…',
  'sync.offline': 'Offline',
  'sync.local': 'Auf diesem Gerät',
  'sync.unsentLabel': 'Synchronisation: {n} nicht gesendet',
  'sync.unsaved': 'Nicht gespeichert',
  'sync.offlineQueued': 'Offline ({n} in der Warteschlange)',

  'sync.detail.explain.synced': 'Alle Änderungen von diesem Gerät sind beim Server angekommen.',
  'sync.detail.explain.syncing': 'Eine Änderung ist unterwegs zum Server und noch nicht bestätigt.',
  'sync.detail.explain.offline':
    'Der Server ist nicht erreichbar. Deine Änderungen bleiben auf diesem Gerät und gehen raus, sobald er wieder da ist.',
  'sync.detail.explain.local':
    'Local Mode: Es gibt keinen Server. Alles, was du erfasst, bleibt in diesem Browser auf diesem Gerät.',
  'sync.detail.explain.unsaved':
    'Dieses Gerät hat eine Änderung nicht gespeichert — sie gibt es nur in diesem Tab. Zuerst „Jetzt sichern“ — diese Datei entsteht aus dem, was du siehst —, dann Speicherplatz schaffen und neu laden.',
  'sync.detail.lastSynced': 'Zuletzt synchronisiert: {when}',
  'sync.detail.online': 'Packen gerade',
  'sync.detail.onlineNobody': 'Gerade packt sonst niemand.',
  'sync.detail.live': 'Live-Updates sind verbunden — Änderungen anderer Geräte kommen sofort an.',
  'sync.detail.liveGap':
    'Live-Updates sind gerade nicht verbunden. Verbindung wird wiederhergestellt — bis dahin kommen Änderungen anderer Geräte mit der nächsten Synchronisation.',
  'sync.detail.lastFailure': 'Letzte fehlgeschlagene Anfrage, {when}: {status} bei {method} {path}',
  'sync.detail.lastFailureUnreachable':
    'Letzte fehlgeschlagene Anfrage, {when}: keine Antwort von {method} {path}',
  'sync.detail.lastFailureHint':
    'Diese Zeile bei einer Problemmeldung mitschicken — sie sagt, was fehlgeschlagen ist, nicht nur dass etwas fehlgeschlagen ist.',
  'sync.detail.pending':
    '{n} Änderung wartet auf den Versand | {n} Änderungen warten auf den Versand',
  'sync.detail.conflicts': 'Konflikte in dieser Reise',
  'sync.detail.conflictsMaster': 'Konflikte in Inventar, Gruppen und Reisedaten',
  'sync.detail.storage': 'Speicher auf diesem Gerät',
  'sync.detail.storageUsage': '{used} MB von {quota} MB belegt',
  'sync.detail.storageUnknown': 'Dieser Browser meldet nicht, wie viel Platz er belegt.',
  'sync.detail.persistent':
    'Als dauerhaft markiert — der Browser löscht die Daten nicht von selbst.',
  'sync.detail.eviction':
    'Nicht als dauerhaft markiert: Der Browser darf diese Daten löschen, wenn der Platz knapp wird.',
  'sync.detail.backup': 'Sicherung',
  'sync.detail.backupNever': 'Noch nie gesichert',
  'sync.detail.backupToday': 'Zuletzt gesichert: heute',
  'sync.detail.backupAge': 'Zuletzt gesichert: vor {n} Tag | Zuletzt gesichert: vor {n} Tagen',
  'sync.detail.backupNow': 'Jetzt sichern',
  'sync.detail.backupEmpty':
    'Noch nichts zu sichern — keine Reisen und keine Vorlagen auf diesem Gerät.',
  'sync.detail.backupHint':
    'Reisen und Vorlagen mit Packfortschritt als YAML — zurückspielen über den Import, hier oder auf einem Server.',
  'sync.detail.fullCopy': 'Vollkopie sichern',
  'sync.detail.fullCopyHint':
    'Alles auf diesem Gerät — Einkauf, Aufgaben, Notizen, Ausflüge, Ideen, Mahlzeiten, Fotos und Tracks. Zurückspielen geht nur auf einem Gerät im Local Mode und ersetzt, was dort liegt.',
  'sync.detail.backupSaved': 'Sicherung gespeichert: {file}',
  'sync.detail.fullCopyFailed':
    'Die Vollkopie konnte nicht vom Gerät gelesen werden. „Jetzt sichern“ speichert trotzdem, was zu sehen ist.',
  'sync.detail.updateReady':
    'Eine neue Version von JIT-Pack ist bereit. Sie übernimmt beim nächsten Öffnen der App — oder jetzt.',

  // U7 — Local Mode is open in another tab of this browser.
  'sync.otherTab.title': 'JIT-Pack ist in einem anderen Tab offen',
  'sync.otherTab.body':
    'Der lokale Modus hält eine Kopie in diesem Browser, und zwei Tabs würden sich gegenseitig überschreiben. Schließe den anderen Tab — dieser übernimmt dann von selbst.',

  // B2/NFR-4.1 — der dauerhafte Ausgangskorb.
  'sync.detail.pendingDurable':
    'Sie sind auf diesem Gerät gespeichert und gehen raus, sobald es wieder online ist.',
  'sync.detail.pendingFragile':
    'Dieses Gerät konnte sie nicht speichern — die App jetzt zu schließen würde sie verlieren.',
  'sync.detail.pendingFragileServer':
    'Der Browser hat nicht zugesagt, den Speicher dieser App zu behalten — sie bleiben nur, solange er es zulässt.',
  'sync.conflictToast':
    'Ein anderes Gerät hat {n} Feld deiner Änderung überschrieben | Ein anderes Gerät hat {n} Felder deiner Änderungen überschrieben',
  'sync.conflictToastOpen': 'Ansehen',
  'sync.detail.conflicted':
    '{n} Feld deiner Änderungen wurde von einem anderen Gerät überschrieben | {n} Felder deiner Änderungen wurden von einem anderen Gerät überschrieben',
  'sync.detail.unsent.title': 'Nicht alles gesendet',
  'sync.detail.unsent.explain': 'Diese Änderungen liegen nur auf diesem Gerät.',
  'sync.detail.unsent.changes': 'Änderungen',
  'sync.detail.unsent.none': 'Nicht gesendet',
  'sync.detail.unsent.noneHint': 'Nichts liegen geblieben.',
  'sync.detail.unsent.checkingTitle': 'Wird geprüft …',
  'sync.detail.unsent.checkingExplain': 'Nicht gesendete Änderungen werden gesucht.',
  'sync.detail.unsent.unknownTitle': 'Vielleicht nicht alles gesendet',
  'sync.detail.unsent.unknownExplain':
    'Ob jede Änderung von diesem Gerät gesendet wurde, ist unbekannt.',
  'sync.detail.unsent.reading': 'Wird gelesen …',
  'sync.detail.unsent.incomplete': 'In dieser Liste fehlen nicht gesendete Änderungen.',
  'sync.detail.unsent.unknown': 'Dieses Gerät konnte die nicht gesendeten Änderungen nicht lesen.',
  'sync.detail.unsent.quoted': '„{name}“',
  'sync.detail.unsent.what.insert': '{subject} hinzugefügt',
  'sync.detail.unsent.what.upsert': '{subject} geändert',
  'sync.detail.unsent.what.delete': '{subject} entfernt',
  'sync.detail.unsent.resend': 'Erneut senden',
  'sync.detail.unsent.discard': 'Verwerfen',
  'sync.detail.unsent.discarded': 'Änderung verworfen',
  'sync.detail.unsent.undo': 'Rückgängig',
  'sync.detail.unsent.blocked.otherAccount': 'Senden geht nur mit jenem Konto.',
  'sync.detail.unsent.blocked.never':
    'Erneut senden geht nicht: Der Zeitstempel ist unbrauchbar, der Server würde sie jedes Mal ablehnen.',
  'sync.detail.unsent.blocked.notBefore':
    'Erneut senden geht erst ab {when}: Die Änderung ist mehr als einen Tag vordatiert.',
  'sync.detail.unsent.refusedAgain': 'Erneut abgelehnt: {when}.',
  'sync.detail.unsent.resendFailed':
    '{subject} wurde nicht gesendet: Dieses Gerät konnte die Änderung nicht lesen. Versuch es noch einmal.',
  'sync.detail.unsent.sent': '{subject} gesendet',
  'sync.detail.unsent.copyAll': 'Alle kopieren',
  'sync.detail.unsent.resendAll': 'Alle erneut senden',
  'sync.detail.unsent.copied': '{n} Eintrag kopiert | {n} Einträge kopiert',
  'sync.detail.unsent.copyFailed':
    'Kopieren ging nicht — die Liste zeigt alles ausser den Worten des Servers',
  'sync.detail.unsent.sentAll': '{sent} gesendet, {left} nicht gesendet',
  'sync.detail.unsent.resendAllFailed':
    'Nichts wurde gesendet: Dieses Gerät konnte die Änderungen nicht lesen. Versuch es noch einmal.',
  'sync.detail.unsent.copy.trip': 'Reise',
  'sync.detail.unsent.copy.when': 'Wann',
  'sync.detail.unsent.copy.why': 'Grund',
  'sync.detail.unsent.copy.server': 'Server',
  'sync.detail.unsent.master': 'Gehört zu keiner einzelnen Reise',
  'sync.detail.unsent.tripGone': 'Eine Reise, die dieses Gerät nicht mehr hat',
  'sync.detail.unsent.reasonUnknown':
    'Der Server hat sie abgelehnt, ohne einen Grund, den diese App kennt.',
  'sync.rejectionToast':
    'Der Server hat {n} Änderung abgelehnt — sie wurde zurückgenommen | Der Server hat {n} Änderungen abgelehnt — sie wurden zurückgenommen',
  'sync.rejectionToastKept':
    '{n} Eintrag ist gespeichert, aber ohne den Bezug auf etwas, das der Server nicht angenommen hat. | {n} Einträge sind gespeichert, aber ohne den Bezug auf etwas, das der Server nicht angenommen hat.',
  'sync.detail.rejected.notAuthorized': 'Du darfst diese Änderung nicht machen.',
  'sync.detail.rejected.outOfScope':
    'Sie nannte eine andere Reise als die, für die sie gesendet wurde.',
  'sync.detail.rejected.stillReferenced':
    'Andere Daten verweisen noch darauf — mit dem Löschen ginge das mit verloren, deshalb hat der Server es behalten.',
  'sync.detail.rejected.templateScope':
    'Das würde die Regel brechen, dass eine Vorlage Gruppen enthält und eine Gruppe Artikel.',
  'sync.detail.rejected.constraintViolated':
    'Der Name ist schon vergeben, oder etwas, worauf sie sich bezieht, gibt es auf dem Server nicht.',
  'sync.detail.rejected.malformedHlc':
    'Der Zeitstempel dieser Änderung war unbrauchbar — dieses Gerät hat sie fehlerhaft erzeugt.',
  'sync.detail.rejected.clockAhead':
    'Das Datum dieses Geräts liegt mehr als einen Tag vor dem des Servers — Datum des Geräts prüfen.',
  'sync.detail.rejected.rowDeleted':
    'Jemand hat den Eintrag gelöscht, nachdem Sie diese Änderung gemacht haben — der Server hat ihn nicht wieder angelegt.',
  'sync.detail.rejected.notATripMember':
    'Diese Person ist kein Mitglied dieser Reise — laden Sie sie ein, bevor Sie den Account verknüpfen.',
  'sync.detail.rejected.otherAccount': 'Entstanden, als ein anderes Konto angemeldet war.',
  'sync.detail.rejected.unconfirmed':
    'Der Server kennt diese Änderung schon, sagt aber nicht, ob er sie übernommen hat. Vor dem erneuten Senden prüfen, ob sie da ist.',

  // G-2 Konfliktprotokoll (NFR-4.2a).
  'conflicts.title': 'Konfliktprotokoll',
  'conflicts.takeoverSection': 'Übernommene Artikel',
  'conflicts.takeoverLine': '{to} hat den Artikel von {from} übernommen',
  'conflicts.titleMaster': 'Konflikte · Stammdaten',
  'conflicts.unavailable': 'Konfliktprotokoll nicht verfügbar — offline?',
  'conflicts.listUnknown': 'Protokoll wird geladen …',
  'conflicts.empty': 'Keine Konflikte — alles sauber zusammengeführt',
  'conflicts.emptyMaster':
    'Keine Konflikte in Inventar, Gruppen oder Reisedaten — alles sauber zusammengeführt',
  'conflicts.emptyValue': '—',
  'conflicts.revert': 'Zurücknehmen',
  'conflicts.reverted': 'Zurückgenommen',
  'conflicts.revertHint':
    'Zurücknehmen schreibt den unterlegenen Wert neu — als normale Änderung, die auf allen Geräten ankommt.',
  'conflicts.entity.trips': 'Reise',
  'conflicts.entity.trip_items': 'Position',
  'conflicts.entity.items': 'Stammartikel',
  'conflicts.entity.templates': 'Liste',
  'conflicts.entity.tags': 'Tag',
  'conflicts.entity.travelers': 'Reisende:r',
  'conflicts.entity.containers': 'Behälter',
  'conflicts.entity.comments': 'Kommentar',
  'conflicts.entity.trip_series': 'Serie',
  'conflicts.entity.shopping_entries': 'Einkauf',
  'conflicts.entity.ideas': 'Idee',
  'conflicts.revertFailed.alreadyReverted': 'Dieser Konflikt wurde bereits zurückgenommen.',
  'conflicts.revertFailed.rowDeleted': 'Der Eintrag wurde inzwischen gelöscht.',
  'conflicts.revertFailed.refused':
    'Zurücknehmen nicht möglich: der Artikel ist inzwischen eingepackt.',
  'conflicts.revertFailed.forbidden': 'Du darfst diesen Eintrag nicht ändern.',
  'conflicts.revertFailed.generic': 'Zurücknehmen fehlgeschlagen — offline?',
  // U1 — der Server hat nicht geantwortet, bevor etwas angekommen ist.
  'unreachable.title': 'Server nicht erreichbar',
  'unreachable.note': 'Änderungen bleiben auf diesem Gerät, bis er antwortet.',
  'unreachable.retry': 'Erneut versuchen',
  'unreachable.retrying': 'Versuche …',
  'unreachable.change': 'Verbindung ändern',
}
