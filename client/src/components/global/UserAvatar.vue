<script setup lang="ts">
/**
 * A person, as a circle (FR-25.3).
 *
 * Three variants, and the distinction is the point on a packing row:
 * `plain` answers *for whom* (the traveler, left edge), `assignee` who is
 * on the hook (blue ring), `packer` who actually did it (green ring plus
 * a check). Only one of the latter two ever occupies a row's right edge —
 * with the traveler avatar already on the left, a third circle makes the
 * row unreadable (FR-25.19).
 *
 * The initials are the ground, not a placeholder: the picture is laid over
 * them when there is one and it loads. That ordering is deliberate — the
 * avatar endpoint 404s for an account that never uploaded one, which is the
 * common case, and a bare `<img>` on it renders the browser's torn-picture
 * glyph or, once hidden, a hole where a person should be.
 *
 * The colour is a pick from the accent tokens (invariant 9): on a trip by the
 * person's seat in its roster, so a family never shares one (D9); elsewhere
 * from the seed, the same on every screen and across reloads.
 */
import { AVATAR_ROSTER } from '@/composables/shared/avatarRoster'
import { initialsOf } from '@/lib/initials'
import { computed, inject, ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    /** Display name where one is known; falls back to the id, then to "?". */
    name?: string | null
    /** Identity the colour is derived from — stable where the name is not. */
    seed?: string | null
    variant?: 'plain' | 'assignee' | 'packer'
    size?: number
    /** Picture URL. Absent, still loading or 404 — the initials stand. */
    src?: string | null
  }>(),
  { name: null, seed: null, variant: 'plain', size: 24, src: null },
)

/**
 * A picture that answered with something that is not an image. Reset when
 * the URL changes, or a re-upload (which only moves the cache-busting query)
 * would stay hidden behind the previous failure.
 */
const broken = ref(false)
watch(
  () => props.src,
  () => (broken.value = false),
)

/** Accent tokens only — never a literal colour (invariant 9). */
const PALETTE = [
  'var(--ct-glacier)',
  'var(--ct-heather)',
  'var(--ct-larch)',
  'var(--ct-moss)',
  'var(--ct-alpenrose)',
  'var(--ct-straw)',
  'var(--ct-pine)',
  'var(--ct-lupine)',
] as const

const label = computed(() => props.name ?? props.seed ?? '?')

/**
 * The letters take a size from the type table rather than a fraction of the
 * circle: invariant 9b keeps every type value in `typography.css`, and two
 * steps cover the sizes this component is actually used at — the 24 px row
 * avatar and the 40/64 px profile ones.
 */
const LARGE_FROM_PX = 32
const sizeClass = computed(() => (props.size >= LARGE_FROM_PX ? 's-lg' : 's-sm'))

const initials = computed(() => initialsOf(props.name, props.seed))

const roster = inject(AVATAR_ROSTER, null)

const color = computed(() => {
  const seat = props.seed ? roster?.value.get(props.seed) : undefined
  if (seat !== undefined) return PALETTE[seat % PALETTE.length]
  const source = props.seed ?? props.name ?? ''
  let hash = 0
  for (const char of source) hash = (hash * 31 + char.codePointAt(0)!) % 1_000_003
  return PALETTE[hash % PALETTE.length]
})
</script>

<template>
  <span
    class="avatar"
    :class="[`v-${variant}`, sizeClass]"
    :style="{ background: color, width: `${size}px`, height: `${size}px` }"
    :title="label"
    :aria-label="label"
    data-testid="user-avatar"
    >{{ initials
    }}<img
      v-if="src && !broken"
      class="picture"
      :src="src"
      alt=""
      data-testid="user-avatar-picture"
      @error="broken = true"
    /><span v-if="variant === 'packer'" class="tick" aria-hidden="true">✓</span></span
  >
</template>

<style scoped>
.avatar {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  border-radius: 50%;
  color: var(--ct-on-accent);
  font-weight: var(--jp-weight-bold);
  letter-spacing: var(--jp-tracking-tight);
}

.s-sm {
  font-size: var(--jp-text-3xs);
}

.s-lg {
  font-size: var(--jp-text-lg);
}

/* Over the initials rather than instead of them: a picture that is still
   loading, or never arrives, leaves the letters showing. */
.picture {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border-radius: 50%;
  object-fit: cover;
}

/* The ring is what carries the meaning, so it sits outside the circle
   rather than eating into it — at 24px an inset border loses the letters. */
.v-assignee {
  box-shadow: 0 0 0 2px var(--ct-glacier);
}

.v-packer {
  box-shadow: 0 0 0 2px var(--ct-pine);
}

.tick {
  position: absolute;
  right: -3px;
  bottom: -3px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: var(--ct-pine);
  color: var(--ct-on-accent);
  font-size: var(--jp-text-3xs);
  line-height: 1;
}
</style>
