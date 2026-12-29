// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

import { readRelease, RELEASE_ELEMENT_ID, releaseBlock } from '../release'

const page = (block: string) =>
  new DOMParser().parseFromString(
    `<head><script type="application/json" id="${RELEASE_ELEMENT_ID}">${block}</script></head>`,
    'text/html',
  )

describe('the release in the page (G-25)', () => {
  it('reads back what the build wrote, a closing tag in the text included', () => {
    const release = { version: 'v0.5.0', whatsNew: '# What’s new\n</script><b>bold</b>' }
    expect(readRelease(page(releaseBlock(release)))).toEqual(release)
  })

  it.each([
    ['no block', new DOMParser().parseFromString('<p></p>', 'text/html')],
    ['a block that is not JSON', page('{')],
    ['a block without a text', page('{"version":"v0.5.0"}')],
  ])('is null for %s', (_, doc) => {
    expect(readRelease(doc)).toBeNull()
  })
})
