// @vitest-environment jsdom
/**
 * The idea sheet hands its save the link rows it opened with (FR-29.22,
 * NFR-4.2a), so a link another device adds while it is open is not taken for
 * one the user removed. Mounted directly: Ionic never presents an overlay
 * under jsdom (`BulkTagSheet.spec.ts`).
 */
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import IdeaEditSheet from '../IdeaEditSheet.vue'
import type { IdeaFields } from '../actions'
import type { Idea, IdeaLink } from '../types'

const IDEA = {
  id: 'idea-1',
  trip_id: 't1',
  title: 'Schlucht Gola Gorropu',
  note: null,
  link: null,
  link_label: null,
  tag: null,
  rain_proof: false,
} as unknown as Idea

const BUS: IdeaLink = {
  id: 'l-bus',
  trip_id: 't1',
  idea_id: 'idea-1',
  url: 'https://arst.sardegna.it',
  label: 'Bus',
  position: 1,
}

describe('IdeaEditSheet — the rows it opened with (FR-29.22, NFR-4.2a)', () => {
  it('saves against the links as they stood when it opened, not as a sync left them', async () => {
    const sheet = mount(IdeaEditSheet, {
      props: { open: true, idea: IDEA, links: [BUS], preview: null, hasPictures: false },
      global: { stubs: { SheetModal: { template: '<div><slot /></div>' }, SheetHead: true } },
    })
    const ferry = { ...BUS, id: 'l-ferry', url: 'https://ferry.example', position: 2 }
    await sheet.setProps({ links: [{ ...BUS, label: 'Bus 605' }, ferry] })

    await sheet.find('[data-testid="idea-edit-save"]').trigger('click')

    const [fields] = sheet.emitted('save')![0] as [IdeaFields & { openedLinks: IdeaLink[] }]
    expect(fields.openedLinks).toEqual([BUS])
    expect(fields.links.map((d) => d.id)).toEqual(['l-bus'])
  })
})
