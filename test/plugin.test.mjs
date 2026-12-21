/**
 * End-to-end tests of the standalone Host row: local routes, Host/Origin trust
 * fence, per-process control key gate, buddy-switch JSON import/export, reload
 * behavior, and config normalization.
 */
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { apply, normalizeConfig } from '../index.js'

/** A fake Cordis context capturing registered routes, child plugins, and cleanups. */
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
      },
      plugin(module) {
        options.mounted?.push(module)
        return options.forkFactory?.()
      }
    },
    dispose() {
      for (const cleanup of cleanups.reverse()) cleanup()
    }
  }
}

const KIT_ROW = {
  entryId: 'workbuddy-kit',
  moduleName: 'dsh-workbuddy-kit',
  enabled: true,
  fiberPhase: 'active',
  patchId: 'workbuddy-kit'
}

function fakePluginManager(options = {}) {
  const calls = []
  const rows = options.rows ?? [KIT_ROW]
  return {
    calls,
    async listPlugins() {
      return rows
    },
    async setPluginEnabled(entryId, enabled) {
      calls.push({ kind: 'plugin', entryId, enabled })
      return { changed: true, application: 'applied', stage: 'enable', target: entryId, enabled }
    }
  }
}

function request(options = {}) {
  const { method = 'GET', headers = {}, body } = options
  const stream = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))])
  stream.method = method
  stream.headers = { host: '127.0.0.1:3080', ...headers }
  stream.url = '/'
  return stream
}

function response() {
  return {
    statusCode: 0,
    headers: {},
    body: '',
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value
    },
    end(chunk) {
      if (chunk !== undefined) this.body += String(chunk)
    },
    json() {
      return JSON.parse(this.body)
    }
  }
}

async function start(options = {}) {
  const home = await mkdtemp(join(tmpdir(), 'wbkit-home-'))
  const pluginManager = fakePluginManager({ rows: options.rows })
  const fake = fakeContext({ pluginManager, mounted: options.mounted, forkFactory: options.forkFactory })
  apply(fake.ctx, {
    dshHome: home,
    allowedHosts: options.allowedHosts ?? [],
    ...options.config
  })
  return {
    home,
    pluginManager,
    statusHandler: fake.routes.get('/plugins/workbuddy-kit/status'),
    actionHandler: fake.routes.get('/plugins/workbuddy-kit/action'),
    dispose: fake.dispose
  }
}

async function readStatus(handler, headers) {
  const res = response()
  await handler(request({ headers }), res)
  assert.equal(res.statusCode, 200)
  return res.json()
}

test('the status route reports the kit, bundled provider, accounts, and a control key', async () => {
  const context = await start()
  try {
    const status = await readStatus(context.statusHandler)
    assert.equal(status.kit.name, 'workbuddy-kit')
    assert.equal(status.provider.version, '1.0.27')
    assert.ok(typeof status.key === 'string' && status.key.length >= 32)
    assert.equal(status.accounts.length, 2)
  } finally {
    context.dispose()
  }
})

test('the action route refuses a missing key and an untrusted host', async () => {
  const context = await start()
  try {
    const status = await readStatus(context.statusHandler)

    const noKey = response()
    await context.actionHandler(request({ method: 'POST', body: { action: 'status' } }), noKey)
    assert.equal(noKey.statusCode, 403)
    assert.equal(noKey.json().error, 'control-key-required')

    const evilHost = response()
    await context.actionHandler(
      request({
        method: 'POST',
        headers: { host: 'evil.example', 'x-workbuddy-kit-key': status.key },
        body: { action: 'status' }
      }),
      evilHost
    )
    assert.equal(evilHost.statusCode, 403)
    assert.equal(evilHost.json().error, 'request-not-trusted')
  } finally {
    context.dispose()
  }
})

test('an allowlisted LAN authority is accepted', async () => {
  const context = await start({ allowedHosts: ['dsh.lan'] })
  try {
    const res = response()
    await context.statusHandler(request({ headers: { host: 'dsh.lan:3080', origin: 'http://dsh.lan:3080' } }), res)
    assert.equal(res.statusCode, 200)
  } finally {
    context.dispose()
  }
})

test('importing buddy-switch JSON writes the account store, reloads the row, and exports cleanly', async () => {
  const context = await start()
  try {
    const { key } = await readStatus(context.statusHandler)

    const importRes = response()
    await context.actionHandler(
      request({
        method: 'POST',
        headers: { 'x-workbuddy-kit-key': key },
        body: {
          action: 'import',
          entries: [
            {
              uid: 'u-cn-1',
              nickname: 'Alice',
              domain: 'www.codebuddy.cn',
              access_token: 'tok-cn',
              refresh_token: 'ref-cn',
              expiresAt: 1900000000000
            },
            {
              uid: 'u-gl-1',
              nickname: 'Bob',
              domain: 'www.workbuddy.ai',
              access_token: 'tok-gl',
              refresh_token: 'ref-gl',
              expiresAt: 1900000000000
            }
          ]
        }
      }),
      importRes
    )
    assert.equal(importRes.statusCode, 200)
    const imported = importRes.json()
    assert.equal(imported.ok, true)
    assert.equal(imported.reload.ok, true)
    assert.equal(context.pluginManager.calls.length, 1)
    assert.equal(context.pluginManager.calls[0].entryId, 'workbuddy-kit')

    const statusAfter = await readStatus(context.statusHandler)
    assert.equal(statusAfter.accounts.find((r) => r.region === 'cn').accounts.length, 1)
    assert.equal(statusAfter.accounts.find((r) => r.region === 'global').accounts.length, 1)
    assert.ok(!JSON.stringify(statusAfter).includes('tok-cn'), 'status never leaks tokens')

    const exportRes = response()
    await context.actionHandler(
      request({
        method: 'POST',
        headers: { 'x-workbuddy-kit-key': key },
        body: { action: 'export' }
      }),
      exportRes
    )
    assert.equal(exportRes.statusCode, 200)
    const exported = exportRes.json()
    assert.equal(exported.ok, true)
    assert.equal(exported.accounts.length, 2)
    assert.equal(exported.accounts.find((a) => a.uid === 'u-cn-1').access_token, 'tok-cn')
  } finally {
    context.dispose()
  }
})

test('a refused import reports its reason code and index', async () => {
  const context = await start()
  try {
    const { key } = await readStatus(context.statusHandler)
    const res = response()
    await context.actionHandler(
      request({
        method: 'POST',
        headers: { 'x-workbuddy-kit-key': key },
        body: { action: 'import', entries: [{ nickname: 'NoToken', domain: 'www.codebuddy.cn' }] }
      }),
      res
    )
    assert.equal(res.statusCode, 400)
    assert.equal(res.json().error, 'missing-token')
    assert.equal(res.json().index, 0)
  } finally {
    context.dispose()
  }
})

test('unknown actions and removed companion/gateway actions return unknown-action cleanly', async () => {
  const context = await start()
  try {
    const { key } = await readStatus(context.statusHandler)
    for (const action of ['patch', 'compat', 'gatewayProbe', 'gatewayApply', 'nonexistent']) {
      const res = response()
      await context.actionHandler(
        request({
          method: 'POST',
          headers: { 'x-workbuddy-kit-key': key },
          body: { action }
        }),
        res
      )
      assert.equal(res.statusCode, 200)
      assert.equal(res.json().ok, false)
      assert.equal(res.json().error, 'unknown-action')
    }
  } finally {
    context.dispose()
  }
})

test('config normalization clamps and keeps only standalone options', () => {
  assert.deepEqual(normalizeConfig(undefined), {
    autoReload: true,
    bodyLimitBytes: 512 * 1024,
    provider: {},
    dshHome: '',
    allowedHosts: []
  })
  const clamped = normalizeConfig({
    mode: 'gateway',
    bodyLimitBytes: 1,
    autoReload: false,
    allowedHosts: [' a ', 3, ''],
    provider: { modelScope: 'free' }
  })
  assert.equal('mode' in clamped, false)
  assert.equal(clamped.bodyLimitBytes, 64 * 1024)
  assert.equal(clamped.autoReload, false)
  assert.deepEqual(clamped.allowedHosts, [' a '])
  assert.deepEqual(clamped.provider, { modelScope: 'free' })
})
