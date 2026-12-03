import { createApp } from 'vue'
import { IonicVue } from '@ionic/vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import router from './router'

/* Ionic core + utility styles */
import '@ionic/vue/css/core.css'
import '@ionic/vue/css/normalize.css'
import '@ionic/vue/css/structure.css'
import '@ionic/vue/css/typography.css'
import '@ionic/vue/css/padding.css'
import '@ionic/vue/css/float-elements.css'
import '@ionic/vue/css/text-alignment.css'
import '@ionic/vue/css/text-transformation.css'
import '@ionic/vue/css/flex-utils.css'
import '@ionic/vue/css/display.css'

/* App-owned theme (Addendum 3.21, ADR-048): Bergluft, dark by default in every
 * mode and independent of the OS preference — deliberately replaces
 * Ionic's prefers-color-scheme palette (FR-21.1). */
import './theme/palette.css'
/* The second table (G-13): the two self-hosted faces, the type scale, and
 * the display-type roles. */
import './theme/typography.css'
/* The third (G-14): radius, elevation and the card they add up to. Loads
 * after the palette because its shadows are cast in the flavour's ink. */
import './theme/surfaces.css'
import { initTheme } from './theme/theme'

/* `useDragToGroup`'s own visual contract (ADR-060) — the dragged clone and
 * the row it left behind look the same wherever the gesture is offered. */
import './composables/shared/dragToGroup.css'

/* `useEdgeFades`' own visual contract (G-13) — a row that scrolls sideways
 * fades and snaps the same wherever it stands. */
import './composables/edgeFades.css'

/* Language (NFR-4.12): English default, German fully supported. Resolved
 * before mount for the same reason as the theme — the first paint should
 * already be in the user's language, not switch under them. */
import { initLocale } from './i18n'
import { initCurrency } from './i18n/currency'
import { initMapTiles } from './composables/shared/mapTiles'
import { initTimetable } from './composables/shared/timetable'
import { initRouting } from './composables/routing'
import { initReminderTime } from './composables/shared/reminderTime'
import { markPresentedActionSheets } from './lib/presented'
import { defaultNowMs } from './lib/clock'
import { defaultErrorSink, installGlobalErrors } from './composables/globalErrors'

/* App shell + push worker (NFR-4.13/NFR-4.6): registered unconditionally at
 * start, not only when push is enabled. Production only — the dev server has
 * no built bundle to precache, and a worker caching Vite's module graph turns
 * every source edit into a stale-cache hunt. */
import { registerAppServiceWorker } from './pwa/register'

initTheme()
const localeReady = initLocale()
// FR-21.9: the last known currency, so an offline start keeps its labels.
// The server's own answer replaces it once App.vue has asked (invariant 5:
// Local Mode never asks, and its amounts stay unit-less).
initCurrency()
initMapTiles()
initTimetable()
initRouting()
initReminderTime()
markPresentedActionSheets()
if (import.meta.env.PROD) registerAppServiceWorker()

const app = createApp(App)
// U5: an error no screen caught is recorded, logged and said out loud rather than lost.
installGlobalErrors(app, defaultErrorSink(defaultNowMs))

/*
 * One mode on every platform (ADR-049). Left to Ionic, the mode follows the
 * user agent: the family's iPhones rendered iOS chrome while every test,
 * baseline and review screenshot rendered Material — two products under one
 * URL, and the design work only ever looked at one of them. `md` is the one
 * the suite has always rendered; the tables below restyle its components.
 */
app.use(IonicVue, { mode: 'md' })
app.use(createPinia())
app.use(router)

Promise.all([router.isReady(), localeReady]).then(() => {
  app.mount('#app')
})
