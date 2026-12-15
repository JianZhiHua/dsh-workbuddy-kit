/**
 * Tests for the one manifest edit: widening `engines.dsh`.
 *
 * The provider's real range is the fixture: `>=0.2.0-rc.2 <0.2.1-0 || >=0.2.1-rc.1 <0.3.0-0`
 * is what upstream declared, and `0.3.0-rc.2` is the Harness that made it dormant.
 */
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import {
  enginesRange,
  inspectManifest,
  manifestBackups,
  manifestPath,
  relaxEngines,
  restoreManifest,
  widenRange
} from '../lib/manifest.mjs'
import { satisfies } from '../lib/compat.mjs'

/** The range dsh-workbuddy 1.0.23–1.0.26 declares. */
const PROVIDER_RANGE = '>=0.2.0-rc.2 <0.2.1-0 || >=0.2.1-rc.1 <0.3.0-0'

/** A fake provider package carrying one engines range. */
async function makePackage(range, extra = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'wbkit-manifest-'))
  await writeFile(
    manifestPath(dir),
    JSON.stringify({ name: 'dsh-workbuddy', version: '1.0.23', engines: { node: '>=22', dsh: range }, ...extra }, null, 2)
  )
  return dir
}

test('widening keeps every lower bound and lifts every ceiling', () => {
  assert.equal(
    widenRange(PROVIDER_RANGE, '0.3.0-rc.2'),
    '>=0.2.0-rc.2 <0.4.0-0 || >=0.2.1-rc.1 <0.4.0-0'
  )
  assert.equal(widenRange('>=1.2.3', '1.4.0'), '>=1.2.3 <2.0.0-0')
  assert.equal(widenRange('<0.3.0-0', '0.3.0-rc.2'), '<0.4.0-0')
  assert.equal(widenRange(PROVIDER_RANGE, 'not-a-version'), undefined)

  // The widened range must accept the running version and keep rejecting the next
  // major, so a future Harness needs its own decision instead of silent passage.
  const widened = widenRange(PROVIDER_RANGE, '0.3.0-rc.2')
  assert.equal(satisfies('0.3.0-rc.2', widened), true)
  assert.equal(satisfies('0.4.0-rc.1', widened), false)
  assert.equal(satisfies('0.2.0-rc.1', widened), false, 'the floor is the upstream author’s statement, not ours to move')
})

test('inspect reports the verdict the loader would apply', async () => {
  const dir = await makePackage(PROVIDER_RANGE)
  const report = inspectManifest(dir, '0.3.0-rc.2')
  assert.equal(report.found, true)
  assert.equal(report.version, '1.0.23')
  assert.equal(report.engines, PROVIDER_RANGE)
  assert.equal(report.satisfied, false)
  assert.equal(report.backups, 0)

  const ok = inspectManifest(dir, '0.2.2')
  assert.equal(ok.satisfied, true)
  assert.equal(inspectManifest(dir, undefined).satisfied, null)
  assert.equal(inspectManifest(join(dir, 'nope'), '0.3.0').found, false)
})

test('relaxEngines rewrites the range, keeps the rest and backs up', async () => {
  const dir = await makePackage(PROVIDER_RANGE, { description: 'keep me' })
  const before = JSON.parse(await readFile(manifestPath(dir), 'utf8'))
  const result = await relaxEngines(dir, { runtime: '0.3.0-rc.2' })
  assert.equal(result.changed, true)
  assert.equal(result.engines, '>=0.2.0-rc.2 <0.4.0-0 || >=0.2.1-rc.1 <0.4.0-0')
  assert.ok(result.backup)

  const after = JSON.parse(await readFile(manifestPath(dir), 'utf8'))
  assert.equal(after.engines.dsh, result.engines)
  assert.equal(after.engines.node, '>=22', 'other engine fields survive')
  assert.equal(after.description, 'keep me', 'unrelated fields survive')
  assert.equal(before.engines.dsh, PROVIDER_RANGE, 'the original object is untouched')

  const backups = await readdir(dir)
  assert.equal(backups.filter((name) => name.startsWith('package.json.kit-backup-')).length, 1)
})

test('relaxEngines is a no-op when the range already accepts the runtime', async () => {
  const dir = await makePackage(PROVIDER_RANGE)
  const result = await relaxEngines(dir, { runtime: '0.2.2' })
  assert.equal(result.changed, false)
  assert.equal(result.backup, undefined)
  assert.equal(manifestBackups(dir).length, 0, 'a satisfied manifest is not backed up or rewritten')
})

test('an unevaluable range is refused instead of guessed', async () => {
  const dir = await makePackage('^0.3.0')
  await assert.rejects(() => relaxEngines(dir, { runtime: '0.3.0-rc.2' }), /cannot evaluate/)
  assert.equal(JSON.parse(await readFile(manifestPath(dir), 'utf8')).engines.dsh, '^0.3.0')
})

test('a missing engines field is added, not invented from nothing', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'wbkit-manifest-'))
  await writeFile(manifestPath(dir), JSON.stringify({ name: 'dsh-workbuddy', version: '1.0.23' }, null, 2))
  assert.equal(enginesRange(JSON.parse(await readFile(manifestPath(dir), 'utf8'))), undefined)
  const result = await relaxEngines(dir, { runtime: '0.3.0-rc.2' })
  assert.equal(result.changed, true)
  assert.equal(result.engines, '>=0.3.0-rc.2 <0.4.0-0')
})

test('restore returns the newest backup', async () => {
  const dir = await makePackage(PROVIDER_RANGE)
  await relaxEngines(dir, { runtime: '0.3.0-rc.2', now: Date.parse('2026-12-15T00:00:00Z') })
  await relaxEngines(dir, { runtime: '0.5.0-rc.1', now: Date.parse('2026-12-15T00:00:01Z') })
  // "Restore" undoes the newest edit, so it lands on the state the second relax
  // started from — not on the pristine manifest, which is the backup before it.
  const restored = await restoreManifest(dir)
  assert.match(restored, /package\.json\.kit-backup-2026-12-15T00-00-01-000Z$/)
  assert.equal(
    JSON.parse(await readFile(manifestPath(dir), 'utf8')).engines.dsh,
    '>=0.2.0-rc.2 <0.4.0-0 || >=0.2.1-rc.1 <0.4.0-0'
  )
  // Restoring is not "pop": the backup stays, so a second restore is idempotent
  // rather than silently walking further back through history.
  const again = await restoreManifest(dir)
  assert.equal(again, restored)
  assert.equal(JSON.parse(await readFile(manifestPath(dir), 'utf8')).engines.dsh, '>=0.2.0-rc.2 <0.4.0-0 || >=0.2.1-rc.1 <0.4.0-0')
  assert.equal(manifestBackups(dir).length, 2)
})

test('restoring without a backup fails loudly', async () => {
  const dir = await makePackage(PROVIDER_RANGE)
  await assert.rejects(() => restoreManifest(dir), /no manifest backup/)
})
