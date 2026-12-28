// @vitest-environment jsdom
/**
 * M10's reference photo in Server Mode: the bytes move now or not at all
 * (ADR-002), so an outage has to be said (FR-22.1, FR-22.5) — the global
 * handler stays silent about one on purpose.
 */
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

import { TABLE } from '@/api/tables'
import { identityStub } from '@/composables/shared/__tests__/identityStub'
import { presentToast } from '@/composables/shared/toast'
import { ORCHESTRATOR } from '@/composables/shared/useOrchestrator'
import { t } from '@/i18n'
import { useMasterStore } from '@/stores/masterStore'
import { NoAnswerError } from '@/sync/apiClient'
import ItemEditorPage from '../ItemEditorPage.vue'

vi.mock('@/composables/shared/useHeaderTitle', () => ({ setHeaderTitle: vi.fn() }))
vi.mock('@/composables/shared/toast', () => ({
  presentToast: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useRoute: () => ({ query: {}, params: {} }),
}))

const images = {
  itemImageUrl: async () => null,
  setItemImage: vi.fn(),
  deleteItemImage: vi.fn(),
}

async function mountEditor() {
  const page = mount(ItemEditorPage, {
    props: { itemId: 'i1' },
    global: {
      provide: {
        [ORCHESTRATOR]: {
          identity: identityStub(),
          images,
          capturePending: ref(false),
          masterData: {
            masterItemDeletionOutlook: () => ({ kind: 'remove', references: 0, certain: true }),
          },
        },
      },
      stubs: { SheetModal: true, RouterLink: true },
    },
  })
  await flushPromises()
  return page
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  useMasterStore().applyChange({
    seq: 0,
    table: TABLE.items,
    id: 'i1',
    deleted: false,
    row: { name: 'Fernglas', unit: 'pcs', image_hash: 'abc' },
  })
})

describe('M10 — a photo that did not reach the server (FR-22.1, FR-22.5)', () => {
  it('says that a picked photo was not uploaded', async () => {
    images.setItemImage.mockRejectedValue(new NoAnswerError(new TypeError('Failed to fetch')))
    const page = await mountEditor()
    const input = page.get('[data-testid="m10-photo-file"]')
    Object.defineProperty(input.element, 'files', { value: [new File(['x'], 'a.jpg')] })

    await input.trigger('change')
    await flushPromises()

    expect(presentToast).toHaveBeenCalledWith({ message: t('items.editor.photoUploadFailed') })
  })

  it('says that a photo was not removed', async () => {
    images.deleteItemImage.mockRejectedValue(new NoAnswerError(new TypeError('Failed to fetch')))
    const page = await mountEditor()

    await page.get('[data-testid="m10-photo-remove"]').trigger('click')
    await flushPromises()

    expect(presentToast).toHaveBeenCalledWith({ message: t('items.editor.photoRemoveFailed') })
  })
})
