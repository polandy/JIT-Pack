// The rules R1 to R5 of dev-docs/whatsnew.md, each proved able to fail.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { checkWhatsNew } from './whatsnew-gate.mjs'

const GATE = fileURLToPath(new URL('./whatsnew-gate.mjs', import.meta.url))

const point = '- **Do a thing.** It works this way. `Trips > a trip`'
const section = (version, de = [point], en = de) =>
  [`## ${version}`, '### de', ...de, '### en', ...en, ''].join('\n')
const file = (...sections) =>
  ["# What's new", 'languages: de, en', 'since: 0.2.0', '', ...sections].join('\n')

const entry = (version, heading = 'Bug Fixes') =>
  `## [${version}](https://example.test) (2026-01-01)\n\n### ${heading}\n\n* a change\n\n`

/** A release with only fixes on top of one with a text: nothing is owed. */
const fixes = {
  text: file(section('0.2.0')),
  manifestVersion: '0.2.1',
  changelog: entry('0.2.1') + entry('0.2.0', 'Features'),
}

const check = (over) => checkWhatsNew({ ...fixes, ...over })

function refuses(over, pattern) {
  const problems = check(over)
  assert.equal(problems.length > 0, true, 'expected a problem')
  assert.match(problems.join('\n'), pattern)
  assert.match(problems.join('\n'), /\/whatsnew/)
}

test('a release with only fixes passes without a section of its own', () => {
  assert.deepEqual(check({}), [])
  assert.deepEqual(check({ base: { text: fixes.text, manifestVersion: '0.2.0' } }), [])
})

test('R1: a breach of the grammar is refused', () => {
  const long = point.replace('It works this way.', 'x'.repeat(160))
  for (const [de, en, pattern] of [
    [[point, point, point, point, point, point], undefined, /1 to 5 points/],
    [[point], [point, point], /same number of points/],
    [[long], undefined, /160 characters/],
    [['free text'], undefined, /not a point/],
    [[point.replace('this way', 'as in #12')], undefined, /issue number/],
    [[point.replace('this way', 'at https://x.test')], undefined, /link/],
    [[point.replace('this way', '*so*')], undefined, /Markdown/],
  ]) {
    refuses({ text: file(section('0.2.0', de, en)) }, pattern)
  }
  refuses({ text: file('## 0.2.0\n### de\n' + point) }, /0\.2\.0.*en/)
  refuses({ text: fixes.text.replace('languages: de, en', 'languages: de') }, /languages/)
  refuses({ text: fixes.text.replace('since: 0.2.0', '') }, /since/)
  refuses({ text: file('## 0.2.0\nnothing visible:\n') }, /reason/)
})

test('R2: sections descend and only one lies above the released version', () => {
  refuses({ text: file(section('0.2.0'), section('0.3.0')) }, /newest first/)
  refuses({ text: file(section('0.4.0'), section('0.3.0'), section('0.2.0')) }, /0\.3\.0.*above/)
})

test('R3: a released section names a version the changelog has', () => {
  refuses({ text: file(section('0.2.0'), section('0.1.9')) }, /0\.1\.9.*CHANGELOG/)
})

test('R4: a release with features needs a section, from since on', () => {
  const release = { manifestVersion: '0.3.0', changelog: entry('0.3.0', 'Features') + entry('0.2.0') }
  refuses(release, /0\.3\.0.*Features/)
  assert.deepEqual(check({ ...release, text: file(section('0.3.0'), section('0.2.0')) }), [])
  assert.deepEqual(
    check({ ...release, text: file('## 0.3.0\nnothing visible: internal', section('0.2.0')) }),
    [],
  )
  assert.deepEqual(
    check({ text: file(), manifestVersion: '0.1.9', changelog: entry('0.1.9', 'Features') }),
    [],
  )
})

test('R4: a changelog without the released version is refused, not read as "no Features"', () => {
  refuses({ text: file(), changelog: entry('0.2.0') }, /CHANGELOG\.md has no section for the released version 0\.2\.1/)
})

test('R2: a released version that is not plain x.y.z is refused, at the head and at the base', () => {
  for (const version of ['0.3.0-rc.1', 'v0.2.1', '', undefined]) {
    refuses({ manifestVersion: version }, /not a plain x\.y\.z/)
    refuses({ base: { text: fixes.text, manifestVersion: version } }, /base.*not a plain x\.y\.z/)
  }
})

test('R5: a released section is frozen, only the oldest may go', () => {
  const changelog = entry('0.2.2') + entry('0.2.1') + entry('0.2.0')
  const all = [section('0.2.2'), section('0.2.1'), section('0.2.0')]
  const at = (...sections) => ({
    manifestVersion: '0.2.2',
    changelog,
    text: file(...sections),
    base: { text: file(all[0], all[2]), manifestVersion: '0.2.2' },
  })
  assert.deepEqual(check(at(all[0], all[2])), [])
  refuses(at(all[0]), /0\.2\.0.*deleted/)
  refuses(at(), /deleted/)
  refuses(at(all[2]), /0\.2\.2.*deleted/)
  refuses(at(all[0].replace('this way', 'another way'), all[2]), /0\.2\.2.*changed/)
  refuses(at(...all), /0\.2\.1.*added/)
})

test('R5: the oldest section goes once twenty stay', () => {
  const versions = Array.from({ length: 21 }, (_, i) => `0.2.${20 - i}`)
  const sections = versions.map((v) => section(v))
  const over = {
    manifestVersion: '0.2.20',
    changelog: versions.map((v) => entry(v)).join(''),
    base: { text: file(...sections), manifestVersion: '0.2.20' },
  }
  assert.deepEqual(check({ ...over, text: file(...sections.slice(0, 20)) }), [])
  refuses({ ...over, text: file(...sections.slice(0, 19)) }, /deleted/)
  refuses({ ...over, text: file(...sections.slice(1)) }, /0\.2\.20.*deleted/)
})

test('R5: since is not raised', () => {
  const base = { text: fixes.text, manifestVersion: '0.2.1' }
  refuses({ text: fixes.text.replace('since: 0.2.0', 'since: 0.9.0'), base }, /since.*raised/)
})

test('the command reads the tree, and the base through git', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'whatsnew-gate-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const put = (name, text) => writeFileSync(join(dir, name), text)
  const git = (...args) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], {
      cwd: dir,
      stdio: 'pipe',
    })
  const run = (...args) => spawnSync('node', [GATE, ...args], { cwd: dir, encoding: 'utf8' })
  put('.release-please-manifest.json', '{".":"0.2.0"}')
  put('CHANGELOG.md', entry('0.2.0', 'Features'))
  put('whatsnew.md', file(section('0.2.0')))
  git('init', '-q')
  git('add', '.')
  git('commit', '-qm', 'base')
  assert.equal(run('--base', 'HEAD').status, 0)

  put('whatsnew.md', file(section('0.2.0').replace('this way', 'another way')))
  assert.equal(run().status, 0)
  assert.match(run('--base', 'HEAD').stderr, /0\.2\.0.*changed/)
  assert.notEqual(run('--base', 'no-such-ref').status, 0)

  for (const args of [['--base=HEAD'], ['--bsae', 'HEAD'], ['--base'], ['--base', 'HEAD', 'more']]) {
    assert.match(run(...args).stderr, /unknown argument/, args.join(' '))
  }
})
