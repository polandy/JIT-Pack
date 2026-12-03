/**
 * Generated from internal/api/wire.go by cmd/wiregen. Do not edit.
 *
 * Every HTTP path this instance serves, built from the server's own declaration
 * (NFR-4.14). The shape is a rule rather than a convention (ADR-027):
 *
 * - the path names the **scope** first, then the resource;
 * - the master partition belongs to no trip, so its scope segment is the
 *   literal `master` rather than an id;
 * - an export names its **format** as the path's extension.
 */

export const API = {
  // Trip scope.
  tripSync: (tripID: string) => `/api/v1/trips/${tripID}/sync`,
  tripConflicts: (tripID: string) => `/api/v1/trips/${tripID}/conflicts`,
  tripConflictRevert: (tripID: string, conflictID: string) =>
    `/api/v1/trips/${tripID}/conflicts/${conflictID}/revert`,
  tripItemTakeover: (tripID: string, itemID: string) =>
    `/api/v1/trips/${tripID}/items/${itemID}/takeover`,
  tripLockEvents: (tripID: string) => `/api/v1/trips/${tripID}/lock-events`,

  // FR-32.1: who changed what in the trip. `?before=` pages back.
  tripActivity: (tripID: string) => `/api/v1/trips/${tripID}/activity`,
  tripExportCSV: (tripID: string) => `/api/v1/trips/${tripID}/export.csv`,

  // FR-29.5: one picture on an idea. PUT uploads it under the client's own
  // id; GET reads its bytes. Both are the trip's, behind its membership —
  // the synced half is an idea_images row, and a push moves or deletes it.
  tripIdeaImage: (tripID: string, ideaID: string, imageID: string) =>
    `/api/v1/trips/${tripID}/ideas/${ideaID}/images/${imageID}`,

  // FR-29.17: one GPX track on an idea. PUT uploads the file with what the
  // device read from it, under the client's own id, and replaces the file
  // when the id exists; GET reads the file back to be downloaded. Both are
  // the trip's — the synced half is an idea_tracks row.
  tripIdeaTrack: (tripID: string, ideaID: string, trackID: string) =>
    `/api/v1/trips/${tripID}/ideas/${ideaID}/tracks/${trackID}`,

  // FR-31.15: one GPX track on an excursion, as RouteTripIdeaTrack on an
  // idea — the synced half is an excursion_tracks row.
  tripExcursionTrack: (tripID: string, excursionID: string, trackID: string) =>
    `/api/v1/trips/${tripID}/excursions/${excursionID}/tracks/${trackID}`,

  // FR-29.16: what a pasted link's page says about itself. A trip's route
  // so that only a member can make this server fetch a page.
  tripLinkPreview: (tripID: string) => `/api/v1/trips/${tripID}/link-preview`,

  // FR-29.16: the picture a preview named, read on its own clock.
  tripLinkPreviewImage: (tripID: string) => `/api/v1/trips/${tripID}/link-preview/image`,

  // Master scope — the partition that belongs to no trip, so its scope
  // segment is a literal rather than an id.
  masterSync: '/api/v1/master/sync',
  masterConflicts: '/api/v1/master/conflicts',
  masterConflictRevert: (conflictID: string) => `/api/v1/master/conflicts/${conflictID}/revert`,

  // FR-32.1: who changed what in the inventory, as the caller may see it.
  masterActivity: '/api/v1/master/activity',

  // One master row, addressed directly, so deleting it does not mean
  // composing a mutation (ADR-038). The app itself does not call these —
  // it writes through the push above so its writes survive being offline —
  // and both doors run the same FR-24.3 rule underneath.
  masterTag: (tagID: string) => `/api/v1/master/tags/${tagID}`,
  masterItem: (itemID: string) => `/api/v1/master/items/${itemID}`,
  masterTemplate: (templateID: string) => `/api/v1/master/templates/${templateID}`,
  masterTemplateItem: (templateItemID: string) => `/api/v1/master/template-items/${templateItemID}`,

  // FR-5.8's conditional delete: the item goes only if nothing uses it, and
  // is otherwise left exactly as it was — never retired (ADR-065). The app
  // calls this one, because only the server sees every trip.
  masterItemPrune: (itemID: string) => `/api/v1/master/items/${itemID}/prune`,

  // The caller's own scope. The full export lives here because it is
  // filtered to what the caller may pull, and it names its format.
  me: '/api/v1/me',
  meNotificationPrefs: '/api/v1/me/notification-prefs',
  meExport: '/api/v1/me/export.json',
  meTokens: '/api/v1/me/tokens',

  // A one-time ticket the WebSocket dial carries instead of a session token (Sync-API §7).
  meWSTicket: '/api/v1/me/ws-ticket',

  // User scope.
  users: '/api/v1/users',
  userAvatar: (userID: string) => `/api/v1/users/${userID}/avatar`,
  userDisplayName: (userID: string) => `/api/v1/users/${userID}/display-name`,

  // Item scope.
  itemImage: (itemID: string) => `/api/v1/items/${itemID}/image`,

  // Notification scope.
  notifications: '/api/v1/notifications',
  notificationRead: (notificationID: string) => `/api/v1/notifications/${notificationID}/read`,

  // Web Push scope.
  pushVAPIDKey: '/api/v1/push/vapid-key',
  pushSubscriptions: '/api/v1/push/subscriptions',

  // Admin scope.
  adminUsers: '/api/v1/admin/users',
  adminDeactivateUser: (userID: string) => `/api/v1/admin/users/${userID}/deactivate`,
  adminReactivateUser: (userID: string) => `/api/v1/admin/users/${userID}/reactivate`,
  adminResetAvatar: (userID: string) => `/api/v1/admin/users/${userID}/avatar`,
  adminResetDisplayName: (userID: string) => `/api/v1/admin/users/${userID}/display-name`,

  // Instance scope: no caller, no partition.
  authToken: '/api/v1/auth/token',
  authRefresh: '/api/v1/auth/refresh',
  authConfig: '/api/v1/auth/config',

  // Instance-wide settings the client renders with (ADR-027: scope
  // first). Deliberately its own path rather than a field on
  // /auth/config, which answers 501 in Single-User Mode and would
  // therefore hide the settings from a mode that has them.
  instanceConfig: '/api/v1/instance/config',

  // Whether this instance is behind its upstream releases (FR-23.8).
  // Its own path rather than a field on the config beside it: that one
  // answers from memory at every boot, and this one can reach the
  // network.
  instanceUpdate: '/api/v1/instance/update',

  // Outside the versioned surface on purpose: the socket carries the
  // versioned frame in its payload, and a health probe is not an API.
  ws: '/ws',
  health: '/health',
} as const
