/** Opens the frame's sync detail sheet (G-2) from below the root; Local Mode's M2 chip reads it (ADR-111). */
import type { InjectionKey } from 'vue'

/** The frame's opener of the G-2 sheet, provided by `App.vue`. */
export const OPEN_SYNC_DETAIL = Symbol('openSyncDetail') as InjectionKey<() => void>
