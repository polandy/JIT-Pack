/**
 * The open trip's avatar seats (D9), provided by the composition root and read by every `UserAvatar` below it;
 * empty outside a trip, where an avatar falls back to its seed's own colour.
 */
import type { InjectionKey, Ref } from 'vue'

/** A seed's palette index on the open trip — `lib/avatarRoster.ts`'s `rosterOrder`. */
export const AVATAR_ROSTER = Symbol('avatarRoster') as InjectionKey<
  Ref<ReadonlyMap<string, number>>
>
