/**
 * Host half of the standalone WorkBuddy Kit bundle.
 *
 * Fully self-contained with zero external plugin or runtime dependencies:
 *
 * 1. **Mounts the bundled WorkBuddy provider** (`vendor/workbuddy-1.0.27/lib`)
 *    directly as a child plugin via `ctx.plugin()`, complete with context
 *    headroom, output token clamping, per-model image switches, clickable
 *    context tiers, and real model test/speed probes.
 * 2. **Imports & exports accounts in JSON** (including `buddy-switch` flat
 *    exports and native WorkBuddy credential files), then reloads the bundled
 *    provider so its in-memory account list immediately matches disk.
 * 3. **Serves two guarded local HTTP routes** (`/plugins/workbuddy-kit/status`
 *    and `/plugins/workbuddy-kit/action`) behind a Host/Origin allowlist and an
 *    in-process random control key.
 *
 * @module dsh-workbuddy-kit
 */
import { readFileSync } from 'node:fs'
import { timingSafeEqual } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { resolveDshHome } from './lib/paths.mjs'
import { summarizeAccounts, exportAccounts, importEntries, ImportError } from './lib/accounts.mjs'
import { providerRowStatus, reloadProviderRow } from './lib/reload.mjs'
import { mountVendored, vendorInfo } from './lib/vendor.mjs'
import {
  DEFAULT_BODY_LIMIT,
  mintControlKey,
  readJsonBody,
  requestIsTrusted,
  safeMessage,
  sendJson
} from './lib/http.mjs'

/** This package's directory, for the bundled provider and manifest. */
const packageDir = fileURLToPath(new URL('.', import.meta.url))

/** Plugin name shown by the loader and in logs. */
export const name = 'workbuddy-kit'

/** The Host services this bundle needs; everything else is optional. */
export const inject = ['webServer']

/** Status route path. */
const STATUS_PATH = '/plugins/workbuddy-kit/status'
/** Action route path. */
const ACTION_PATH = '/plugins/workbuddy-kit/action'
/** Header carrying the per-process key for state-changing requests. */
const KEY_HEADER = 'x-workbuddy-kit-key'

/** Kit version, read from this package's own manifest. */
function kitVersion() {
  try {
    return JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version ?? '0.0.0'
  } catch {
    return '0.0.0'
  }
}

/** Clamp an integer config value. */
function clampInt(value, fallback, min, max) {
  const number = typeof value === 'number' ? value : typeof value === 'string' ? Number.parseInt(value, 10) : Number.NaN
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, Math.trunc(number)))
}

/**
 * Resolve the row's config into normalized settings.
 *
 * @param raw - the row's config object.
 * @returns normalized settings.
 */
export function normalizeConfig(raw) {
  const source = typeof raw === 'object' && raw !== null ? raw : {}
  return {
    autoReload: source.autoReload !== false,
    bodyLimitBytes: clampInt(source.bodyLimitBytes, DEFAULT_BODY_LIMIT, 64 * 1024, 4 * 1024 * 1024),
    /** Config forwarded to the bundled provider. */
    provider: typeof source.provider === 'object' && source.provider !== null ? source.provider : {},
    dshHome: typeof source.dshHome === 'string' ? source.dshHome : '',
    allowedHosts: Array.isArray(source.allowedHosts)
      ? source.allowedHosts.filter((entry) => typeof entry === 'string' && entry.trim() !== '')
      : []
  }
}

/**
 * Constant-time comparison of the request's key against this process's key.
 *
 * @param presented - header value, when present.
 * @param expected - the minted key.
 */
function keyMatches(presented, expected) {
  if (typeof presented !== 'string' || presented.length !== expected.length) return false
  try {
    return timingSafeEqual(Buffer.from(presented), Buffer.from(expected))
  } catch {
    return false
  }
}

/**
 * Mount the standalone WorkBuddy Kit plugin.
 *
 * @param ctx - the Cordis context of this row.
 * @param config - the row's config.
 */
export function apply(ctx, config) {
  const settings = normalizeConfig(config)
  const kit = { version: kitVersion(), startedAt: new Date().toISOString() }
  /** Bundled-provider state, reported by the status document. */
  const provider = { ...vendorInfo(packageDir), state: 'idle', error: null, note: null, at: null }
  /** Active Cordis child fork, if `ctx.plugin` returned a disposable handle. */
  let activeFork = null
  const controlKey = mintControlKey()
  /** Last reload outcome, so the card can report it cleanly. */
  const lastReload = { at: null, ok: null, mechanism: null, entryId: null, application: null, detail: null }

  const log = (message) => {
    try {
      ctx.logger?.info?.(`workbuddy-kit: ${message}`)
    } catch {
      // logging must never break the plugin
    }
  }
  const warn = (message) => {
    try {
      ctx.logger?.warn?.(`workbuddy-kit: ${message}`)
    } catch {
      // logging must never break the plugin
    }
  }

  /** Resolved DSH home directory. */
  const homeDir = () => resolveDshHome({ dshHome: settings.dshHome })

  /**
   * Config forwarded to the bundled provider.
   * Mirrors `allowedHosts` so a LAN/reverse-proxy setup only configures it once.
   */
  function providerSettings() {
    const explicit = settings.provider ?? {}
    if (explicit.allowedHosts !== undefined || settings.allowedHosts.length === 0) return explicit
    return { ...explicit, allowedHosts: settings.allowedHosts }
  }

  /** Last time mounting was attempted, to rate-limit status-triggered retries. */
  const mountAttempts = { at: 0 }

  /**
   * Ensure the bundled provider is mounted. Idempotent once mounted.
   */
  const ensureProvider = async (options = {}) => {
    if (provider.state === 'mounted' && options.force !== true) return provider
    if (!options.force && Date.now() - mountAttempts.at < 10000) return provider
    mountAttempts.at = Date.now()
    const conflictRow = await providerRowStatus(ctx.get('pluginManager'), 'dsh-workbuddy')
    const result = await mountVendored({
      ctx,
      packageDir,
      providerConfig: providerSettings(),
      conflictRow
    })
    activeFork = result.fork ?? null
    Object.assign(provider, {
      state: result.state,
      version: result.version,
      error: result.error ?? null,
      note: result.note ?? null,
      at: new Date().toISOString()
    })
    if (result.state === 'mounted') log(`mounted bundled provider v${provider.version}`)
    else if (result.state === 'failed') warn(`mounting bundled provider failed: ${result.error}`)
    else log(`bundled provider not mounted: ${result.note ?? result.state}`)
    return provider
  }

  /**
   * Reload the bundled provider so its in-memory account store re-reads disk.
   *
   * Prefers disposing and remounting the Cordis child fork directly in-process;
   * falls back to reloading this plugin's own loader row via `pluginManager`.
   */
  const reloadProvider = async (reason) => {
    if (!settings.autoReload && reason !== 'an explicit request') {
      log(`skipping reload after ${reason}: autoReload is off`)
      return { ok: false, mechanism: 'none', detail: 'autoReload is off in this row’s config' }
    }
    if (activeFork !== null && typeof activeFork.dispose === 'function') {
      try {
        await Promise.resolve(activeFork.dispose())
        activeFork = null
        provider.state = 'idle'
        const mounted = await ensureProvider({ force: true })
        const result = {
          ok: mounted.state === 'mounted',
          mechanism: 'fork',
          entryId: name,
          application: mounted.state === 'mounted' ? 'applied' : mounted.state,
          detail: mounted.error ?? mounted.note ?? undefined
        }
        Object.assign(lastReload, { at: new Date().toISOString(), ...result })
        if (result.ok) log(`remounted bundled provider after ${reason}`)
        else warn(`remounting bundled provider after ${reason} failed: ${result.detail ?? 'unknown reason'}`)
        return result
      } catch (error) {
        const result = { ok: false, mechanism: 'fork', entryId: name, application: 'failed', detail: safeMessage(error) }
        Object.assign(lastReload, { at: new Date().toISOString(), ...result })
        warn(`remounting bundled provider after ${reason} threw: ${result.detail}`)
        return result
      }
    }

    const result = await reloadProviderRow(ctx.get('pluginManager'), { packageName: 'dsh-workbuddy-kit' })
    Object.assign(lastReload, { at: new Date().toISOString(), ...result })
    if (result.ok) log(`reloaded workbuddy-kit after ${reason}`)
    else warn(`reloading workbuddy-kit after ${reason} failed: ${result.detail ?? 'unknown reason'}`)
    return result
  }

  /** Build the status document rendered by the browser UI. */
  const statusDocument = () => {
    const home = homeDir()
    return {
      kit: { name, version: kit.version, startedAt: kit.startedAt, home },
      provider: { ...provider },
      config: {
        autoReload: settings.autoReload,
        allowedHosts: settings.allowedHosts
      },
      accounts: summarizeAccounts(home),
      reload: { ...lastReload },
      key: controlKey
    }
  }

  // -------------------------------------------------------------------------
  // Local HTTP routes
  // -------------------------------------------------------------------------
  ctx.effect(() => {
    const disposeStatus = ctx.webServer.register({
      kind: 'exact',
      path: STATUS_PATH,
      handler: async (request, response) => {
        if (request.method !== 'GET' && request.method !== 'HEAD') {
          sendJson(response, 405, { error: 'method not allowed' })
          return
        }
        if (!requestIsTrusted(request, settings.allowedHosts)) {
          sendJson(response, 403, { error: 'request-not-trusted' })
          return
        }
        try {
          await ensureProvider()
          sendJson(response, 200, statusDocument())
        } catch (error) {
          sendJson(response, 500, { error: safeMessage(error) })
        }
      }
    })

    const disposeAction = ctx.webServer.register({
      kind: 'exact',
      path: ACTION_PATH,
      handler: async (request, response) => {
        if (request.method !== 'POST') {
          sendJson(response, 405, { error: 'method not allowed' })
          return
        }
        if (!requestIsTrusted(request, settings.allowedHosts)) {
          sendJson(response, 403, { error: 'request-not-trusted' })
          return
        }
        if (!keyMatches(request.headers[KEY_HEADER], controlKey)) {
          sendJson(response, 403, { error: 'control-key-required' })
          return
        }
        let body
        try {
          body = await readJsonBody(request, settings.bodyLimitBytes)
        } catch (error) {
          const code = /** @type {NodeJS.ErrnoException} */ (error)?.code
          sendJson(response, code === 'BODY_TOO_LARGE' ? 413 : 400, {
            error: code === 'BODY_TOO_LARGE' ? 'body-too-large' : 'invalid-json',
            detail: safeMessage(error)
          })
          return
        }
        try {
          sendJson(response, 200, await runAction(body))
        } catch (error) {
          if (error instanceof ImportError) {
            sendJson(response, 400, { error: error.code, detail: error.message, index: error.index })
            return
          }
          sendJson(response, 500, { error: 'action-failed', detail: safeMessage(error) })
        }
      }
    })

    return () => {
      disposeStatus()
      disposeAction()
    }
  }, 'workbuddy-kit: local routes')

  /**
   * Dispatch one action request.
   *
   * @param body - the parsed request body; `action` selects the operation.
   * @returns the JSON payload for the UI.
   */
  const runAction = async (body) => {
    const action = typeof body?.action === 'string' ? body.action : ''
    switch (action) {
      case 'import': {
        const home = homeDir()
        const entries = Array.isArray(body.entries) ? body.entries : []
        const results = await importEntries({
          home,
          entries,
          region: body.region === 'cn' || body.region === 'global' ? body.region : undefined
        })
        const reload = await reloadProvider('importing accounts')
        return { ok: true, action, results, reload }
      }
      case 'export': {
        const home = homeDir()
        const accounts = exportAccounts(home, {
          regions:
            Array.isArray(body.regions) && body.regions.length > 0
              ? body.regions.filter((region) => region === 'cn' || region === 'global')
              : undefined
        })
        return { ok: true, action, accounts }
      }
      case 'reload': {
        const reload = await reloadProvider('an explicit request')
        return { ok: reload.ok !== false, action, reload, status: statusDocument() }
      }
      case 'status':
        return { ok: true, action, status: statusDocument() }
      default:
        return { ok: false, error: 'unknown-action', detail: `unknown action “${action}”` }
    }
  }

  log(`ready (v${kit.version}); bundled provider v${provider.version}, reloads ${settings.autoReload ? 'automatic' : 'manual'}`)
  void ensureProvider({ force: true }).catch((error) => warn(`provider mount failed: ${safeMessage(error)}`))
}
