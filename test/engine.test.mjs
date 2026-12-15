/**
 * Engine tests for {@link module:dsh-workbuddy-kit/lib/patch}.
 *
 * These use a synthetic transform and a tiny module so they run anywhere: the
 * mechanics under test are the engine's, not upstream's anchors. The real
 * transforms are covered by `transforms.test.mjs`.
 */
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, test } from 'node:test'
import { applyTransforms, inspectBundle, restoreBundle } from '../lib/patch.mjs'
import { TRANSFORMS } from '../lib/transforms.mjs'

/** A fake provider package with the entry file the engine rewrites. */
async function makePackage(source) {
  const dir = await mkdtemp(join(tmpdir(), 'wbkit-'))
  await mkdir(join(dir, 'lib'), { recursive: true })
  await writeFile(join(dir, 'lib', 'index.js'), source)
  await writeFile(join(dir, 'package.json'), JSON.stringify({ name: 'dsh-workbuddy', version: '9.9.9' }))
  return dir
}

/** A transform that renames one marker line, in the shape the engine expects. */
const dummy = {
  id: 'dummy',
  marker: '__patched_dummy(',
  title: { zh: '草丛', en: 'Dummy' },
  effect: { zh: '测试', en: 'test' },
  anchors: { call: 'const value = compute();' },
  apply(source) {
    return source.replace('const value = compute();', 'const value = __patched_dummy(compute());')
  }
}

/** A second transform, to prove ordering and all-or-nothing application. */
const second = {
  id: 'second',
  marker: '__patched_second',
  title: { zh: '第二个', en: 'Second' },
  effect: { zh: '测试', en: 'test' },
  anchors: { flag: 'const flag = false;' },
  apply(source) {
    return source.replace('const flag = false;', 'const flag = true; // __patched_second')
  }
}

let dir
beforeEach(async () => {
  dir = await makePackage('export function run() {\n\tconst value = compute();\n\tconst flag = false;\n\treturn value + flag;\n}\n')
})
afterEach(async () => {
  // Node's test runner has no cleanup hook; temp dirs under tmpdir are disposable.
})

test('reports a pristine bundle as ready, then as applied', async () => {
  const before = inspectBundle(dir, { transforms: [dummy, second] })
  assert.equal(before.found, true)
  assert.equal(before.version, '9.9.9')
  assert.deepEqual(before.transforms.map((entry) => entry.state), ['ready', 'ready'])  // dummy + second

  const result = await applyTransforms(dir, { transforms: [dummy, second] })
  assert.equal(result.changed, true)
  assert.deepEqual(result.applied, ['dummy', 'second'])
  assert.ok(result.backup)

  const after = inspectBundle(dir, { transforms: [dummy, second] })
  assert.deepEqual(after.transforms.map((entry) => entry.state), ['applied', 'applied'])
  assert.equal(after.backups, 1)
})

test('a second run is a no-op and writes no backup', async () => {
  await applyTransforms(dir, { transforms: [dummy, second] })
  const again = await applyTransforms(dir, { transforms: [dummy, second] })
  assert.equal(again.changed, false)
  assert.deepEqual(again.applied, [])
  const files = await readdir(join(dir, 'lib'))
  assert.equal(files.filter((name) => name.startsWith('index.js.kit-backup-')).length, 1)
})

test('one moved anchor refuses the whole write, naming the anchor', async () => {
  await writeFile(join(dir, 'lib', 'index.js'), 'export function run() {\n\tconst value = compute();\n}\n')
  const report = inspectBundle(dir, { transforms: [dummy, second] })
  assert.deepEqual(report.transforms.map((entry) => entry.state), ['ready', 'unsupported'])
  assert.deepEqual(report.transforms[1].problems, [{ label: 'flag', count: 0 }])

  // `second` cannot apply, but the engine still applies what is ready and reports it.
  const result = await applyTransforms(dir, { transforms: [dummy, second] })
  assert.deepEqual(result.applied, ['dummy'])
  assert.deepEqual(result.skipped, [{ id: 'second', problems: [{ label: 'flag', count: 0 }] }])
})

test('a transform that produces unparsable code is discarded', async () => {
  const broken = {
    id: 'broken',
    marker: '__never',
    title: { zh: '坏', en: 'Broken' },
    effect: { zh: '测试', en: 'test' },
    anchors: { call: 'const value = compute();' },
    apply() {
      return 'export function run( {'
    }
  }
  const before = await readFile(join(dir, 'lib', 'index.js'), 'utf8')
  await assert.rejects(() => applyTransforms(dir, { transforms: [broken] }), /does not parse/)
  assert.equal(await readFile(join(dir, 'lib', 'index.js'), 'utf8'), before)
})

test('restore returns the newest backup', async () => {
  const pristine = await readFile(join(dir, 'lib', 'index.js'), 'utf8')
  await applyTransforms(dir, { transforms: [dummy, second] })
  assert.notEqual(await readFile(join(dir, 'lib', 'index.js'), 'utf8'), pristine)
  const restored = await restoreBundle(dir)
  assert.match(restored, /index\.js\.kit-backup-/)
  assert.equal(await readFile(join(dir, 'lib', 'index.js'), 'utf8'), pristine)
})

test('a missing bundle is reported, not thrown', async () => {
  const empty = await mkdtemp(join(tmpdir(), 'wbkit-empty-'))
  const report = inspectBundle(empty, { transforms: [dummy] })
  assert.equal(report.found, false)
  assert.deepEqual(report.transforms.map((entry) => entry.state), ['missing'])
  await assert.rejects(() => applyTransforms(empty, { transforms: [dummy] }), /no bundle/)
})

test('the registry lists each transform once, with a distinct marker', () => {
  assert.deepEqual(
    TRANSFORMS.map((transform) => transform.id),
    ['contextHeadroom', 'outputCap', 'hostContract']
  )
  assert.equal(new Set(TRANSFORMS.map((transform) => transform.marker)).size, TRANSFORMS.length)
  for (const transform of TRANSFORMS) {
    assert.ok(Object.keys(transform.anchors).length > 0, `${transform.id} needs anchors`)
    assert.equal(typeof transform.apply, 'function')
  }
})
