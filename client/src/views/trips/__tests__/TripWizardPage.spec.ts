// @vitest-environment jsdom
/**
 * M3 step 3 — the composition half (§3.27): the two scopes are separate
 * sections (FR-27.6), the preview names every merge with the groups that
 * caused it (FR-27.2), and it states how many preparation tasks the trip
 * will inherit (FR-27.7).
 *
 * A component test rather than e2e: the assertions are about what the
 * preview *says* about a composition, which needs a seeded master
 * partition with groups and includes. The e2e unit covers reaching and
 * completing the wizard.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { setActivePinia, createPinia } from 'pinia'

import TripWizardPage from '../TripWizardPage.vue'
import { passedTo } from '@/__tests__/ionInput'
import DateRangeField from '@/components/global/DateRangeField.vue'
import { useMasterStore } from '@/stores/masterStore'
import { useTripStore } from '@/stores/tripStore'
import { TABLE } from '@/api/tables'
import { ORCHESTRATOR } from '@/composables/shared/useOrchestrator'
import { defaultTravelers } from '@/composables/useDefaultTravelers'

vi.mock('@/composables/shared/useHeaderTitle', () => ({ setHeaderTitle: vi.fn() }))
/** Step 2's sharing block exists only for an OIDC session (G-8), so it is a switch. */
let collaborative = false
vi.mock('@/mode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/mode')>()),
  hasCollaborativeSession: () => collaborative,
}))
vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {} }),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}))

/** The wizard's clock, pinned: the year it preselects is the one this sets. */
const NOW = new Date('2026-07-10T12:00:00').getTime()

const orchestratorFake = {
  now: () => NOW,
  tripCreation: {
    // Typed on its parameter so a test can read the draft back: an untyped
    // vi.fn() records a zero-length argument tuple.
    createTripFromWizard: vi.fn((_draft: { sourceTemplateIds?: string[] }) => 'trip-1'),
  },
  /** Which trip partitions this device has pulled (ADR-033). */
  loadedTrips: new Set<string>(),
  tripDataLoaded: vi.fn((tripId: string) => orchestratorFake.loadedTrips.has(tripId)),
  ensureTripData: vi.fn(() => Promise.resolve()),
}

function template(id: string, name: string, kind: 'template' | 'group') {
  useMasterStore().applyChange({
    seq: 0,
    table: 'templates',
    id,
    deleted: false,
    row: { owner_id: 'me', name, kind },
  })
}

function item(id: string, name: string) {
  useMasterStore().applyChange({ seq: 0, table: 'items', id, deleted: false, row: { name } })
}

function position(id: string, templateId: string, itemId: string) {
  useMasterStore().applyChange({
    seq: 0,
    table: 'template_items',
    id,
    deleted: false,
    row: {
      template_id: templateId,
      item_id: itemId,
      quantity: 1,
      assignment: 'trip_global',
      dedup: 'max',
      default_mode: 'pack',
      late_packer: 0,
    },
  })
}

function includes(id: string, templateId: string, includedTemplateId: string) {
  useMasterStore().applyChange({
    seq: 0,
    table: 'template_includes',
    id,
    deleted: false,
    row: { template_id: templateId, included_template_id: includedTemplateId },
  })
}

function dependency(
  id: string,
  companionId: string,
  mainId: string,
  mode: 'required' | 'suggested',
) {
  useMasterStore().applyChange({
    seq: 0,
    table: 'item_dependencies',
    id,
    deleted: false,
    row: { item_id: companionId, depends_on_item_id: mainId, mode, quantity: 1 },
  })
}

function positionTask(id: string, templateItemId: string, task: string) {
  useMasterStore().applyChange({
    seq: 0,
    table: 'template_item_tasks',
    id,
    deleted: false,
    row: { template_item_id: templateItemId, task },
  })
}

/**
 * The scenario: a Ferien-Vorlage over two photography groups that
 * share the camera, one of which asks for a battery charge before leaving.
 */
function seedComposition() {
  template('v1', 'Sommerferien', 'template')
  template('g1', 'Makro Fotografie', 'group')
  template('g2', 'Wildlife Fotografie', 'group')
  item('cam', 'Kamera')
  item('macro', 'Makro-Objektiv')
  item('tele', 'Teleobjektiv')
  position('p1', 'g1', 'cam')
  position('p2', 'g1', 'macro')
  position('p3', 'g2', 'cam')
  position('p4', 'g2', 'tele')
  includes('inc1', 'v1', 'g1')
  includes('inc2', 'v1', 'g2')
  positionTask('tk1', 'p1', 'Akkus laden')
}

/** Mount and walk to step 3 the way a user does — name, Next, Next. */
async function mountAtStepThree() {
  const wrapper = mount(TripWizardPage, {
    global: { provide: { [ORCHESTRATOR]: orchestratorFake } },
  })
  await wrapper.get('[data-testid="wizard-name"]').trigger('ionInput', {
    detail: { value: 'Fototour' },
  })
  await wrapper.get('[data-testid="wizard-next"]').trigger('click')
  await wrapper.get('[data-testid="wizard-next"]').trigger('click')
  expect(wrapper.find('[data-testid="wizard-step-3"]').exists()).toBe(true)
  return wrapper
}

async function pick(wrapper: Awaited<ReturnType<typeof mountAtStepThree>>, templateId: string) {
  await wrapper
    .get(`[data-testid="wizard-pick-${templateId}"]`)
    .trigger('ionChange', { detail: { checked: true } })
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  orchestratorFake.loadedTrips = new Set<string>()
  collaborative = false
  localStorage.clear()
})

/**
 * Pick a template on step 3, then walk to step 4 where its rows are reviewed.
 * A traveler is added on the way: without one, a per-person position fans out
 * over nobody and produces no row at all.
 */
async function mountAtStepFour(templateId = 'v1') {
  const wrapper = mount(TripWizardPage, {
    global: { provide: { [ORCHESTRATOR]: orchestratorFake } },
  })
  await wrapper.get('[data-testid="wizard-name"]').trigger('ionInput', {
    detail: { value: 'Fototour' },
  })
  await wrapper.get('[data-testid="wizard-next"]').trigger('click')
  await wrapper.get('[data-testid="wizard-add-traveler"]').trigger('click')
  const travelerFields = wrapper.findAll('[data-testid="wizard-traveler-name"]')
  await travelerFields[travelerFields.length - 1]!.trigger('ionInput', {
    detail: { value: 'Andy' },
  })
  await wrapper.get('[data-testid="wizard-next"]').trigger('click')
  expect(wrapper.find('[data-testid="wizard-step-3"]').exists()).toBe(true)
  await pick(wrapper, templateId)
  await wrapper.get('[data-testid="wizard-next"]').trigger('click')
  expect(wrapper.find('[data-testid="wizard-step-4"]').exists()).toBe(true)
  return wrapper
}

/**
 * FR-2.6 variant A: the review step reviews — not only the amount: the other
 * decisions are made here too, rather than waiting until the trip exists.
 */
describe('M3 step 4 — deciding before the trip exists (FR-2.6)', () => {
  function seedForReview() {
    seedComposition()
    // A per-person row and a buy-before row, so the marks have something to
    // explain; both come from the Vorlage itself.
    useMasterStore().applyChange({
      seq: 0,
      table: 'template_items',
      id: 'p-jacket',
      deleted: false,
      row: {
        template_id: 'v1',
        item_id: 'jacket',
        quantity: 1,
        assignment: 'per_person',
        dedup: 'max',
        default_mode: 'pack',
        late_packer: 0,
      },
    })
    useMasterStore().applyChange({
      seq: 0,
      table: 'template_items',
      id: 'p-cream',
      deleted: false,
      row: {
        template_id: 'v1',
        item_id: 'cream',
        quantity: 1,
        assignment: 'trip_global',
        dedup: 'max',
        default_mode: 'buy_before',
        late_packer: 0,
      },
    })
    item('jacket', 'Regenjacke')
    item('cream', 'Sonnencreme')
  }

  const rowFor = (wrapper: Awaited<ReturnType<typeof mountAtStepFour>>, name: string) =>
    wrapper.findAll('[data-testid="wizard-review-row"]').find((n) => n.text().includes(name))!

  it('drops a row as consciously skipped, not as a missing row (FR-5.5)', async () => {
    seedForReview()
    const wrapper = await mountAtStepFour()

    await rowFor(wrapper, 'Kamera').get('[data-testid="wizard-review-drop"]').trigger('click')

    // Still on screen, struck through, and its amount is zero — which is what
    // makes the created row `skipped` rather than absent.
    const row = rowFor(wrapper, 'Kamera')
    expect(row.classes()).toContain('dropped')
    expect(row.get('[data-testid="wizard-review-qty"]').text()).toBe('0')
  })

  it('takes the drop back', async () => {
    seedForReview()
    const wrapper = await mountAtStepFour()

    const drop = rowFor(wrapper, 'Kamera').get('[data-testid="wizard-review-drop"]')
    await drop.trigger('click')
    await rowFor(wrapper, 'Kamera').get('[data-testid="wizard-review-restore"]').trigger('click')

    expect(rowFor(wrapper, 'Kamera').classes()).not.toContain('dropped')
    expect(rowFor(wrapper, 'Kamera').get('[data-testid="wizard-review-qty"]').text()).toBe('1')
  })

  it('counts what is actually coming on the create button', async () => {
    seedForReview()
    const wrapper = await mountAtStepFour()

    const count = (text: string) => Number(text.match(/\d+/)![0])
    const before = count(wrapper.get('[data-testid="wizard-create"]').text())
    await rowFor(wrapper, 'Kamera').get('[data-testid="wizard-review-drop"]').trigger('click')

    // A number that ignores the row you just dropped is worse than no number.
    expect(count(wrapper.get('[data-testid="wizard-create"]').text())).toBe(before - 1)
  })

  it('marks what the row already is, without offering to change it', async () => {
    seedForReview()
    const wrapper = await mountAtStepFour()

    expect(rowFor(wrapper, 'Regenjacke').text()).toMatch(/pro Person|per person/i)
    expect(rowFor(wrapper, 'Sonnencreme').text()).toMatch(/buy before|kaufen/i)

    // Labels, not controls: procurement and assignment have one editor, M5.
    expect(rowFor(wrapper, 'Sonnencreme').findAll('button').length).toBe(1)
  })
})

/**
 * G-16 on the one step e2e cannot reach with a field: a fresh instance has
 * no templates, so E2E-M3-19 ends on an empty step 4 with no quantity input.
 * The seeded harness has rows, so the create half of the pattern is driven
 * here instead.
 */
describe('M3 step 4 — the default action (G-16)', () => {
  it('Enter in a quantity field creates the trip, exactly like the button', async () => {
    seedComposition()
    const wrapper = await mountAtStepFour()

    await wrapper.get('.qty-input').trigger('keydown.enter')

    expect(orchestratorFake.tripCreation.createTripFromWizard).toHaveBeenCalledTimes(1)
  })

  /**
   * G-17: the create is one act, and the screen leaves afterwards — but the
   * leaving is a route change, and the button stays under the finger until
   * it happens. An impatient second tap must not write a second trip, nor
   * the Enter key above without a second tap at all.
   */
  it('writes one trip however often the button is pressed', async () => {
    seedComposition()
    const wrapper = await mountAtStepFour()

    await wrapper.get('[data-testid="wizard-create"]').trigger('click')
    await wrapper.get('[data-testid="wizard-create"]').trigger('click')
    await wrapper.get('.qty-input').trigger('keydown.enter')

    expect(orchestratorFake.tripCreation.createTripFromWizard).toHaveBeenCalledTimes(1)
  })

  it('says so on the button, rather than letting it look ready again', async () => {
    seedComposition()
    const wrapper = await mountAtStepFour()

    await wrapper.get('[data-testid="wizard-create"]').trigger('click')

    const create = wrapper
      .findAllComponents({ name: 'IonButton' })
      .find((button) => button.attributes('data-testid') === 'wizard-create')!

    expect(create.props('disabled')).toBe(true)
  })
})

describe('M3 step 3 — template composition (§3.27)', () => {
  it('splits the two scopes into their own sections (FR-27.6)', async () => {
    seedComposition()

    const wrapper = await mountAtStepThree()

    const vorlagen = wrapper.get('[data-testid="wizard-section-templates"]')
    const gruppen = wrapper.get('[data-testid="wizard-section-groups"]')
    expect(vorlagen.text()).toContain('Sommerferien')
    expect(vorlagen.text()).not.toContain('Makro Fotografie')
    expect(gruppen.text()).toContain('Makro Fotografie')
    expect(gruppen.text()).toContain('Wildlife Fotografie')
    expect(gruppen.text()).not.toContain('Sommerferien')
  })

  it('orders each section by name, not by the order rows arrived in', async () => {
    // Seeded deliberately out of alphabetical order: templateList follows Map
    // insertion, which follows the sync/IndexedDB order and differs per device.
    template('g9', 'Wildlife Fotografie', 'group')
    template('g1', 'Ausrüstung', 'group')
    template('g5', 'Makro Fotografie', 'group')

    const wrapper = await mountAtStepThree()

    const names = wrapper
      .get('[data-testid="wizard-section-groups"]')
      .findAll('ion-item h3')
      .map((n) => n.text())
    expect(names).toEqual(['Ausrüstung', 'Makro Fotografie', 'Wildlife Fotografie'])
  })

  it('counts a Vorlage by what it resolves to, not by its own positions (FR-27.2)', async () => {
    seedComposition()

    const wrapper = await mountAtStepThree()

    // v1 owns no positions; its three items all come from the two groups.
    expect(wrapper.get('[data-testid="wizard-count-v1"]').text()).toContain('3')
  })

  it('previews the items of the groups a picked Vorlage includes', async () => {
    seedComposition()

    const wrapper = await mountAtStepThree()
    await pick(wrapper, 'v1')

    expect(wrapper.get('[data-testid="wizard-item-count"]').text()).toContain('3')
  })

  it('names every merge and the groups that caused it (FR-27.2)', async () => {
    seedComposition()

    const wrapper = await mountAtStepThree()
    await pick(wrapper, 'v1')

    const merges = wrapper.get('[data-testid="wizard-merges"]').text()
    expect(merges).toContain('Kamera')
    expect(merges).toContain('Makro Fotografie')
    expect(merges).toContain('Wildlife Fotografie')
  })

  it('reports the preparation tasks the trip inherits (FR-27.7)', async () => {
    seedComposition()

    const wrapper = await mountAtStepThree()
    await pick(wrapper, 'v1')

    expect(wrapper.get('[data-testid="wizard-task-count"]').text()).toContain('1')
  })

  it('says nothing about tasks when no picked position carries one', async () => {
    seedComposition()

    const wrapper = await mountAtStepThree()
    await pick(wrapper, 'g2')

    expect(wrapper.find('[data-testid="wizard-task-count"]').exists()).toBe(false)
  })

  it('marks a group a picked Vorlage already brings, instead of offering it twice', async () => {
    seedComposition()

    const wrapper = await mountAtStepThree()
    await pick(wrapper, 'v1')

    // Both groups hang off v1, so both rows say where they came from.
    expect(wrapper.get('[data-testid="wizard-included-g1"]').text()).toContain('Sommerferien')
    expect(wrapper.get('[data-testid="wizard-included-g2"]').text()).toContain('Sommerferien')
  })

  it('names the first items on the row itself, and counts the rest (FR-27.12 · C)', async () => {
    seedComposition()
    // A fourth item pushes the group past what a row can show.
    item('ring', 'Ringlicht')
    item('zwi', 'Zwischenringe')
    position('p5', 'g1', 'ring')
    position('p6', 'g1', 'zwi')

    const wrapper = await mountAtStepThree()

    // Ordered by name, not by position order, and truncated with a count at
    // PREVIEW_ROW_NAMES — two, because three wrap onto a second line at 390 px.
    expect(wrapper.get('[data-testid="wizard-preview-g1"]').text()).toBe(
      'Kamera · Makro-Objektiv +2',
    )
  })

  it('says nothing about contents for a group that has none', async () => {
    template('g9', 'Leer', 'group')

    const wrapper = await mountAtStepThree()

    // The row is rendered — only the summary is absent, because "" is worse
    // than nothing.
    expect(wrapper.get('[data-testid="wizard-count-g9"]').text()).toContain('0')
    expect(wrapper.find('[data-testid="wizard-preview-g9"]').exists()).toBe(false)
  })

  it('offers the peek on every row of both scopes (FR-27.12 · A)', async () => {
    seedComposition()

    const wrapper = await mountAtStepThree()

    // The sheet's own contents are pinned in GroupPeekSheet.spec.ts — what the
    // wizard owes is a way in, on a Vorlage and on a group alike.
    expect(wrapper.get('[data-testid="wizard-peek-v1"]').attributes('aria-label')).toContain(
      'Sommerferien',
    )
    expect(wrapper.find('[data-testid="wizard-peek-g1"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="wizard-peek-g2"]').exists()).toBe(true)
  })

  it('leaves the group rows unmarked while no Vorlage is picked', async () => {
    seedComposition()

    const wrapper = await mountAtStepThree()

    // The row itself is on screen — the marker, and only the marker, is absent.
    expect(wrapper.get('[data-testid="wizard-count-g1"]').text()).toContain('2')
    expect(wrapper.find('[data-testid="wizard-included-g1"]').exists()).toBe(false)
  })
})

describe('what the trip follows (FR-27.4)', () => {
  it('registers the picked templates as the trip’s sources, not the resolved composition', async () => {
    seedComposition()
    const wrapper = await mountAtStepFour('v1')

    await wrapper.get('[data-testid="wizard-create"]').trigger('click')

    const draft = orchestratorFake.tripCreation.createTripFromWizard.mock.calls[0]?.[0]
    // The pick, not the groups it expands to: the trip follows the Vorlage,
    // and a group added to that Vorlage later has to reach the trip through
    // it — which only works if the link is re-resolved rather than frozen.
    expect(draft?.sourceTemplateIds).toEqual(['v1'])
  })
})

describe('M3 step 3 — single items (FR-27.3)', () => {
  /** Type into the picker — M9's search row, a plain input. */
  async function search(wrapper: Awaited<ReturnType<typeof mountAtStepThree>>, query: string) {
    await wrapper.get('[data-testid="wizard-item-search"]').setValue(query)
  }

  it('offers inventory matches and adds the picked one as a chip', async () => {
    seedComposition()
    item('drone', 'Drohne')
    const wrapper = await mountAtStepThree()

    await search(wrapper, 'Droh')
    const suggestion = wrapper.get('[data-testid="wizard-item-suggestion-drone"]')
    expect(suggestion.text()).toContain('Drohne')

    await suggestion.trigger('click')

    expect(wrapper.get('[data-testid="wizard-item-chips"]').text()).toContain('Drohne')
    // The count is the point: the trip now carries one more row than the
    // templates produced, without any template having said so.
    expect(wrapper.get('[data-testid="wizard-item-count"]').text()).toContain('1')
  })

  it('takes the chip back out again', async () => {
    seedComposition()
    item('drone', 'Drohne')
    const wrapper = await mountAtStepThree()
    await search(wrapper, 'Droh')
    await wrapper.get('[data-testid="wizard-item-suggestion-drone"]').trigger('click')

    await wrapper.get('[data-testid="wizard-item-chip-drone"]').trigger('click')

    expect(wrapper.find('[data-testid="wizard-item-chips"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="wizard-item-count"]').text()).toContain('0')
  })

  it('reports an item a picked template already brought, and adds nothing', async () => {
    seedComposition()
    const wrapper = await mountAtStepThree()
    await pick(wrapper, 'v1')
    const before = wrapper.get('[data-testid="wizard-item-count"]').text()

    await search(wrapper, 'Kam')
    await wrapper.get('[data-testid="wizard-item-suggestion-cam"]').trigger('click')

    const report = wrapper.get('[data-testid="wizard-item-duplicates"]')
    expect(report.text()).toContain('Kamera')
    // Reported *and* not counted: a silent no-op reads as a lost tap, and a
    // silent duplicate reads as two cameras.
    expect(wrapper.get('[data-testid="wizard-item-count"]').text()).toBe(before)
  })

  it('says so when nothing in the inventory matches', async () => {
    seedComposition()
    const wrapper = await mountAtStepThree()

    await search(wrapper, 'Schneeschuh')

    expect(wrapper.get('[data-testid="wizard-item-nomatch"]').text()).toContain('Schneeschuh')
    expect(wrapper.find('[data-testid="wizard-item-suggestions"]').exists()).toBe(false)
  })

  it('keeps a picked item out of the suggestions rather than offering it twice', async () => {
    seedComposition()
    item('drone', 'Drohne')
    const wrapper = await mountAtStepThree()
    await search(wrapper, 'Droh')
    await wrapper.get('[data-testid="wizard-item-suggestion-drone"]').trigger('click')

    await search(wrapper, 'Droh')

    expect(wrapper.find('[data-testid="wizard-item-suggestion-drone"]').exists()).toBe(false)
  })

  it('carries the picked item into the created trip, with no template claiming it', async () => {
    seedComposition()
    item('drone', 'Drohne')
    const wrapper = await mountAtStepThree()
    await search(wrapper, 'Droh')
    await wrapper.get('[data-testid="wizard-item-suggestion-drone"]').trigger('click')
    await wrapper.get('[data-testid="wizard-next"]').trigger('click')
    await wrapper.get('[data-testid="wizard-create"]').trigger('click')

    const draft = orchestratorFake.tripCreation.createTripFromWizard.mock.calls[0]![0] as {
      items: { name: string; source_template_id: string | null }[]
      sourceTemplateIds?: string[]
    }
    expect(draft.items.map((i) => i.name)).toEqual(['Drohne'])
    // FR-27.4 reads this provenance: a single item follows nothing, so
    // claiming a template for it would make the trip follow a lie.
    expect(draft.items[0]!.source_template_id).toBeNull()
    expect(draft.sourceTemplateIds).toEqual([])
  })
})

/**
 * FR-20.2/20.4 in the wizard. The suggestion checkbox had no `data-testid`
 * at all when U-11 lifted these rows into `domain/instantiate.ts` — a
 * dependable sign that nothing had ever operated it, and indeed nothing
 * asserted that an accepted suggestion reaches the trip.
 */
describe('M3 step 4 — the companions the draft pulls in (FR-20.2/20.4)', () => {
  function seedWithCompanions() {
    seedComposition()
    item('akku', 'Ersatzakku')
    item('drone', 'Drohne')
    dependency('d1', 'akku', 'cam', 'required')
    dependency('d2', 'drone', 'cam', 'suggested')
  }

  it('carries a required companion into the trip without being asked', async () => {
    seedWithCompanions()
    const wrapper = await mountAtStepFour()

    await wrapper.get('[data-testid="wizard-create"]').trigger('click')

    const draft = orchestratorFake.tripCreation.createTripFromWizard.mock.calls[0]![0] as {
      items: { name: string; source_template_id: string | null; tasks: string[] }[]
    }
    expect(draft.items.map((i) => i.name)).toContain('Ersatzakku')
    const companion = draft.items.find((i) => i.name === 'Ersatzakku')!
    // No template asked for it, and a dependency carries no FR-27.7 task.
    expect(companion.source_template_id).toBeNull()
    expect(companion.tasks).toEqual([])
  })

  it('leaves a suggested companion off until it is tapped (FR-20.4)', async () => {
    seedWithCompanions()
    const wrapper = await mountAtStepFour()

    await wrapper.get('[data-testid="wizard-create"]').trigger('click')

    const draft = orchestratorFake.tripCreation.createTripFromWizard.mock.calls[0]![0] as {
      items: { name: string }[]
    }
    // The required one is the positive signal: companions were resolved,
    // and this one was left out rather than never looked for.
    expect(draft.items.map((i) => i.name)).toContain('Ersatzakku')
    expect(draft.items.map((i) => i.name)).not.toContain('Drohne')
  })

  it('adds a suggested companion once it is tapped', async () => {
    seedWithCompanions()
    const wrapper = await mountAtStepFour()

    await wrapper
      .get('[data-testid="wizard-companion-suggestion-drone"] ion-checkbox')
      .trigger('ionChange', { detail: { checked: true } })
    await wrapper.get('[data-testid="wizard-create"]').trigger('click')

    const draft = orchestratorFake.tripCreation.createTripFromWizard.mock.calls[0]![0] as {
      items: { name: string }[]
    }
    expect(draft.items.map((i) => i.name)).toContain('Drohne')
  })

  it('takes the tap back', async () => {
    seedWithCompanions()
    const wrapper = await mountAtStepFour()
    const box = wrapper.get('[data-testid="wizard-companion-suggestion-drone"] ion-checkbox')
    await box.trigger('ionChange', { detail: { checked: true } })

    await box.trigger('ionChange', { detail: { checked: false } })
    await wrapper.get('[data-testid="wizard-create"]').trigger('click')

    const draft = orchestratorFake.tripCreation.createTripFromWizard.mock.calls[0]![0] as {
      items: { name: string }[]
    }
    expect(draft.items.map((i) => i.name)).not.toContain('Drohne')
  })

  it('counts a companion among what is coming', async () => {
    seedWithCompanions()
    const wrapper = await mountAtStepFour()
    const before = Number(
      /\d+/.exec(wrapper.get('[data-testid="wizard-create"]').text())?.[0] ?? '0',
    )

    await wrapper
      .get('[data-testid="wizard-companion-suggestion-drone"] ion-checkbox')
      .trigger('ionChange', { detail: { checked: true } })

    expect(
      Number(/\d+/.exec(wrapper.get('[data-testid="wizard-create"]').text())?.[0] ?? '0'),
    ).toBe(before + 1)
  })
})

describe('M3 step 3 — the picker does not outlive the inventory (FR-27.3)', () => {
  it('drops the chip for an item the inventory no longer has', async () => {
    seedComposition()
    item('drone', 'Drohne')
    const wrapper = await mountAtStepThree()
    await wrapper.get('[data-testid="wizard-item-search"]').setValue('Droh')
    await wrapper.get('[data-testid="wizard-item-suggestion-drone"]').trigger('click')
    expect(wrapper.get('[data-testid="wizard-item-chips"]').text()).toContain('Drohne')

    // Deleted on another device, mid-draft. Generation already ignores the
    // id; rendering it as a raw uuid would make the chip and the count
    // disagree about what the trip is going to contain.
    useMasterStore().applyChange({ seq: 0, table: 'items', id: 'drone', deleted: true, row: null })
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-testid="wizard-item-chips"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="wizard-item-count"]').text()).toContain('0')
  })
})

describe('M3 step 1 — the trip’s dates are one range (FR-2.1d, G-17)', () => {
  /** Step one as it opens: the dates stand beside the name, unfolded (FR-2.1c). */
  async function mountAtDates() {
    const wrapper = mount(TripWizardPage, {
      global: { provide: { [ORCHESTRATOR]: orchestratorFake } },
    })
    await wrapper.get('[data-testid="wizard-name"]').trigger('ionInput', {
      detail: { value: 'Fototour' },
    })
    return wrapper
  }
  it('shows the picked range on the open field, and the fold keeps only what it holds', async () => {
    const wrapper = await mountAtDates()

    await wrapper.findComponent(DateRangeField).vm.$emit('update', '2026-09-10', '2026-09-20')

    const field = wrapper.findComponent(DateRangeField)
    expect(field.props('start')).toBe('2026-09-10')
    expect(field.props('end')).toBe('2026-09-20')
    // The range is on screen already; the folded row names what is behind it.
    expect(wrapper.get('[data-testid="wizard-more-summary"]').text()).toBe('Series · attributes')
  })
})

/**
 * M3 step 4 — the history hint (FR-14.2).
 *
 * The suggestion is the duration-normalized median of the series' recent
 * trips, and those trips' rows live in their own partitions — which Server
 * and Single-User Mode pull only when a trip is *opened* (ADR-033). The
 * wizard read them without asking for them, so on any device but the one
 * that wrote them the history was silently absent, or worse: taken over
 * whichever subset happened to be on the device.
 */
describe('M3 step 4 — the history the series already has (FR-14.2)', () => {
  const SERIES = 'ser-1'

  function seedSeries() {
    const master = useMasterStore()
    master.applyChange({
      seq: 0,
      table: TABLE.tripSeries,
      id: SERIES,
      deleted: false,
      row: { name: 'Sommerferien' },
    })
    item('sun', 'Sonnencreme')
  }

  /** One archived trip of the series, carrying `quantity` of the item. */
  function seedHistoryTrip(id: string, year: number, quantity: number) {
    const trips = useTripStore()
    trips.applyChange({
      seq: 0,
      table: TABLE.trips,
      id,
      deleted: false,
      row: { name: `Sommer ${year}`, status: 'archived', year, series_id: SERIES },
    })
    trips.applyChange({
      seq: 0,
      table: TABLE.tripItems,
      id: `${id}-sun`,
      deleted: false,
      row: {
        trip_id: id,
        name: 'Sonnencreme',
        source_item_id: 'sun',
        quantity,
        state: 'packed',
        mode: 'pack',
      },
    })
  }

  /** Walk to step 4 with the series picked and the item taken along. */
  async function mountWithSeries() {
    const wrapper = mount(TripWizardPage, {
      global: { provide: { [ORCHESTRATOR]: orchestratorFake } },
    })
    await wrapper.get('[data-testid="wizard-name"]').trigger('ionInput', {
      detail: { value: 'Sommer 2026' },
    })
    await wrapper.get('[data-testid="wizard-more"]').trigger('click')
    await wrapper.get('[data-testid="wizard-series"]').trigger('ionChange', {
      detail: { value: SERIES },
    })
    await wrapper.get('[data-testid="wizard-next"]').trigger('click')
    await wrapper.get('[data-testid="wizard-next"]').trigger('click')
    // FR-27.3: the single item is what gives step 4 a row to suggest on.
    await wrapper.get('[data-testid="wizard-item-search"]').setValue('Sonnen')
    await wrapper.get('[data-testid="wizard-item-suggestion-sun"]').trigger('click')
    await wrapper.get('[data-testid="wizard-next"]').trigger('click')
    expect(wrapper.find('[data-testid="wizard-step-4"]').exists()).toBe(true)
    return wrapper
  }

  const hint = (w: VueWrapper) => w.find('[data-testid="wizard-history-hint"]')

  it('offers the median of the series’ own trips as a one-tap default', async () => {
    seedSeries()
    seedHistoryTrip('t24', 2024, 6)
    seedHistoryTrip('t25', 2025, 6)
    orchestratorFake.loadedTrips = new Set(['t24', 't25'])

    const wrapper = await mountWithSeries()

    // The generated row starts at 1; the hint reads the two years and the
    // number they agree on, and one tap takes it.
    expect(hint(wrapper).text()).toContain('2024: 6')
    expect(hint(wrapper).text()).toContain('2025: 6')
    await hint(wrapper).trigger('click')
    expect(wrapper.get('[data-testid="wizard-review-qty"]').text()).toBe('6')
  })

  it('asks for a series trip’s rows instead of reading a partition nobody pulled', async () => {
    seedSeries()
    seedHistoryTrip('t24', 2024, 6)
    seedHistoryTrip('t25', 2025, 6)
    orchestratorFake.loadedTrips = new Set<string>()

    await mountWithSeries()

    // The positive signal: both partitions were actually requested. Without
    // this the screen was reading `getItems` of trips it had never pulled.
    expect(orchestratorFake.ensureTripData).toHaveBeenCalledWith('t24')
    expect(orchestratorFake.ensureTripData).toHaveBeenCalledWith('t25')
  })

  it('says nothing while a series trip is still missing, rather than a number from the rest', async () => {
    seedSeries()
    // The one trip on the device is the outlier; the two it has never
    // pulled agree on six.
    seedHistoryTrip('t23', 2023, 2)
    seedHistoryTrip('t24', 2024, 6)
    seedHistoryTrip('t25', 2025, 6)
    orchestratorFake.loadedTrips = new Set(['t23'])

    const wrapper = await mountWithSeries()

    // An absent partition reads as a trip that packed none of it, so the
    // median was taken over whatever happened to be here — the hint did not
    // merely disappear, it recommended two.
    expect(hint(wrapper).exists()).toBe(false)
  })
})

/**
 * FR-4.5's sharing step, which no test had ever operated: it carried no
 * `data-testid` at all, which in this suite is the dependable signature of a
 * control nothing drives. Reached here because U-1's identity cut changed the
 * lines that feed it.
 */
describe('M3 step 2 — sharing (FR-4.5, G-8)', () => {
  const fetchUsers = vi.fn(async () => [
    { user_id: 'me', display_name: 'Andy' },
    { user_id: 'user-b', display_name: 'Sarah' },
  ])
  const fetchMe = vi.fn(async () => ({ user_id: 'me' }))

  async function mountAtStepTwo(): Promise<VueWrapper> {
    const wrapper = mount(TripWizardPage, {
      global: {
        provide: {
          [ORCHESTRATOR]: {
            ...orchestratorFake,
            identity: {
              fetchUsers,
              fetchMe,
            },
          },
        },
      },
    })
    await wrapper.get('[data-testid="wizard-name"]').trigger('ionInput', {
      detail: { value: 'Fototour' },
    })
    await wrapper.get('[data-testid="wizard-next"]').trigger('click')
    await flushPromises()
    return wrapper
  }

  it('offers every account but the creator, who is Owner already', async () => {
    collaborative = true

    const wrapper = await mountAtStepTwo()

    const offered = wrapper
      .get('[data-testid="wizard-share-add"]')
      .findAll('ion-select-option')
      .map((option) => option.text())
    expect(offered).toEqual(['Sarah'])
  })

  it('drops an account from the picker once it has been added', async () => {
    collaborative = true
    const wrapper = await mountAtStepTwo()

    await wrapper
      .get('[data-testid="wizard-share-add"]')
      .trigger('ionChange', { detail: { value: 'user-b' } })

    expect(wrapper.get('[data-testid="wizard-share-user-b"]').text()).toContain('Sarah')
    expect(wrapper.find('[data-testid="wizard-share-add"]').exists()).toBe(false)
  })

  it('offers the creator too as a traveler, and makes a picked account a linked traveler', async () => {
    collaborative = true
    const wrapper = await mountAtStepTwo()

    const offered = wrapper
      .get('[data-testid="wizard-add-account-traveler"]')
      .findAll('ion-select-option')
      .map((option) => option.text())
    expect(offered).toEqual(['Andy', 'Sarah'])

    await wrapper
      .get('[data-testid="wizard-add-account-traveler"]')
      .trigger('ionChange', { detail: { value: 'user-b' } })

    const names = wrapper.findAll('[data-testid="wizard-traveler-name"]')
    expect((names.at(-1)!.element as HTMLInputElement).value).toBe('Sarah')
    // One account is one membership: as a traveler Sarah is no longer offered
    // by the plain share picker, and she carries the role a share would.
    expect(wrapper.find('[data-testid="wizard-share-add"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="wizard-traveler-role"]').exists()).toBe(true)
  })

  it('creates the trip with the linked traveler as a member, the creator only as a link (FR-2.5)', async () => {
    collaborative = true
    orchestratorFake.tripCreation.createTripFromWizard.mockClear()
    const wrapper = await mountAtStepTwo()
    const picker = wrapper.get('[data-testid="wizard-add-account-traveler"]')
    await picker.trigger('ionChange', { detail: { value: 'user-b' } })
    await wrapper
      .get('[data-testid="wizard-add-account-traveler"]')
      .trigger('ionChange', { detail: { value: 'me' } })

    await wrapper.get('[data-testid="wizard-next"]').trigger('click')
    await wrapper.get('[data-testid="wizard-next"]').trigger('click')
    await wrapper.get('[data-testid="wizard-create"]').trigger('click')

    expect(orchestratorFake.tripCreation.createTripFromWizard).toHaveBeenCalledTimes(1)
    const draft = orchestratorFake.tripCreation.createTripFromWizard.mock
      .calls[0]![0] as unknown as {
      travelers: { name: string; linkedUserId: string | null }[]
      members: { userId: string; role: string }[]
    }
    expect(draft.travelers.filter((t) => t.linkedUserId)).toEqual([
      { name: 'Sarah', linkedUserId: 'user-b' },
      { name: 'Andy', linkedUserId: 'me' },
    ])
    expect(draft.members).toEqual([{ userId: 'user-b', role: 'editor' }])
  })

  it('gives a plain traveler the per-row link and a picked account the role, never both (FR-1.9, FR-2.5)', async () => {
    collaborative = true
    const wrapper = await mountAtStepTwo()
    await wrapper
      .get('[data-testid="wizard-share-add"]')
      .trigger('ionChange', { detail: { value: 'user-b' } })
    await wrapper.get('[data-testid="wizard-add-traveler"]').trigger('click')
    await wrapper
      .get('[data-testid="wizard-add-account-traveler"]')
      .trigger('ionChange', { detail: { value: 'me' } })

    const rows = wrapper
      .findAll('ion-item')
      .filter((r) => r.find('[data-testid="wizard-traveler-name"]').exists())
    const plain = rows.at(-2)!
    const picked = rows.at(-1)!
    // The creator is linked by the picked row, so the plain row is offered only Sarah.
    expect(
      plain
        .get('[data-testid="wizard-traveler-account"]')
        .findAll('ion-select-option')
        .map((o) => o.text()),
    ).toEqual(['No account', 'Sarah'])
    expect(picked.find('[data-testid="wizard-traveler-account"]').exists()).toBe(false)
    expect(plain.find('[data-testid="wizard-traveler-role"]').exists()).toBe(false)
  })

  it('asks the server nothing without a session, and offers no sharing at all', async () => {
    // G-8: hidden rather than offered-and-broken. The two calls are the
    // positive signal — an absent section could equally mean a failed render.
    const wrapper = await mountAtStepTwo()

    expect(fetchUsers).not.toHaveBeenCalled()
    expect(fetchMe).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="wizard-share-add"]').exists()).toBe(false)
  })
})

describe('M3 step 2 — default travellers that are accounts (FR-2.5a)', () => {
  beforeEach(() => defaultTravelers().set([]))

  /** Ionic does not reflect `value` onto the element, so it is read off what the page passes. */
  function travelerName(wrapper: Awaited<ReturnType<typeof mountAtStepTwo>>) {
    const input = wrapper
      .findAllComponents({ name: 'IonInput' })
      .find((c) => c.attributes('data-testid') === 'wizard-traveler-name')
    return passedTo(input, 'value')
  }

  async function mountAtStepTwo() {
    const wrapper = mount(TripWizardPage, {
      global: { provide: { [ORCHESTRATOR]: orchestratorFake } },
    })
    await wrapper.get('[data-testid="wizard-name"]').trigger('ionInput', {
      detail: { value: 'Fototour' },
    })
    await wrapper.get('[data-testid="wizard-next"]').trigger('click')
    expect(wrapper.find('[data-testid="wizard-step-2"]').exists()).toBe(true)
    return wrapper
  }

  it('starts as a member of the trip, like an account picked in the step', async () => {
    defaultTravelers().add('Bob', 'u-bob')

    const wrapper = await mountAtStepTwo()

    expect(travelerName(wrapper)).toBe('Bob')
    expect(wrapper.find('[data-testid="wizard-traveler-role"]').exists()).toBe(true)
  })

  it('starts a plain name as a plain traveller, with no role to set', async () => {
    defaultTravelers().add('Sia')

    const wrapper = await mountAtStepTwo()

    expect(travelerName(wrapper)).toBe('Sia')
    expect(wrapper.find('[data-testid="wizard-traveler-role"]').exists()).toBe(false)
  })
})

describe('M3 step 1 — a new series whose name is taken (FR-13.1)', () => {
  it('points at the existing series and holds Next until the name is free', async () => {
    useMasterStore().applyChange({
      seq: 0,
      table: TABLE.tripSeries,
      id: 'ser-1',
      deleted: false,
      row: { name: 'Sommerferien' },
    })
    const seriesNameCollision = vi.fn((name: string) =>
      useMasterStore().seriesList.find((s) => s.name === name.trim()),
    )
    const wrapper = mount(TripWizardPage, {
      global: {
        provide: {
          [ORCHESTRATOR]: {
            ...orchestratorFake,
            names: {
              seriesNameCollision,
            },
          },
        },
      },
    })
    const next = () =>
      wrapper
        .findAllComponents({ name: 'IonButton' })
        .find((button) => button.attributes('data-testid') === 'wizard-next')!
    await wrapper.get('[data-testid="wizard-name"]').trigger('ionInput', {
      detail: { value: 'Sommer 2026' },
    })
    await wrapper.get('[data-testid="wizard-more"]').trigger('click')
    await wrapper.get('[data-testid="wizard-series"]').trigger('ionChange', {
      detail: { value: 'new' },
    })

    await wrapper.get('[data-testid="wizard-series-name"]').trigger('ionInput', {
      detail: { value: 'Sommerferien' },
    })
    expect(wrapper.get('[data-testid="wizard-series-name-taken"]').text()).toContain('Sommerferien')
    expect(next().props('disabled')).toBe(true)

    await wrapper.get('[data-testid="wizard-series-name"]').trigger('ionInput', {
      detail: { value: 'Herbstferien' },
    })
    expect(wrapper.find('[data-testid="wizard-series-name-taken"]').exists()).toBe(false)
    expect(next().props('disabled')).toBe(false)
  })
})

describe('M3 step 4 — the destination checklist the series offers (FR-13.3)', () => {
  function seedProfile() {
    const master = useMasterStore()
    master.applyChange({
      seq: 0,
      table: TABLE.tripSeries,
      id: 'ser-1',
      deleted: false,
      row: { name: 'Sommerferien' },
    })
    master.applyChange({
      seq: 0,
      table: TABLE.destinationProfiles,
      id: 'prof-1',
      deleted: false,
      row: { series_id: 'ser-1' },
    })
    master.applyChange({
      seq: 0,
      table: TABLE.destinationChecklistItems,
      id: 'chk-1',
      deleted: false,
      row: { profile_id: 'prof-1', label: 'Mückenspray', mode: 'buy_local' },
    })
  }

  async function createWithSeries(untick: boolean) {
    seedProfile()
    const wrapper = mount(TripWizardPage, {
      global: { provide: { [ORCHESTRATOR]: orchestratorFake } },
    })
    await wrapper.get('[data-testid="wizard-name"]').trigger('ionInput', {
      detail: { value: 'Sommer 2026' },
    })
    await wrapper.get('[data-testid="wizard-more"]').trigger('click')
    await wrapper.get('[data-testid="wizard-series"]').trigger('ionChange', {
      detail: { value: 'ser-1' },
    })
    for (let i = 0; i < 3; i++) await wrapper.get('[data-testid="wizard-next"]').trigger('click')
    const step = wrapper.get('[data-testid="wizard-step-4"]')
    expect(step.text()).toContain('Mückenspray')
    if (untick) await step.get('ion-checkbox').trigger('ionChange', { detail: { checked: false } })
    await wrapper.get('[data-testid="wizard-create"]').trigger('click')
    return (
      orchestratorFake.tripCreation.createTripFromWizard.mock.calls[0]![0] as unknown as {
        checklistItems: { label: string; mode: string }[]
      }
    ).checklistItems
  }

  it('takes the series’ checklist along unless it is unticked', async () => {
    expect(await createWithSeries(false)).toEqual([{ label: 'Mückenspray', mode: 'buy_local' }])
  })

  it('leaves the checklist behind once it is unticked', async () => {
    expect(await createWithSeries(true)).toEqual([])
  })
})

describe('M3 — a picked series that is gone before the trip is made (FR-13.1)', () => {
  it('creates the trip without the series, which the server would refuse the trip for', async () => {
    const seriesRow = { seq: 0, table: TABLE.tripSeries, id: 'ser-1', row: { name: 'Samedan' } }
    useMasterStore().applyChange({ ...seriesRow, deleted: false })
    const wrapper = mount(TripWizardPage, {
      global: { provide: { [ORCHESTRATOR]: orchestratorFake } },
    })
    await wrapper.get('[data-testid="wizard-name"]').trigger('ionInput', {
      detail: { value: 'Sommer 2026' },
    })
    await wrapper.get('[data-testid="wizard-more"]').trigger('click')
    await wrapper.get('[data-testid="wizard-series"]').trigger('ionChange', {
      detail: { value: 'ser-1' },
    })
    for (let i = 0; i < 3; i++) await wrapper.get('[data-testid="wizard-next"]').trigger('click')

    useMasterStore().applyChange({ ...seriesRow, deleted: true })
    await wrapper.get('[data-testid="wizard-create"]').trigger('click')

    expect(orchestratorFake.tripCreation.createTripFromWizard).toHaveBeenCalledWith(
      expect.objectContaining({ seriesId: null, newSeriesName: null }),
    )
  })
})

describe('M3 step 2 — a share’s role and its removal (FR-4.7)', () => {
  const fetchUsers = vi.fn(async () => [
    { user_id: 'me', display_name: 'Andy' },
    { user_id: 'user-b', display_name: 'Sarah' },
  ])
  const fetchMe = vi.fn(async () => ({ user_id: 'me' }))

  async function mountWithShare(): Promise<VueWrapper> {
    collaborative = true
    const wrapper = mount(TripWizardPage, {
      global: {
        provide: {
          [ORCHESTRATOR]: {
            ...orchestratorFake,
            identity: {
              fetchUsers,
              fetchMe,
            },
          },
        },
      },
    })
    await wrapper.get('[data-testid="wizard-name"]').trigger('ionInput', {
      detail: { value: 'Fototour' },
    })
    await wrapper.get('[data-testid="wizard-next"]').trigger('click')
    await flushPromises()
    await wrapper
      .get('[data-testid="wizard-share-add"]')
      .trigger('ionChange', { detail: { value: 'user-b' } })
    return wrapper
  }

  it('creates the trip with the role the share was given', async () => {
    const wrapper = await mountWithShare()

    await wrapper
      .get('[data-testid="wizard-share-user-b"]')
      .get('ion-select')
      .trigger('ionChange', { detail: { value: 'admin' } })
    await wrapper.get('[data-testid="wizard-next"]').trigger('click')
    await wrapper.get('[data-testid="wizard-next"]').trigger('click')
    await wrapper.get('[data-testid="wizard-create"]').trigger('click')

    const draft = orchestratorFake.tripCreation.createTripFromWizard.mock
      .calls[0]![0] as unknown as {
      members: { userId: string; role: string }[]
    }
    expect(draft.members).toEqual([{ userId: 'user-b', role: 'admin' }])
  })

  it('takes a share back and offers the account again', async () => {
    const wrapper = await mountWithShare()

    await wrapper.get('[data-testid="wizard-share-user-b"]').get('ion-button').trigger('click')

    expect(wrapper.find('[data-testid="wizard-share-user-b"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="wizard-share-add"]').exists()).toBe(true)
  })
})
