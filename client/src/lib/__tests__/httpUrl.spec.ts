import { describe, it, expect } from 'vitest'

import { isHttpUrl } from '../httpUrl'

// C4: an href is a script door; only http(s) may pass, whatever reached the device.
describe('isHttpUrl', () => {
  it.each(['https://gorropu.info', 'http://192.168.1.2:3000/x', 'HTTPS://Example.org'])(
    'lets %s through',
    (url) => {
      expect(isHttpUrl(url)).toBe(true)
    },
  )

  it.each([
    'javascript:alert(1)',
    ' javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:x',
    'gorropu.info',
    '',
    null,
    undefined,
  ])('refuses %s', (url) => {
    expect(isHttpUrl(url)).toBe(false)
  })
})
