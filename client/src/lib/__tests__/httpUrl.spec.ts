import { describe, it, expect } from 'vitest'

import { instanceUrl, isHttpUrl } from '../httpUrl'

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

// C2: two spellings of one instance must not park each other's queued changes.
describe('instanceUrl', () => {
  it.each([
    ['https://JitPack.Example.com/', 'https://jitpack.example.com'],
    ['https://jitpack.example.com:443', 'https://jitpack.example.com'],
    ['http://192.168.1.2:8080//', 'http://192.168.1.2:8080'],
    ['https://example.com/jitpack/', 'https://example.com/jitpack'],
  ])('reads %s as %s', (url, expected) => {
    expect(instanceUrl(url)).toBe(expected)
  })

  it('keeps the empty base of a same-origin build as it is', () => {
    expect(instanceUrl('')).toBe('')
  })

  it.each([
    ['capacitor://localhost/', 'capacitor://localhost'],
    ['file:///srv/jitpack/', 'file:///srv/jitpack'],
  ])('keeps %s, whose origin reads "null", apart from every other such base', (url, expected) => {
    expect(instanceUrl(url)).toBe(expected)
  })

  it('tells different instances apart', () => {
    expect(instanceUrl('https://a.example.com')).not.toBe(instanceUrl('https://b.example.com'))
    expect(instanceUrl('https://a.example.com:8443')).not.toBe(instanceUrl('https://a.example.com'))
  })
})
