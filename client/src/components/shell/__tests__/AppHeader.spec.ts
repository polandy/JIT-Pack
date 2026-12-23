// @vitest-environment jsdom
/**
 * G-9's left slot, and the budget its right-hand cluster is held to.
 *
 * The bar does not name the page at all (ADR-050): beside six icons at
 * 390 px a trip name renders as "S…", so the name belongs in the page, at a
 * size a bar cannot give it. What is left here is the left slot's *other*
 * job, the way back, and the cap that keeps the cluster from growing to
 * what makes a title unreadable.
 */
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi, beforeEach } from 'vitest'

import AppHeader from '../AppHeader.vue'
import { setActionsFor, clearActionsFor } from '@/composables/shared/useHeaderActions'
import { setSelectionFor } from '@/composables/shared/useHeaderSelection'
import { enteredFrom } from '@/router/backTarget'
import { PATH } from '@/router/paths'

const M4_PATH = '/trips/trip-1'
const M6_PATH = '/trips/trip-1/shopping'

const route = {
  path: M4_PATH,
  fullPath: M4_PATH,
  meta: { parent: '/tabs/trips' } as Record<string, unknown>,
  params: { tripId: 'trip-1' } as Record<string, string>,
  matched: [{}] as unknown[],
}

/**
 * The gear resolves its own target, so the fake records what it was asked
 * for. Serializing the query is vue-router's job and is not restated here;
 * what this bar owes is *asking* with the origin in hand.
 */
const resolved: { path?: string; query?: Record<string, string> }[] = []
const resolve = (to: string | { path: string; query: Record<string, string> }) => {
  if (typeof to === 'string') return { path: to, fullPath: to }
  resolved.push(to)
  return { fullPath: `${to.path}?from=${to.query.from}` }
}

const pushed: string[] = []

const { navigate, rest } = vi.hoisted(() => ({
  navigate: vi.fn(),
  rest: { pendingRoute: vi.fn(), cancelPendingChange: vi.fn() },
}))

vi.mock('@/router/outletRest', () => rest)

vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ resolve, push: (path: string) => pushed.push(path) }),
}))

/**
 * What the ⋮ was asked to render, and a seam to close it with. The sheet
 * itself is an Ionic overlay and jsdom is not where its DOM is worth
 * asserting; what the bar owes is the *list* — which entries, in which order,
 * under which ids — and that a chosen entry runs only once the sheet is gone.
 * `dismiss` is that moment, in the test's hand rather than on a clock.
 */
interface SheetButton {
  text: string
  htmlAttributes?: Record<string, string>
  role?: string
  handler?: () => void
}

const { sheets } = vi.hoisted(() => ({
  sheets: [] as { buttons: { text: string; handler?: () => void }[]; dismiss: () => void }[],
}))

vi.mock('@ionic/vue', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('@ionic/vue')
  return {
    ...actual,
    useIonRouter: () => ({ navigate }),
    actionSheetController: {
      create: async (opts: { buttons: { text: string; handler?: () => void }[] }) => {
        let dismiss = () => {}
        const gone = new Promise<void>((resolve) => (dismiss = resolve))
        sheets.push({ buttons: opts.buttons, dismiss })
        return { present: async () => {}, onDidDismiss: () => gone }
      },
    },
  }
})

function mountHeader(
  extra: {
    syncUpdateReady?: boolean
    syncLocal?: boolean
    pageGone?: boolean
    syncState?: 'local' | 'syncing' | 'unsaved'
  } = {},
) {
  return mount(AppHeader, {
    props: { syncState: 'synced' as const, syncPendingCount: 0, syncLabel: 'Synced', ...extra },
  })
}

beforeEach(() => {
  route.path = M4_PATH
  route.fullPath = M4_PATH
  route.meta = { parent: '/tabs/trips' }
  route.params = { tripId: 'trip-1' }
  route.matched = [{}]
  resolved.length = 0
  sheets.length = 0
  pushed.length = 0
  navigate.mockReset()
  rest.pendingRoute.mockReset().mockReturnValue(null)
  rest.cancelPendingChange.mockReset()
})

describe('AppHeader — back while a page change is on its way (G-9)', () => {
  const tapBack = () => mountHeader().get('[data-testid="header-back"]').trigger('click')

  it('goes back from the page on screen when none is', async () => {
    await tapBack()
    expect(navigate).toHaveBeenCalledWith('/tabs/trips', 'back', 'replace')
  })

  it('stays when the change on its way came from this very page', async () => {
    rest.pendingRoute.mockReturnValue({ path: M6_PATH, meta: { parent: M4_PATH }, params: {} })
    await tapBack()
    expect(rest.cancelPendingChange).toHaveBeenCalledOnce()
    expect(navigate).not.toHaveBeenCalled()
  })

  it('goes to the parent of the page on its way, not of the one on screen', async () => {
    rest.pendingRoute.mockReturnValue({
      path: '/items/i1',
      meta: { parent: PATH.items },
      params: {},
    })
    await tapBack()
    expect(navigate).toHaveBeenCalledExactlyOnceWith(PATH.items, 'back', 'replace')
  })
})

describe('AppHeader — the left slot (G-9)', () => {
  it('names no page: the way back is the whole left slot on a drill-down', () => {
    route.path = M6_PATH

    const wrapper = mountHeader()

    // The positive half: the bar did render its left slot, so the absent
    // title is a decision rather than a header that failed to mount.
    expect(wrapper.find('[data-testid="header-back"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="header-title"]').exists()).toBe(false)
  })

  it('shows the logo instead on a tab root', () => {
    route.path = '/tabs/trips'
    route.meta = {}

    const wrapper = mountHeader()

    expect(wrapper.find('[data-testid="header-logo"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="header-back"]').exists()).toBe(false)
  })

  it("names no build beside the wordmark — the build is M17's (G-9, UX-21)", () => {
    route.path = '/tabs/trips'
    route.meta = {}

    const wrapper = mountHeader()

    // The logo is the wordmark and nothing after it, and the build string is
    // nowhere in the bar.
    expect(wrapper.get('[data-testid="header-logo"]').text()).toBe('JIT·Pack')
    expect(wrapper.text()).not.toContain(__APP_VERSION__)
  })
})

/**
 * G-12's overflow (UX-13): six glyphs plus the gear on M4 are more than the
 * bar holds, so a page can mark an action as belonging behind the
 * ⋮ rather than beside the others. What is pinned here is that the bar
 * decides *nothing* on its own — an unmarked action is always a glyph, and
 * the ⋮ exists only when something asked for it.
 */
describe('AppHeader — the gear (G-1, ADR-012)', () => {
  /*
   * The gear carries the origin itself so the router's stamping guard finds
   * nothing to rewrite. A guard that redirects aborts the navigation Ionic's
   * `router-link` has already staged as a forward push and issues a second
   * one; Ionic keeps the staged params, and from two pages deep the outlet
   * then hides the wrong page — M17 over a still-live packing list.
   */
  it('points at settings with the screen it was pressed on already recorded', () => {
    route.fullPath = `${M4_PATH}?item=item-1`

    const wrapper = mountHeader()

    expect(resolved).toContainEqual({
      path: PATH.settings,
      query: enteredFrom(`${M4_PATH}?item=item-1`),
    })
    expect(wrapper.find('[data-testid="header-settings"]').html()).toContain('from=')
  })

  /*
   * The guard's own rule: a path that matched no route is not an origin,
   * because `‹` would carry the user to a URL that renders nothing.
   */
  it('records no origin when the current path matched no route', () => {
    route.path = '/typo'
    route.fullPath = '/typo'
    route.matched = []

    const wrapper = mountHeader()

    expect(resolved).toEqual([])
    expect(wrapper.find('[data-testid="header-settings"]').html()).not.toContain('from=')
  })

  it('offers no gear on settings itself, so nothing resolves a self-link', () => {
    route.path = PATH.settings
    route.fullPath = PATH.settings

    const wrapper = mountHeader()

    expect(wrapper.find('[data-testid="header-settings"]').exists()).toBe(false)
  })
})

describe('AppHeader — the G-12 overflow', () => {
  const action = (id: string, overflow?: boolean) => ({
    id,
    icon: 'x',
    label: id,
    onClick: vi.fn(),
    ...(overflow ? { overflow: true } : {}),
  })

  beforeEach(() => clearActionsFor(M4_PATH))

  it('renders a marked action behind one ⋮ instead of beside the others', () => {
    setActionsFor(M4_PATH, [action('m4-search'), action('m4-edit', true), action('m4-start', true)])

    const wrapper = mountHeader()

    expect(wrapper.find('[data-testid="m4-search"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="m4-edit"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="m4-start"]').exists()).toBe(false)
    // One ⋮ for the two of them, not one each.
    expect(wrapper.findAll('[data-testid="header-overflow"]')).toHaveLength(1)
  })

  /**
   * ADR-050's budget. M4 stood at seven glyphs, each of which had arrived
   * one at a time because nothing said what full looked like. The fourth
   * glyph is not dropped — it becomes a word in the menu, which is the one
   * outcome a page cannot get wrong by forgetting.
   */
  it('gives the fourth glyph to the ⋮ rather than to the bar', () => {
    setActionsFor(M4_PATH, [
      action('m4-search'),
      action('m4-filter'),
      action('m4-fold-all'),
      action('m4-nav-shopping'),
    ])

    const wrapper = mountHeader()

    expect(wrapper.find('[data-testid="m4-fold-all"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="m4-nav-shopping"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="header-overflow"]').exists()).toBe(true)
  })

  /*
   * ADR-050: a tab root carries search and the ⋮, nothing else
   * (UX-05). The second glyph is not dropped — it becomes a word, as the
   * fourth does on a drill-down.
   */
  it('gives a tab root one glyph and the ⋮, whatever the page registered', () => {
    route.path = PATH.trips
    route.fullPath = PATH.trips
    route.meta = {}
    route.params = {}
    setActionsFor(PATH.trips, [action('search'), action('m2-import'), action('m2-other')])

    const wrapper = mountHeader()

    expect(wrapper.find('[data-testid="header-logo"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="search"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="m2-import"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="m2-other"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="header-overflow"]').exists()).toBe(true)
    clearActionsFor(PATH.trips)
  })

  it('offers no ⋮ when no action asked for one', () => {
    setActionsFor(M4_PATH, [action('m4-search'), action('m4-filter')])

    const wrapper = mountHeader()

    // The positive half: the bar did render its cluster.
    expect(wrapper.find('[data-testid="m4-filter"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="header-overflow"]').exists()).toBe(false)
  })

  it('offers nothing of a page that is not there, while the way back and the frame stay (G-24)', () => {
    route.meta = { parent: '/tabs/trips', tripView: 'packing' }
    setActionsFor(M4_PATH, [action('m4-search'), action('m4-edit', true)])

    const wrapper = mountHeader({ pageGone: true })

    expect(wrapper.find('[data-testid="header-back"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="m4-search"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="header-overflow"]').exists()).toBe(false)
  })
})

/**
 * ADR-111: the switcher under the page's name keeps the two
 * views a trip is worked in, and the bar's ⋮ carries the rest — on every one
 * of the trip's four screens, filled by the frame from the route table.
 *
 * The half no screen test can see is that this happens **without the screen
 * asking**: a page that registers nothing still offers the views, which is
 * the property that makes forgetting impossible (ADR-111 driver 3).
 */
describe('AppHeader — the trip views the switcher does not show', () => {
  const action = (id: string, overflow?: boolean) => ({
    id,
    icon: 'x',
    label: id,
    onClick: vi.fn(),
    ...(overflow ? { overflow: true } : {}),
  })

  /** Open the ⋮ and return what it was asked to render, plus its dismissal. */
  async function openMenu(
    wrapper: ReturnType<typeof mountHeader>,
  ): Promise<{ buttons: SheetButton[]; dismiss: () => void }> {
    await wrapper.get('[data-testid="header-overflow"]').trigger('click')
    await flushPromises()
    const [sheet] = sheets
    // Thrown rather than asserted: everything below reads the list, and an
    // empty one would fail as "expected [] to equal […]", which says nothing.
    if (!sheet) throw new Error('the ⋮ opened no action sheet')
    return { buttons: sheet.buttons as SheetButton[], dismiss: sheet.dismiss }
  }

  beforeEach(() => clearActionsFor(M4_PATH))

  it('offers them although the screen registered no action at all', async () => {
    route.meta = { parent: '/tabs/trips', tripView: 'packing' }

    const { buttons } = await openMenu(mountHeader())

    expect(buttons.map((b) => b.text)).toEqual(['Luggage', 'Analytics', 'Settings', 'Cancel'])
  })

  /*
   * Where you can go, then what you can do: the two destinations head the
   * sheet and the page's own once-per-trip actions follow. Read against the
   * screen, "Finish trip" between the luggage and the analytics would be a
   * lifecycle step offered inside a list of places.
   */
  it('puts the destinations ahead of what the page does to the trip', async () => {
    route.meta = { parent: '/tabs/trips', tripView: 'packing' }
    setActionsFor(M4_PATH, [action('m4-search'), action('m4-close-packing', true)])

    const { buttons } = await openMenu(mountHeader())

    expect(buttons.map((b) => b.htmlAttributes?.['data-testid'])).toEqual([
      'trip-view-luggage',
      'trip-view-analytics',
      'm4-close-packing',
      'header-settings',
      undefined, // Cancel, which carries no id
    ])
  })

  /*
   * The complement of the switcher, not a fixed pair: on the luggage the row
   * shows *Gepäck* as the current pill, so offering it here too would be the
   * same destination twice — once marked "you are here".
   */
  it('leaves out the view being looked at, which the row is already showing', async () => {
    route.path = '/trips/trip-1/containers'
    route.meta = { parent: M4_PATH, tripView: 'luggage' }

    const { buttons } = await openMenu(mountHeader())

    expect(buttons.map((b) => b.text)).toEqual(['Analytics', 'Settings', 'Cancel'])
  })

  it('goes there when the entry is chosen, once the sheet is gone', async () => {
    route.meta = { parent: '/tabs/trips', tripView: 'packing' }

    const { buttons, dismiss } = await openMenu(mountHeader())
    buttons.find((b) => b.htmlAttributes?.['data-testid'] === 'trip-view-luggage')?.handler?.()

    // The entry's handler only records the choice: while an overlay is up
    // Ionic marks the outlet `aria-hidden` and clears it on dismissal, so a
    // navigation made from inside the handler leaves that flag behind. The
    // absence before the dismissal is the half that says so.
    await flushPromises()
    expect(pushed).toEqual([])

    dismiss()
    await flushPromises()
    expect(pushed).toEqual(['/trips/trip-1/containers'])
  })

  // A ⋮ acts on its own context: the luggage and the
  // analytics are the packing list's, and the pill row reaches packing.
  it('offers none of packing’s views on the shopping list or the tasks', () => {
    for (const [path, tripView] of [
      [M6_PATH, 'shopping'],
      ['/trips/trip-1/tasks', 'tasks'],
    ]) {
      route.path = path!
      route.meta = { parent: M4_PATH, tripView }

      const wrapper = mountHeader()

      expect(wrapper.find('[data-testid="header-back"]').exists()).toBe(true)
      expect(wrapper.find('[data-testid="header-overflow"]').exists()).toBe(false)
    }
  })

  it('offers none of this outside a trip, where there is no view to leave', () => {
    route.path = PATH.items
    route.meta = {}
    route.params = {}

    const wrapper = mountHeader()

    // The positive half: the bar rendered, it simply has no ⋮ to show.
    expect(wrapper.find('[data-testid="header-settings"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="header-overflow"]').exists()).toBe(false)
  })
})

// ADR-111: inside a trip the gear leaves the trip, so where the bar has a ⋮ it is the ⋮'s last word.
describe('AppHeader — the gear inside a trip', () => {
  beforeEach(() => clearActionsFor(M4_PATH))

  it('moves into the ⋮ on a trip screen that has one, and leaves the bar', async () => {
    route.meta = { parent: '/tabs/trips', tripView: 'packing' }
    route.fullPath = `${M4_PATH}?item=item-1`

    const wrapper = mountHeader()
    expect(wrapper.find('[data-testid="header-settings"]').exists()).toBe(false)

    await wrapper.get('[data-testid="header-overflow"]').trigger('click')
    await flushPromises()
    const [sheet] = sheets
    const gear = (sheet!.buttons as SheetButton[]).find(
      (b) => b.htmlAttributes?.['data-testid'] === 'header-settings',
    )
    gear?.handler?.()
    sheet!.dismiss()
    await flushPromises()
    expect(pushed).toEqual([`${PATH.settings}?from=${enteredFrom(route.fullPath).from}`])
  })

  it('stays on the bar of a trip screen without a ⋮', () => {
    route.path = M6_PATH
    route.meta = { parent: M4_PATH, tripView: 'shopping' }

    const wrapper = mountHeader()

    expect(wrapper.find('[data-testid="header-settings"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="header-overflow"]').exists()).toBe(false)
  })
})

// ADR-111: Local Mode's plain state is said once, on the trip list, not as a glyph in every bar.
describe('AppHeader — the sync glyph in Local Mode (G-2)', () => {
  const display = (extra: Parameters<typeof mountHeader>[0]) =>
    mountHeader(extra).get<HTMLElement>('[data-testid="sync-indicator"]').element.style.display

  it('shows no glyph while all it would say is "on this device"', () => {
    expect(display({ syncLocal: true, syncState: 'local' })).toBe('none')
  })

  // A write's moment of "syncing" would otherwise pop the glyph in and push the bar's controls aside.
  it('shows none while a write is still open either', () => {
    expect(display({ syncLocal: true, syncState: 'syncing' })).toBe('none')
    expect(display({ syncState: 'syncing' })).toBe('')
  })

  it('shows it while a new version waits, or while a change could not be kept', () => {
    expect(display({ syncLocal: true, syncState: 'local', syncUpdateReady: true })).toBe('')
    expect(display({ syncLocal: true, syncState: 'unsaved' })).toBe('')
  })
})

describe('AppHeader — the G-2 waiting-update dot (NFR-4.13)', () => {
  it('marks the sync glyph while a new version waits', () => {
    const wrapper = mountHeader({ syncUpdateReady: true })

    expect(wrapper.find('[data-testid="sync-indicator-update"]').exists()).toBe(true)
  })

  it('shows no mark while nothing waits — the glyph itself is the positive signal', () => {
    const wrapper = mountHeader()

    expect(wrapper.find('[data-testid="sync-indicator"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="sync-indicator-update"]').exists()).toBe(false)
  })
})

describe('AppHeader — a selection wears the bar (G-20)', () => {
  const onExit = vi.fn()
  const onAll = vi.fn()

  beforeEach(() => {
    route.path = M6_PATH
    route.meta = { parent: M4_PATH, tripView: 'shopping' }
    onExit.mockReset()
    onAll.mockReset()
    setActionsFor(M6_PATH, [{ id: 'm6-select', icon: 'x', label: 'Select', onClick: vi.fn() }])
  })

  it('is the ordinary bar while the page is not selecting', () => {
    setSelectionFor(M6_PATH, null)

    const wrapper = mountHeader()

    expect(wrapper.find('[data-testid="header-back"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="m6-selbar"]').exists()).toBe(false)
  })

  it('says how many, offers „Alle N" and the way out — and nothing of the page’s', async () => {
    setSelectionFor(M6_PATH, { count: 2, total: 5, testid: 'm6', onExit, onAll })

    const wrapper = mountHeader()

    expect(wrapper.get('[data-testid="m6-select-count"]').text()).toBe('2 selected')
    expect(wrapper.get('[data-testid="m6-select-all"]').text()).toBe('All 5')
    // Every control that would leave or change the screen under a half-made
    // batch gives way; the sync glyph is G-2's and stays.
    for (const gone of ['header-back', 'm6-select', 'header-overflow', 'header-settings']) {
      expect(wrapper.find(`[data-testid="${gone}"]`).exists()).toBe(false)
    }
    expect(wrapper.findComponent({ name: 'SyncIndicator' }).exists()).toBe(true)

    await wrapper.get('[data-testid="m6-select-all"]').trigger('click')
    await wrapper.get('[data-testid="m6-select-exit"]').trigger('click')
    expect(onAll).toHaveBeenCalledOnce()
    expect(onExit).toHaveBeenCalledOnce()
  })

  it('says nothing is chosen, rather than „0 selected"', () => {
    setSelectionFor(M6_PATH, { count: 0, total: 5, testid: 'm6', onExit, onAll })

    expect(mountHeader().get('[data-testid="m6-select-count"]').text()).toBe('Nothing selected')
  })

  it('belongs to the page that registered it: another screen keeps its own bar', () => {
    setSelectionFor(M6_PATH, { count: 1, total: 5, testid: 'm6', onExit, onAll })
    route.path = M4_PATH
    route.meta = { parent: '/tabs/trips', tripView: 'packing' }

    const wrapper = mountHeader()

    expect(wrapper.find('[data-testid="m6-selbar"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="header-back"]').exists()).toBe(true)
  })
})
