/**
 * Runs the what's-new check and its own tests from the unit suite, the CI step
 * that already runs (dev-docs/whatsnew.md).
 */
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = resolve('..')

const node =
  (...args: string[]) =>
  () =>
    execFileSync('node', args, { cwd: ROOT, stdio: 'pipe' })

describe('whatsnew-gate', () => {
  it('passes on this tree', () => {
    expect(node('scripts/whatsnew-gate.mjs')).not.toThrow()
  })

  it('can fail on every rule', () => {
    expect(node('--test', 'scripts/whatsnew-gate.test.mjs')).not.toThrow()
  })
})
