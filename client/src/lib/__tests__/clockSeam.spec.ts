/**
 * The clock seam, held at every screen (`lib/clock.ts`, the orchestrator's
 * `now()` and `today()`).
 *
 * A screen that asks the real clock itself answers a different question from
 * the rule it feeds: M1 took FR-5.1's „today" as the UTC day while every rule
 * behind it reads the local one, so between midnight and two in the morning
 * the late packers belonged to yesterday. And a test that sets the
 * orchestrator's clock cannot reach a `new Date()` written into a view.
 *
 * So the rule is asserted where it is broken: at the call sites. A `.vue`
 * or `.ts` file asks the orchestrator, or takes the clock as a parameter
 * without a real-clock default; a timestamp it formats (`new Date(row.at)`)
 * is not a reading of the clock and stays allowed. `lib/clock.ts` is the one
 * place the real clock is read (C10).
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'

import { describe, expect, it } from 'vitest'

const CLIENT = new URL('../../../', import.meta.url).pathname

/** The seam itself, where the real clock is installed. */
const SEAM = 'src/lib/clock.ts'

/** Every source file under `client/src` and `client/cli`, specs aside, so a new one cannot hide from this. */
function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sourceFiles(full)
    return /\.(vue|ts)$/.test(entry.name) && !entry.name.endsWith('.d.ts') ? [full] : []
  })
}

/** `new Date()` with nothing to convert, and `Date.now` called or handed on. */
const REAL_CLOCK = /new Date\(\s*\)|\bDate\.now\b/

const files = [...sourceFiles(join(CLIENT, 'src')), ...sourceFiles(join(CLIENT, 'cli'))]
  .map((path) => ({
    where: relative(CLIENT, path),
    lines: readFileSync(path, 'utf8').split('\n'),
  }))
  .filter((f) => f.where !== SEAM)

describe('the clock seam in the screens and the code behind them', () => {
  it('scans screens, scripts and the CLI, so a pass is not a scan of nothing', () => {
    expect(files.length).toBeGreaterThan(500)
    expect(files.some((f) => f.where === 'src/views/dashboard/DashboardPage.vue')).toBe(true)
    expect(files.some((f) => f.where === 'src/lib/noteFacts.ts')).toBe(true)
    expect(files.some((f) => f.where === 'cli/main.ts')).toBe(true)
  })

  it('has no file reading the real clock past the seam', () => {
    const reads = files.flatMap((f) =>
      f.lines.flatMap((line, i) =>
        // A comment may name the call it warns against.
        REAL_CLOCK.test(line) && !/^\s*(\/?\*|\/\/)/.test(line)
          ? [`${f.where}:${i + 1}  ${line.trim()}`]
          : [],
      ),
    )
    expect(reads).toEqual([])
  })
})
