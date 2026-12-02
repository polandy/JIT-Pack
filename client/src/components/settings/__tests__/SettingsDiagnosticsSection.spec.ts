// @vitest-environment jsdom
/** U5 — M17's diagnostics line counts what the device recorded, and only what the ring keeps. */
import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import SettingsDiagnosticsSection from '../SettingsDiagnosticsSection.vue'
import { DIAGNOSTICS_LIMIT, diagnosticOf, recordDiagnostic } from '@/lib/diagnostics'

const countOf = () =>
  mount(SettingsDiagnosticsSection, { props: { mode: 'local' } })
    .get('[data-testid="settings-diagnostics-count"]')
    .text()

beforeEach(() => localStorage.clear())

describe('SettingsDiagnosticsSection (G-24)', () => {
  it('says nothing was recorded on a device with no errors', () => {
    expect(countOf()).toBe('No errors recorded on this device.')
  })

  it('counts no more than the ring keeps', () => {
    for (let i = 0; i < DIAGNOSTICS_LIMIT + 5; i++) {
      recordDiagnostic(localStorage, diagnosticOf(new Error(`e${i}`), i))
    }

    expect(countOf()).toBe(`${DIAGNOSTICS_LIMIT} recent errors on this device`)
  })
})
