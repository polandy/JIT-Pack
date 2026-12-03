/** The open trip's avatar seats (D9), read by every `UserAvatar` below the root; empty outside a trip. */
import type { InjectionKey, Ref } from 'vue'

/** A seed's palette index on the open trip — `lib/avatarRoster.ts`'s `rosterOrder`. */
export const AVATAR_ROSTER = Symbol('avatarRoster') as InjectionKey<
  Ref<ReadonlyMap<string, number>>
>
