// @vitest-environment jsdom
/**
 * A person, as a circle (FR-25.3) — and specifically what happens when there
 * is no picture, which is the common case rather than the edge one.
 *
 * The avatar endpoint 404s for any account that never uploaded a photo. A
 * bare `<img>` at it shows the browser's torn-picture glyph, or, hidden on
 * error, leaves a 64 px hole where a person should be. The initials are the
 * ground here, so neither state exists.
 */
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { ref } from 'vue'

import { AVATAR_ROSTER } from '@/composables/shared/avatarRoster'

import UserAvatar from '../UserAvatar.vue'

const PICTURE = '[data-testid="user-avatar-picture"]'

describe('UserAvatar — the picture, and what stands where there is none', () => {
  it('shows initials and no picture element at all without a src', () => {
    const w = mount(UserAvatar, { props: { name: 'Alice Meier', seed: 'u1' } })
    expect(w.text()).toBe('AM')
    expect(w.find(PICTURE).exists()).toBe(false)
  })

  it('lays the picture over the initials when there is one', () => {
    const w = mount(UserAvatar, { props: { name: 'Alice', seed: 'u1', src: '/a.jpg' } })
    expect(w.find(PICTURE).attributes('src')).toBe('/a.jpg')
    // The letters stay in the DOM behind it, which is what a still-loading
    // picture shows instead of an empty circle.
    expect(w.text()).toBe('AL')
  })

  it('drops a picture that fails to load and keeps the initials', async () => {
    const w = mount(UserAvatar, { props: { name: 'Alice', seed: 'u1', src: '/missing.jpg' } })
    await w.find(PICTURE).trigger('error')

    expect(w.find(PICTURE).exists()).toBe(false)
    expect(w.text()).toBe('AL')
  })

  it('tries again when the url changes, so a re-upload is not hidden by the last failure', async () => {
    const w = mount(UserAvatar, { props: { name: 'Alice', seed: 'u1', src: '/a.jpg?v=0' } })
    await w.find(PICTURE).trigger('error')
    expect(w.find(PICTURE).exists()).toBe(false)

    // FR-17.13 busts the cache with a query, which is all that changes.
    await w.setProps({ src: '/a.jpg?v=1' })
    expect(w.find(PICTURE).attributes('src')).toBe('/a.jpg?v=1')
  })

  it('falls back to the seed, then to a question mark, for the letters', () => {
    expect(mount(UserAvatar, { props: { seed: 'ab12' } }).text()).toBe('AB')
    expect(mount(UserAvatar, { props: {} }).text()).toBe('?')
  })
})

describe('UserAvatar — the colour (D9)', () => {
  const colour = (w: ReturnType<typeof mount>) => w.attributes('style')

  it('takes the colour of the seat a provided roster gives the seed, whatever the id hashes to', () => {
    const roster = ref<ReadonlyMap<string, number>>(
      new Map([
        ['t-x', 0],
        ['t-y', 1],
        ['t-z', 2],
      ]),
    )
    const of = (seed: string) =>
      colour(
        mount(UserAvatar, { props: { seed }, global: { provide: { [AVATAR_ROSTER]: roster } } }),
      )
    const colours = ['t-x', 't-y', 't-z'].map(of)

    expect(new Set(colours).size).toBe(3)
    expect(colours[0]).toContain('var(--ct-glacier)')
  })

  it('falls back to the seed’s own colour for somebody the roster does not name', () => {
    const roster = ref<ReadonlyMap<string, number>>(new Map([['t-x', 3]]))
    const inRoster = mount(UserAvatar, {
      props: { seed: 'u-other' },
      global: { provide: { [AVATAR_ROSTER]: roster } },
    })
    expect(colour(inRoster)).toBe(colour(mount(UserAvatar, { props: { seed: 'u-other' } })))
  })
})
