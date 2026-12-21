/**
 * Vendor-mode tests.
 *
 * The vendored provider itself is a 100 KB compiled bundle whose bare imports
 * only resolve under the Harness loader, so it is not imported here. What is
 * tested is the part that decides *whether* to mount it and how failures are
 * reported — the two ways this can go wrong in a live profile.
 */
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { VENDOR_DIR, mountVendored, vendorInfo } from '../lib/vendor.mjs'

/** This package's directory, from the module's own location. */
const packageDir = fileURLToPath(new URL('..', import.meta.url))

test('the vendored copy is present and self-describing', () => {
  const info = vendorInfo(packageDir)
  assert.equal(info.version, '1.0.27')
  assert.equal(info.license, 'MIT')
  assert.match(info.source, /Faide-cyber\/dsh-workbuddy/)
  assert.deepEqual(info.patches.sort(), ['contextHeadroom', 'hostContract', 'modelSurface', 'outputCap'])

  const entry = join(packageDir, VENDOR_DIR, 'lib', 'index.js')
  assert.ok(existsSync(entry), `${entry} exists`)
  assert.ok(existsSync(join(packageDir, VENDOR_DIR, 'LICENSE')), 'the upstream license travels with the code')
  // The bundle's patch markers must be present in the vendored copy: this mode
  // exists precisely because it ships the fixes, not pristine upstream code.
  const source = readFileSync(entry, 'utf8')
  for (const marker of ['contextWindowHeadroom:', 'clampOutputTokens(', 'requestImageBudgetCount:', 'setModelImages', 'imagesDisabled', 'testModel', 'cnProbeService', 'setModelContextTier', 'thinkingOffDisabled']) {
    assert.ok(source.includes(marker), `vendored bundle carries ${marker}`)
  }
})

test('a legacy external dsh-workbuddy row that is still active blocks the mount', async () => {
  const ctx = { plugin() { throw new Error('ctx.plugin must not be called when a conflicting row is active') } }
  const result = await mountVendored({
    ctx,
    packageDir,
    providerConfig: {},
    conflictRow: { present: true, enabled: true, phase: 'active' }
  })
  assert.equal(result.state, 'skipped')
  assert.match(result.note, /disable or remove/)
})

test('a directory without the vendored entry fails without throwing', async () => {
  const result = await mountVendored({
    ctx: { plugin() {} },
    packageDir: '/nonexistent-package-dir',
    providerConfig: {},
    conflictRow: { present: false, enabled: false }
  })
  assert.equal(result.state, 'failed')
  assert.equal(typeof result.error, 'string')
  assert.ok(result.error.length > 0)
})
