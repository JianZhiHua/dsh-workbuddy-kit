/**
 * End-to-end tests of the Host row: the two routes, the key gate, the patch
 * action, the import action and the reload report.
 *
 * A fake Cordis context stands in for the Harness so the real `apply()` runs: the
 * point is the wiring between the routes, the engine and the account documents,
 * which no unit test of one module would catch.
 */
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { apply, normalizeConfig } from '../index.js'

/** A minimal provider package: an entry file whose anchors both transforms match. */
async function makeProviderPackage(patched) {
  const dir = await mkdtemp(join(tmpdir(), 'wbkit-provider-'))
  await mkdir(join(dir, 'lib'), { recursive: true })
  const { TRANSFORMS, applyTransform } = await import('../lib/transforms.mjs')
  let source = `export const synthetic = true\n${TRANSFORMS.map((transform) => Object.values(transform.anchors).join('\n')).join('\n')}\n`
  if (patched) for (const transform of TRANSFORMS) source = applyTransform(transform, source)
  await writeFile(join(dir, 'lib', 'index.js'), source)
  await writeFile(join(dir, 'package.json'), JSON.stringify({ name: 'dsh-workbuddy', version: '1.2.3' }))
  return dir
}

/** A fake Cordis context capturing the registered routes and cleanups. */
function fakeContext(options = {}) {
  const routes = new Map()
  const cleanups = []
  const logs = []
  return {
    routes,
    logs,
    ctx: {
      logger: {
        info: (message) => logs.push(`info ${message}`),
        warn: (message) => logs.push(`warn ${message}`)
      },
      effect(factory) {
        const cleanup = factory()
        if (typeof cleanup === 'function') cleanups.push(cleanup)
        return () => cleanup?.()
      },
      webServer: {
        register(route) {
          routes.set(route.path, route.handler)
          return () => routes.delete(route.path)
        }
      },
      get(name) {
        if (name === 'pluginManager') return options.pluginManager
        return undefined
      }
    },
    dispose() {
      for (const cleanup of cleanups.reverse()) cleanup()
    }
  }
}

/** A fake `pluginManager` that records reload requests. */
function fakePluginManager() {
  const calls = []
  return {
    calls,
    async listPlugins() {
      return [{ entryId: 'llm-workbuddy', moduleName: 'dsh-workbuddy', enabled: true, fiberPhase: 'active' }]
    },
    async setPluginEnabled(entryId, enabled) {
      calls.push({ entryId, enabled })
      return { changed: true, application: 'applied', stage: 'enable', target: entryId, enabled }
    }
  }
}

/** A fake request carrying an optional JSON body. */
function request(options = {}) {
  const { method = "GET", headers = {}, body } = options
  const stream = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))])
  stream.method = method
  stream.headers = { host: '127.0.0.1:3080', ...headers }
  stream.url = '/'
  return stream
}

/** A fake response recording status, headers and body. */
function response() {
  return {
    statusCode: 0,
    headers: {},
    body: '',
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value
    },
    end(chunk) {
      this.body = chunk ?? ''
    },
    json() {
      return JSON.parse(this.body)
    }
  }
}

/** Start the plugin against a fresh provider package and home. */
async function start(options = {}) {
  const pluginDir = options.pluginDir ?? (await makeProviderPackage(options.patched ?? false))
  const home = await mkdtemp(join(tmpdir(), 'wbkit-home-'))
  const pluginManager = fakePluginManager()
  const fake = fakeContext({ pluginManager })
  apply(fake.ctx, {
    autoRepair: false,
    autoReload: true,
    watchIntervalMs: 60000,
    pluginDir,
    dshHome: home,
    ...options.config
  })
  const statusHandler = fake.routes.get('/plugins/workbuddy-kit/status')
  const actionHandler = fake.routes.get('/plugins/workbuddy-kit/action')
  assert.ok(statusHandler, 'status route registered')
  assert.ok(actionHandler, 'action route registered')
  return { fake, pluginManager, pluginDir, home, statusHandler, actionHandler }
}

/** Read the status document. */
async function readStatus(statusHandler) {
  const res = response()
  await statusHandler(request(), res)
  assert.equal(res.statusCode, 200)
  return res.json()
}

test('the status route reports the installed bundle, its transforms and a key', async () => {
  const context = await start()
  const before = await readStatus(context.statusHandler)
  assert.equal(before.provider.found, true)
  assert.equal(before.provider.version, '1.2.3')
  assert.deepEqual(before.provider.transforms.map((entry) => entry.state), ['ready', 'ready'])
  assert.equal(typeof before.key, 'string')
  assert.ok(before.key.length >= 32)
  assert.deepEqual(before.accounts.map((entry) => entry.region), ['global', 'cn'])
  assert.equal(before.config.autoRepair, false)
  // The compatibility verdict is always present; the fake package declares no
  // `engines.dsh`, so the answer is "cannot tell" rather than a guess.
  assert.deepEqual(Object.keys(before.provider.compat).sort(), ['engines', 'runtime', 'satisfied'])
  assert.equal(before.provider.compat.engines, null)
})

const pristine = process.env.WORKBUDDY_PRISTINE
const skipReal = pristine === undefined || !existsSync(pristine) ? 'set WORKBUDDY_PRISTINE to an unpatched lib/index.js' : false

test('the patch action applies both transforms to a real bundle and reloads the row', { skip: skipReal }, async () => {
  const pluginDir = await mkdtemp(join(tmpdir(), 'wbkit-real-provider-'))
  await mkdir(join(pluginDir, 'lib'), { recursive: true })
  await copyFile(pristine, join(pluginDir, 'lib', 'index.js'))
  await writeFile(join(pluginDir, 'package.json'), JSON.stringify({ name: 'dsh-workbuddy', version: '1.0.26' }))
  const context = await start({ pluginDir })
  const before = await readStatus(context.statusHandler)
  assert.deepEqual(before.provider.transforms.map((entry) => entry.state), ['ready', 'ready'])

  const res = response()
  await context.actionHandler(
    request({ method: 'POST', headers: { 'x-workbuddy-kit-key': before.key }, body: { action: 'patch' } }),
    res
  )
  assert.equal(res.statusCode, 200)
  const payload = res.json()
  assert.equal(payload.ok, true)
  assert.deepEqual(payload.applied, ['contextHeadroom', 'outputCap'])
  assert.equal(payload.reload.ok, true)
  assert.equal(payload.reload.entryId, 'llm-workbuddy')
  assert.deepEqual(context.pluginManager.calls, [{ entryId: 'llm-workbuddy', enabled: true }])

  const after = await readStatus(context.statusHandler)
  assert.deepEqual(after.provider.transforms.map((entry) => entry.state), ['applied', 'applied'])
  assert.equal(after.provider.backups, 1)
})

test('the action route refuses a missing key and an untrusted host', async () => {
  const context = await start()
  const noKey = response()
  await context.actionHandler(request({ method: 'POST', body: { action: 'status' } }), noKey)
  assert.equal(noKey.statusCode, 403)
  assert.equal(noKey.json().error, 'control-key-required')

  const { key } = await readStatus(context.statusHandler)
  const rebound = response()
  await context.actionHandler(
    request({ method: 'POST', headers: { host: 'evil.example:3080', 'x-workbuddy-kit-key': key }, body: { action: 'status' } }),
    rebound
  )
  assert.equal(rebound.statusCode, 403)
  assert.equal(rebound.json().error, 'request-not-trusted')

  const wrongMethod = response()
  await context.actionHandler(request({ method: 'GET' }), wrongMethod)
  assert.equal(wrongMethod.statusCode, 405)
})

test('an allowlisted LAN authority is accepted', async () => {
  const context = await start({ config: { allowedHosts: ['dsh.example.com'] } })
  const res = response()
  await context.actionHandler(
    request({ method: 'POST', headers: { host: 'dsh.example.com', origin: 'https://dsh.example.com' }, body: { action: 'status' } }),
    res
  )
  assert.equal(res.statusCode, 403) // no key yet
  const { key } = await readStatus(context.statusHandler)
  const allowed = response()
  await context.actionHandler(
    request({ method: 'POST', headers: { host: 'dsh.example.com', origin: 'https://dsh.example.com', 'x-workbuddy-kit-key': key }, body: { action: 'status' } }),
    allowed
  )
  assert.equal(allowed.statusCode, 200)
  assert.equal(allowed.json().ok, true)
})

test('importing accounts writes the provider store and reloads the row', async () => {
  const context = await start()
  const { key } = await readStatus(context.statusHandler)
  const res = response()
  await context.actionHandler(
    request({
      method: 'POST',
      headers: { 'x-workbuddy-kit-key': key },
      body: {
        action: 'import',
        entries: [
          {
            uid: 'u-1',
            nickname: '甲',
            domain: 'www.workbuddy.ai',
            access_token: 'access-1',
            refresh_token: 'refresh-1',
            expiresAt: 1893456000000
          }
        ]
      }
    }),
    res
  )
  assert.equal(res.statusCode, 200)
  const payload = res.json()
  assert.equal(payload.ok, true)
  assert.equal(payload.results[0].region, 'global')
  assert.equal(payload.results[0].added.length, 1)
  assert.equal(payload.reload.ok, true)

  const sidecar = JSON.parse(await readFile(join(context.home, '.workbuddy-ai-auth.json.accounts.json'), 'utf8'))
  assert.equal(sidecar.accounts.length, 1)
  const primary = JSON.parse(await readFile(join(context.home, '.workbuddy-ai-auth.json'), 'utf8'))
  assert.equal(primary.credential.accessToken, 'access-1')

  const status = await readStatus(context.statusHandler)
  const global = status.accounts.find((entry) => entry.region === 'global')
  assert.equal(global.accounts.length, 1)
  assert.equal(global.accounts[0].nickname, '甲')
})

test('a refused import reports its reason code', async () => {
  const context = await start()
  const { key } = await readStatus(context.statusHandler)
  const res = response()
  await context.actionHandler(
    request({ method: 'POST', headers: { 'x-workbuddy-kit-key': key }, body: { action: 'import', entries: [{ uid: 'no-token' }] } }),
    res
  )
  assert.equal(res.statusCode, 400)
  assert.equal(res.json().error, 'missing-token')
})

test('export returns the flat record shape the switch app reads', async () => {
  const context = await start()
  const { key } = await readStatus(context.statusHandler)
  await context.actionHandler(
    request({
      method: 'POST',
      headers: { 'x-workbuddy-kit-key': key },
      body: { action: 'import', entries: [{ uid: 'u-1', nickname: '甲', domain: 'www.workbuddy.ai', access_token: 'access-1', refresh_token: 'r' }] }
    }),
    response()
  )
  const res = response()
  await context.actionHandler(request({ method: 'POST', headers: { 'x-workbuddy-kit-key': key }, body: { action: 'export' } }), res)
  const payload = res.json()
  assert.equal(payload.accounts.length, 1)
  assert.equal(payload.accounts[0].access_token, 'access-1')
  assert.equal(payload.accounts[0].region, 'global')
})

test('an unknown action is reported, not thrown', async () => {
  const context = await start()
  const { key } = await readStatus(context.statusHandler)
  const res = response()
  await context.actionHandler(request({ method: 'POST', headers: { 'x-workbuddy-kit-key': key }, body: { action: 'nope' } }), res)
  assert.equal(res.statusCode, 200)
  assert.equal(res.json().ok, false)
  assert.equal(res.json().error, 'unknown-action')
})

test('a missing provider package is reported without throwing', async () => {
  const empty = await mkdtemp(join(tmpdir(), 'wbkit-none-'))
  const context = await start({ pluginDir: empty })
  const status = await readStatus(context.statusHandler)
  assert.equal(status.provider.found, false)
  assert.deepEqual(status.provider.transforms.map((entry) => entry.state), ['missing', 'missing'])
  const res = response()
  await context.actionHandler(request({ method: 'POST', headers: { 'x-workbuddy-kit-key': status.key }, body: { action: 'patch' } }), res)
  assert.equal(res.json().ok, false)
})

test('config normalization clamps and defaults', () => {
  assert.deepEqual(normalizeConfig(undefined), {
    autoRepair: true,
    autoReload: true,
    watchIntervalMs: 2500,
    bodyLimitBytes: 512 * 1024,
    pluginDir: '',
    dshHome: '',
    allowedHosts: []
  })
  const clamped = normalizeConfig({ watchIntervalMs: 1, bodyLimitBytes: 1, allowedHosts: [' a ', 3, ''] })
  assert.equal(clamped.watchIntervalMs, 500)
  assert.equal(clamped.bodyLimitBytes, 64 * 1024)
  assert.deepEqual(clamped.allowedHosts, [' a '])
  assert.equal(normalizeConfig({ autoRepair: false, autoReload: false }).autoRepair, false)
})
