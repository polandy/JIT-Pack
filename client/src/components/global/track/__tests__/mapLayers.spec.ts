// @vitest-environment jsdom
import * as L from 'leaflet'
import { describe, expect, it } from 'vitest'

import { tileLayer } from '../mapLayers'

describe('tileLayer (C5)', () => {
  it('sends the origin as referrer to the tile servers, which the page-wide no-referrer would withhold', () => {
    for (const source of ['osm', 'swisstopo'] as const) {
      expect(tileLayer(L, source).options.referrerPolicy).toBe('strict-origin-when-cross-origin')
    }
  })
})
