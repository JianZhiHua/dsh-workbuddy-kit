/**
 * Tests for the two real transforms.
 *
 * Two levels, deliberately separated:
 *
 *  - **Synthetic source.** Every anchor is placed exactly once in a source built
 *    from the transform's own anchor table. This proves the replacement logic is
 *    complete and idempotent without shipping another project's compiled bundle
 *    in this repository.
 *  - **A real bundle, when one is reachable.** Point `WORKBUDDY_PRISTINE` at an
 *    unpatched `dsh-workbuddy/lib/index.js` (CI downloads the release tarball)
 *    and the transforms are applied to a copy; the result must parse and every
 *    transform must report `applied`. Skipped, with a message, otherwise.
 */
import assert from 'node:assert/strict'
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { AnchorError, TRANSFORMS, applyTransform, inspectTransform } from '../lib/transforms.mjs'
import { applyTransforms, inspectBundle } from '../lib/patch.mjs'

/** Build a source that holds each anchor of one transform exactly once. */
function syntheticSource(transform) {
  const anchors = Object.values(transform.anchors)
  return `export const synthetic = true\n${anchors.join('\n')}\n`
}

for (const transform of TRANSFORMS) {
  test(`${transform.id}: every anchor is unique in a synthetic source`, () => {
    const report = inspectTransform(transform, syntheticSource(transform))
    assert.deepEqual(
      report.problems,
      [],
      `anchors that are not unique: ${report.problems.map((problem) => `${problem.label}×${problem.count}`).join(', ')}`
    )
    assert.equal(report.state, 'ready')
  })

  test(`${transform.id}: applying writes its marker and becomes idempotent`, () => {
    const source = syntheticSource(transform)
    const patched = applyTransform(transform, source)
    assert.notEqual(patched, source)
    assert.ok(patched.includes(transform.marker))
    assert.equal(inspectTransform(transform, patched).state, 'applied')
  })

  test(`${transform.id}: a moved anchor refuses with its label`, () => {
    const source = syntheticSource(transform)
    const [firstLabel, firstAnchor] = Object.entries(transform.anchors)[0]
    const broken = source.split(firstAnchor).join('/* moved upstream */')
    assert.throws(
      () => applyTransform(transform, broken),
      (error) => error instanceof AnchorError && error.anchorLabel === firstLabel && error.code === 'ANCHOR_MISMATCH'
    )
  })
}

test('contextHeadroom grows windows upward only, and never past 10 percent', () => {
  const transform = TRANSFORMS.find((entry) => entry.id === 'contextHeadroom')
  const patched = applyTransform(transform, syntheticSource(transform))
  assert.match(patched, /function applyContextHeadroom\(upstream, percent\) \{/)
  assert.match(patched, /return Math\.floor\(value \* \(1 \+ pct \/ 100\)\);/)
  assert.match(patched, /return Math\.min\(10, Math\.floor\(value\)\);/)
  assert.match(patched, /case "setContextWindowHeadroom":/)
  assert.match(patched, /CONTEXT_HEADROOM_TIERS = \["0", "5", "10"\]/)
})

test('outputCap lowers max_tokens and never raises it', () => {
  const transform = TRANSFORMS.find((entry) => entry.id === 'outputCap')
  const patched = applyTransform(transform, syntheticSource(transform))
  assert.match(patched, /for \(const field of \["max_tokens", "max_completion_tokens"\]\)/)
  assert.match(patched, /if \(typeof value === "number" && value > ceiling\)/)
  assert.match(patched, /const ceiling = modelId === void 0 \? 0 :/)
})

const pristine = process.env.WORKBUDDY_PRISTINE
const skipReal = pristine === undefined || !existsSync(pristine) ? 'set WORKBUDDY_PRISTINE to an unpatched lib/index.js' : false

test('the real bundle accepts both transforms and the result parses', { skip: skipReal }, async () => {
  const packageDir = await mkdtemp(join(tmpdir(), 'wbkit-real-'))
  await mkdir(join(packageDir, 'lib'), { recursive: true })
  await copyFile(pristine, join(packageDir, 'lib', 'index.js'))
  await writeFile(join(packageDir, 'package.json'), JSON.stringify({ name: 'dsh-workbuddy', version: 'test' }))

  const before = inspectBundle(packageDir)
  assert.equal(before.found, true)
  assert.deepEqual(
    before.transforms.map((entry) => entry.state),
    // 1.0.26 already carries the hostContract fix (upstream 1.0.25), so only the
    // two transforms it predates are pending there.
    ['ready', 'ready', 'applied'],
    `anchors not found: ${before.transforms
      .flatMap((entry) => entry.problems.map((problem) => `${entry.id}/${problem.label}×${problem.count}`))
      .join(', ')}`
  )

  const applied = await applyTransforms(packageDir)
  assert.deepEqual(applied.applied, ['contextHeadroom', 'outputCap'])

  const after = inspectBundle(packageDir)
  assert.deepEqual(after.transforms.map((entry) => entry.state), ['applied', 'applied', 'applied'])
  assert.ok(after.bytes > before.bytes)

  const source = await readFile(join(packageDir, 'lib', 'index.js'), 'utf8')
  assert.ok(source.includes('contextWindowHeadroom:'))
  assert.ok(source.includes('clampOutputTokens('))
})
