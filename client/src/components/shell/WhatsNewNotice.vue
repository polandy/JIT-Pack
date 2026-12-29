<script setup lang="ts">
/**
 * G-25: once after an update, a quiet line in the flow under a tab root's name, and the list behind it — a sheet, or
 * the frame's pane from the G-9 breakpoint.
 *
 * Whether the line stands is decided on arrival at a screen and holds until it is left, so it never pushes in under a
 * finger and never pulls the page up when it is answered: what goes is its content, the slot stays.
 */
import { IonIcon } from '@ionic/vue'
import { closeOutline, sparklesOutline } from 'ionicons/icons'
import {
  computed,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  shallowRef,
  useTemplateRef,
  watch,
} from 'vue'
import { useRoute } from 'vue-router'

import SheetModal from '@/components/global/SheetModal.vue'
import { useDesktopLayout } from '@/composables/shared/useDesktopLayout'
import { isUnclaimedKey } from '@/composables/useSlashKey'
import {
  headingOf,
  pointsOf,
  shortVersion,
  type WhatsNew,
  type WhatsNewNews,
} from '@/composables/whatsNew'
import type { WhatsNewSection } from '@/domain/whatsNew'
import { t } from '@/i18n'
import { PANEL_HOST_SELECTOR } from '@/lib/frameSlots'
import { NAV_ANCHORS, isAnchorActive } from '@/router/anchors'
import WhatsNewSheet from './WhatsNewSheet.vue'

const props = defineProps<{
  whatsNew: WhatsNew
  /** Nothing with a lasting condition to report speaks: no banner of the frame is up. */
  quiet: boolean
  /** The start animation still covers the app (G-22). */
  covered: boolean
}>()

const emit = defineEmits<{
  /** What held the focus is gone; it belongs on the screen's name. */
  focusHead: []
}>()

const route = useRoute()
const isDesktop = useDesktopLayout()

/** The news this screen opened with; null where the line has no slot. */
const held = shallowRef<WhatsNewNews | null>(null)
const shown = computed(
  () => held.value !== null && props.whatsNew.news.value !== null && props.quiet,
)

const heading = computed(() => {
  if (!held.value) return ''
  const { sections, since } = held.value
  return sections.length > 1
    ? t('whatsNew.noticeSince', { version: shortVersion(since) })
    : t('whatsNew.notice', { version: shortVersion(sections[0]!.version) })
})
const note = computed(() => {
  if (!held.value) return ''
  const { sections } = held.value
  if (sections.length > 1) return t('whatsNew.noticeCount', { n: sections.length })
  const point = pointsOf(sections[0]!)[0]
  return point ? headingOf(point) : ''
})

/** Long enough for a screen reader to have taken note of the empty region it is then told about. */
const ANNOUNCE_AFTER_MS = 200

const announced = ref(false)
/** Off once the line was spoken and went: where it stands again, it is read in place and not announced twice. */
const live = ref<'polite' | 'off'>('polite')
/** The line's words for a screen reader. The region stands empty first, as only a change in it is spoken. */
const spoken = computed(() =>
  announced.value && shown.value ? `${heading.value}. ${note.value}` : '',
)
let announceTimer: ReturnType<typeof setTimeout> | undefined
function announce(): void {
  clearTimeout(announceTimer)
  if (announced.value) {
    if (!shown.value) live.value = 'off'
  } else if (shown.value && !props.covered) {
    announceTimer = setTimeout(() => (announced.value = true), ANNOUNCE_AFTER_MS)
  }
}

const isOpen = ref(false)
/** The sheet is mounted by its first opening, so a start carries no modal nobody asked for. */
const everOpened = ref(false)
const full = ref(false)
const sections = shallowRef<WhatsNewSection[]>([])
const since = ref<string | null>(null)
const sheet = useTemplateRef('sheet')
let opener: HTMLElement | null = null
let returnsFocus = false

const pointCount = (list: WhatsNewSection[]) =>
  list.reduce((sum, section) => sum + pointsOf(section).length, 0)
const more = computed(
  () => !full.value && pointCount(props.whatsNew.history) > pointCount(sections.value),
)

function present(): void {
  returnsFocus = true
  everOpened.value = true
  isOpen.value = true
}

function openNews(): void {
  if (!held.value) return
  full.value = false
  sections.value = held.value.sections
  since.value = held.value.sections.length > 1 ? held.value.since : null
  // The button that opened it goes with the line.
  opener = null
  props.whatsNew.answer()
  present()
}

function showAll(): void {
  full.value = true
  sections.value = props.whatsNew.history
  since.value = null
}

/** The button that asked for the rest is gone with its answer, so the list starts again from its title. */
async function expand(): Promise<void> {
  showAll()
  await nextTick()
  sheet.value?.focus()
}

/** The list behind the version number, opened from `from`; it answers the notice too. */
function openAll(from: HTMLElement): void {
  showAll()
  opener = from
  props.whatsNew.answer()
  present()
}
defineExpose({ openAll })

function returnFocus(): void {
  if (!returnsFocus) return
  returnsFocus = false
  // An Ionic item takes no focus itself; the button in its shadow does.
  const target = opener?.shadowRoot?.querySelector('button') ?? opener
  if (target?.isConnected) target.focus()
  else emit('focusHead')
}

async function close(): Promise<void> {
  isOpen.value = false
  // The sheet returns the focus once it has gone (`onDismiss`); the pane has no such moment.
  if (!isDesktop.value) return
  await nextTick()
  returnFocus()
}

async function onDismiss(): Promise<void> {
  isOpen.value = false
  // Ionic reports the dismissal just before it lets go of the focus.
  await nextTick()
  returnFocus()
}

function dismiss(): void {
  props.whatsNew.answer()
  emit('focusHead')
}

// The pane's half of the focus going in; the sheet's waits for its own arrival.
watch(sheet, (body) => {
  if (isDesktop.value) body?.focus()
})

function onKeydown(event: KeyboardEvent): void {
  // A key under the start animation only ends that (G-22).
  if (event.key !== 'Escape' || props.covered || !isUnclaimedKey(event)) return
  if (isOpen.value) void close()
  else if (shown.value) dismiss()
}
onMounted(() => window.addEventListener('keydown', onKeydown))
onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
  clearTimeout(announceTimer)
})

watch(
  () => route.path,
  (path) => {
    returnsFocus = false
    isOpen.value = false
    props.whatsNew.judge()
    const standsHere = props.quiet && NAV_ANCHORS.some((anchor) => isAnchorActive(path, anchor))
    held.value = standsHere ? props.whatsNew.news.value : null
  },
  { immediate: true },
)
onMounted(announce)
watch([shown, () => props.covered], announce, { flush: 'post' })
</script>

<template>
  <span class="spoken" :aria-live="live" data-testid="whats-new-spoken">{{ spoken }}</span>
  <section
    v-if="held"
    class="whats-new"
    :class="{ shown }"
    :inert="!shown"
    :aria-label="t('whatsNew.title')"
    data-testid="whats-new-notice"
  >
    <IonIcon class="spark" :icon="sparklesOutline" aria-hidden="true" />
    <span class="text" aria-hidden="true">
      <strong>{{ heading }}</strong>
      <span class="note">{{ note }}</span>
    </span>
    <button type="button" class="open jp-hit" data-testid="whats-new-open" @click="openNews">
      {{ t('whatsNew.open') }}
    </button>
    <button
      type="button"
      class="dismiss"
      data-testid="whats-new-dismiss"
      :aria-label="t('whatsNew.dismiss')"
      @click="dismiss"
    >
      <IonIcon :icon="closeOutline" aria-hidden="true" />
    </button>
  </section>

  <SheetModal
    v-if="!isDesktop && everOpened"
    :is-open="isOpen"
    :aria-label="t('whatsNew.title')"
    testid="whats-new-modal"
    @present="sheet?.focus()"
    @dismiss="onDismiss"
  >
    <WhatsNewSheet
      ref="sheet"
      :sections="sections"
      :since="since"
      :full="full"
      :more="more"
      @all="expand"
      @close="close"
    />
  </SheetModal>
  <Teleport v-if="isDesktop && isOpen" defer :to="PANEL_HOST_SELECTOR">
    <aside class="jp-sheet-pane" :aria-label="t('whatsNew.title')" data-testid="whats-new-panel">
      <WhatsNewSheet
        ref="sheet"
        :sections="sections"
        :since="since"
        :full="full"
        :more="more"
        @all="expand"
        @close="close"
      />
    </aside>
  </Teleport>
</template>

<style scoped>
.whats-new {
  position: relative;
  display: flex;
  visibility: hidden;
  flex: none;
  align-items: center;
  gap: 10px;
  margin: 0 16px 12px;
  padding: 10px 6px 10px 12px;
  border: 1px solid color-mix(in srgb, var(--jp-action) 34%, transparent);
  border-radius: var(--jp-r-md);
  background: color-mix(in srgb, var(--jp-action) 14%, var(--jp-surface-page));
  opacity: 0;
  transition:
    opacity 180ms ease-out,
    visibility 0s 180ms;
}

/* The wide head (ADR-114) ends at its last line, without the phone head's own gap. */
@media (min-width: 1200px) {
  .whats-new {
    margin-top: 14px;
  }
}

.whats-new.shown {
  visibility: visible;
  opacity: 1;
  transition: none;
}

@media (prefers-reduced-motion: reduce) {
  .whats-new {
    transition: none;
  }
}

.spark {
  flex: none;
  color: var(--jp-action);
  font-size: var(--jp-icon-sm);
}

.spoken {
  position: absolute;
  overflow: hidden;
  width: 1px;
  height: 1px;
  clip-path: inset(50%);
  white-space: nowrap;
}

.text {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  overflow-wrap: anywhere;
}

.text strong {
  font-size: var(--jp-text-sm);
  font-weight: var(--jp-weight-semibold);
}

.note {
  color: var(--ct-subtext0);
  font-size: var(--jp-text-xs);
}

.open {
  flex: none;
  min-height: 36px;
  padding: 7px 14px;
  border: none;
  border-radius: var(--jp-r-pill);
  background: var(--jp-action);
  color: var(--ct-base);
  font: inherit;
  font-size: var(--jp-text-sm);
  font-weight: var(--jp-weight-semibold);
  cursor: pointer;
}

.dismiss {
  display: grid;
  flex: none;
  width: 44px;
  height: 44px;
  margin: -4px 0;
  padding: 0;
  border: none;
  background: none;
  color: var(--ct-subtext0);
  cursor: pointer;
  place-items: center;
}

.dismiss ion-icon {
  font-size: var(--jp-icon-sm);
}
</style>
