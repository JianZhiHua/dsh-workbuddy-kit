/**
 * Host half of the WorkBuddy Kit bundle.
 *
 * One row, three jobs, all of them things the provider itself cannot do from
 * outside its own bundle:
 *
 * 1. **Keep two known upstream bugs patched** — the context-window headroom and
 *    the output-token clamp (see {@link module:dsh-workbuddy-kit/lib/transforms}
 *    for why each exists). The engine re-applies them after a reinstall and
 *    never writes a file it could not parse.
 * 2. **Import accounts from JSON** into the provider's own store, in the shapes
 *    the buddy-switch app and the provider's files use, then reload the row so
 *    the in-memory list matches the files again.
 * 3. **Serve the card** — a status document and one action endpoint, both behind
 *    the same Host/Origin fence and in-process key the provider's own routes use.
 *
 * No runtime dependencies: this package is installed either as a linked directory
 * with no dependency tree of its own or from a Git spec, so every import here is
 * `node:` or a sibling file.
 *
 * @module dsh-workbuddy-kit
 */
import { readFileSync } from 'node:fs'
import { timingSafeEqual } from 'node:crypto'
import { resolveDshHome, resolvePluginDir, resolveRuntimeVersion } from './lib/paths.mjs'
import { applyTransforms, inspectBundle, installedRequirements, restoreBundle, fileStamp } from './lib/patch.mjs'
import { describeCompatibility } from './lib/compat.mjs'
import { summarizeAccounts, exportAccounts, importEntries, ImportError } from './lib/accounts.mjs'
import {
  inspectManifest,
  manifestStamp,
  relaxEngines,
  restoreManifest
} from './lib/manifest.mjs'
import { providerRowStatus, reloadProviderRow } from './lib/reload.mjs'
import {
  DEFAULT_BODY_LIMIT,
  mintControlKey,
  readJsonBody,
  requestIsTrusted,
  safeMessage,
  sendJson
} from './lib/http.mjs'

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
/** Debounce between a detected bundle change and the repair attempt. */
const REPAIR_DEBOUNCE_MS = 1500
/** Delay before the first repair, so activation never waits on file work. */
const STARTUP_REPAIR_DELAY_MS = 3000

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
 * Resolve the row's config into the values this plugin uses.
 *
 * The row's `config` is plain data (this plugin exports no Config schema on
 * purpose: a schema object would mean a dependency on the Harness's own schema
 * package, which a linked profile install cannot resolve), so every field is
 * validated here and an unusable value falls back to its default.
 *
 * @param raw - the row's config object.
 * @returns normalized settings.
 */
export function normalizeConfig(raw) {
  const source = typeof raw === 'object' && raw !== null ? raw : {}
  return {
    autoRepair: source.autoRepair !== false,
    autoReload: source.autoReload !== false,
    /**
     * Whether an unmet `engines.dsh` is widened automatically.
     *
     * On by default: a dormant provider is the failure this bundle exists to fix,
     * and the edit is reversible (a manifest backup is kept, and the card restores
     * it). Turn it off to make the change an explicit click instead.
     */
    relaxEngines: source.relaxEngines !== false,
    watchIntervalMs: clampInt(source.watchIntervalMs, 2500, 500, 60000),
    bodyLimitBytes: clampInt(source.bodyLimitBytes, DEFAULT_BODY_LIMIT, 64 * 1024, 4 * 1024 * 1024),
    pluginDir: typeof source.pluginDir === 'string' ? source.pluginDir : '',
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
 * Mount the plugin.
 *
 * @param ctx - the Cordis context of this row.
 * @param config - the row's config.
 */
export function apply(ctx, config) {
  const settings = normalizeConfig(config)
  const kit = { version: kitVersion(), startedAt: new Date().toISOString() }
  const controlKey = mintControlKey()
  /** Last reload outcome, so the card can show what actually happened. */
  const lastReload = { at: null, ok: null, mechanism: null, entryId: null, application: null, detail: null }
  /**
   * The provider row as the loader reported it after the last reload.
   *
   * Read lazily on the first status request and refreshed by every reload: asking
   * the plugin manager on every poll would be one list call per card render.
   */
  const lastRow = { status: null }
  /** Cache for {@link currentRow}: the card polls status, the loader is not queried per poll. */
  const rowCache = { at: 0, value: null }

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

  /** Resolved locations, re-read on every use so a config edit applies without a restart. */
  const locations = () => ({
    pluginDir: resolvePluginDir({ pluginDir: settings.pluginDir }),
    home: resolveDshHome({ dshHome: settings.dshHome })
  })

  /** Reload the provider row and remember the outcome. */
  const reloadProvider = async (reason) => {
    if (!settings.autoReload) {
      log(`skipping reload after ${reason}: autoReload is off`)
      return { ok: false, detail: 'autoReload is off in this row’s config' }
    }
    const result = await reloadProviderRow(ctx.get('pluginManager'), { packageName: 'dsh-workbuddy' })
    Object.assign(lastReload, { at: new Date().toISOString(), ...result })
    if (result.row !== undefined) {
      lastRow.status = result.row
      rowCache.at = Date.now()
      rowCache.value = result.row
    }
    if (result.ok) log(`reloaded dsh-workbuddy after ${reason}`)
    else warn(`reloading dsh-workbuddy after ${reason} failed: ${result.detail ?? 'unknown reason'}`)
    return result
  }

  /**
   * The provider row's live status, cached briefly.
   *
   * @returns the row status; never throws.
   */
  const currentRow = async () => {
    if (rowCache.value !== null && Date.now() - rowCache.at < 5000) return rowCache.value
    const status = await providerRowStatus(ctx.get('pluginManager'), 'dsh-workbuddy')
    rowCache.at = Date.now()
    rowCache.value = status
    lastRow.status = status
    return status
  }

  /**
   * Repair whatever the bundle is missing.
   *
   * @param reason - why this ran, for the log.
   * @param options - `force` applies even when autoRepair is off (a card click).
   */
  const repair = async (reason, options = {}) => {
    const { pluginDir } = locations()
    const report = inspectBundle(pluginDir)
    if (!report.found) {
      warn(`no dsh-workbuddy bundle at ${report.file}; nothing to patch`)
      return { ok: false, detail: 'dsh-workbuddy is not installed', report }
    }

    // The manifest comes first: an unmet `engines.dsh` means the loader never
    // contributed a row, so a bundle that is merely "found on disk" is not
    // installed as far as the Harness is concerned — recomposing later with an
    // edited manifest is what makes the row appear at all.
    const runtime = resolveRuntimeVersion()
    const manifest = inspectManifest(pluginDir, runtime)
    let manifestChange
    if (manifest.found && manifest.satisfied === false) {
      if (settings.relaxEngines || options.force === true) {
        log(`widening engines.dsh after ${reason}: ${manifest.engines} does not accept ${runtime}`)
        manifestChange = await relaxEngines(pluginDir, { runtime })
      } else {
        log(`engines.dsh ${manifest.engines} does not accept ${runtime}; relaxEngines is off, leaving it alone`)
      }
    }

    const pending = report.transforms.filter((entry) => entry.state === 'ready')
    const blocked = report.transforms.filter((entry) => entry.state === 'unsupported')
    if (blocked.length > 0) {
      log(
        `no patch applied to: ${blocked
          .map((entry) => `${entry.id} (${entry.problems.map((problem) => `${problem.label}×${problem.count}`).join(', ')})`)
          .join('; ')}`
      )
    }
    if (pending.length === 0) {
      // Nothing to patch, but a manifest edit still has to be made live: the row
      // only exists after the layer is recomposed against the new range.
      const reload = manifestChange?.changed === true ? await reloadProvider('relaxing engines.dsh') : undefined
      return {
        ok: true,
        changed: manifestChange?.changed === true,
        applied: [],
        manifest: manifestChange,
        reload,
        report
      }
    }
    if (!settings.autoRepair && options.force !== true) {
      log(`dsh-workbuddy is missing ${pending.map((entry) => entry.id).join(', ')}; autoRepair is off, leaving it alone`)
      return {
        ok: false,
        changed: manifestChange?.changed === true,
        detail: 'autoRepair is off in this row’s config',
        manifest: manifestChange,
        report
      }
    }
    log(`applying ${pending.map((entry) => entry.id).join(', ')} after ${reason}`)
    // A refused patch must not discard what already succeeded: the manifest edit is
    // committed and reported, and the transform failure rides along as a detail.
    let applied = { changed: false, applied: [], skipped: [], error: undefined }
    try {
      applied = await applyTransforms(pluginDir)
    } catch (error) {
      applied = { changed: false, applied: [], skipped: [], error: safeMessage(error) }
      warn(`patching failed: ${safeMessage(error)}`)
    }
    const reload =
      applied.changed || manifestChange?.changed === true ? await reloadProvider('patching the bundle') : undefined
    return {
      ok: applied.error === undefined,
      ...applied,
      manifest: manifestChange,
      reload,
      report: inspectBundle(pluginDir)
    }
  }

  /** Build the status document the card renders. */
  const statusDocument = (rowStatus) => {
    const { pluginDir, home } = locations()
    const report = inspectBundle(pluginDir)
    const runtimeVersion = resolveRuntimeVersion()
    const manifest = inspectManifest(pluginDir, runtimeVersion)
    const liveRow = rowStatus ?? lastRow.status ?? { present: null, entryId: null, phase: null, diagnostic: null, enabled: null }
    return {
      kit: { name, version: kit.version, startedAt: kit.startedAt, home, pluginDir },
      config: {
        autoRepair: settings.autoRepair,
        autoReload: settings.autoReload,
        relaxEngines: settings.relaxEngines,
        watchIntervalMs: settings.watchIntervalMs,
        allowedHosts: settings.allowedHosts
      },
      provider: {
        found: report.found,
        version: report.version ?? null,
        file: report.file,
        bytes: report.bytes,
        backups: report.backups,
        transforms: report.transforms,
        // A bundle whose `engines.dsh` excludes the running Harness contributes
        // no rows at all: it looks installed, enabled and completely broken.
        // Reporting the verdict here is what turns that into a sentence the card
        // can show, instead of an empty account list.
        compat: describeCompatibility({
          runtime: runtimeVersion,
          requirements: installedRequirements(pluginDir)
        }),
        // What the declaration says, and what the loader actually did with it.
        manifest,
        // The row's live phase: `active` is the only value that means the provider
        // is serving. A successful patch that leaves the row `failed` is not a fix,
        // so the card shows both.
        row: liveRow
      },
      accounts: summarizeAccounts(home),
      reload: { ...lastReload },
      key: controlKey
    }
  }

  // -------------------------------------------------------------------------
  // Routes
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
          sendJson(response, 200, statusDocument(await currentRow()))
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
          sendJson(response, code === 'BODY_TOO_LARGE' ? 413 : 400, { error: code === 'BODY_TOO_LARGE' ? 'body-too-large' : 'invalid-json', detail: safeMessage(error) })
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
   * @returns the JSON payload for the card.
   */
  const runAction = async (body) => {
    const action = typeof body?.action === 'string' ? body.action : ''
    switch (action) {
      case 'import': {
        const { home } = locations()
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
        const { home } = locations()
        const accounts = exportAccounts(home, {
          regions: Array.isArray(body.regions) && body.regions.length > 0 ? body.regions.filter((region) => region === 'cn' || region === 'global') : undefined
        })
        return { ok: true, action, accounts }
      }
      case 'patch': {
        const result = await repair('an explicit request', { force: true })
        return { ok: result.ok !== false, action, ...result }
      }
      case 'restore': {
        const { pluginDir } = locations()
        const restored = await restoreBundle(pluginDir)
        const reload = await reloadProvider('restoring a backup')
        return { ok: true, action, restored, reload, status: statusDocument(await currentRow()) }
      }
      case 'compat': {
        // Widening `engines.dsh` is a declaration change, not a code change: the
        // provider may still fail on a real API break, which is why the reply
        // carries the row's phase instead of a bare "ok".
        const { pluginDir } = locations()
        const runtime = resolveRuntimeVersion()
        const before = inspectManifest(pluginDir, runtime)
        const relaxed = before.satisfied === false ? await relaxEngines(pluginDir, { runtime }) : { changed: false, engines: before.engines }
        const reload = await reloadProvider('relaxing engines.dsh')
        return { ok: true, action, relaxed, reload, status: statusDocument(await currentRow()) }
      }
      case 'restoreManifest': {
        const { pluginDir } = locations()
        const restored = await restoreManifest(pluginDir)
        const reload = await reloadProvider('restoring the manifest backup')
        return { ok: true, action, restored, reload, status: statusDocument(await currentRow()) }
      }
      case 'reload': {
        const reload = await reloadProvider('an explicit request')
        return { ok: reload.ok !== false, action, reload, status: statusDocument(await currentRow()) }
      }
      case 'status':
        return { ok: true, action, status: statusDocument(await currentRow()) }
      default:
        return { ok: false, error: 'unknown-action', detail: `unknown action “${action}”` }
    }
  }

  // -------------------------------------------------------------------------
  // Watcher: a reinstall rewrites lib/index.js wholesale and every patch with it,
  // and it rewrites package.json too — which is where the engines range lives.
  // Both stamps are watched through one combined value.
  // -------------------------------------------------------------------------
  ctx.effect(() => {
    const { pluginDir } = locations()
    const stampOf = () => fileStamp(pluginDir) + manifestStamp(pluginDir) * 31
    let lastStamp = stampOf()
    let timer = null
    let busy = false
    const interval = setInterval(() => {
      const stamp = stampOf()
      if (stamp === lastStamp) return
      lastStamp = stamp
      if (timer !== null) clearTimeout(timer)
      // A reinstall writes the file several times in quick succession; patching
      // mid-write would read a half-written bundle.
      timer = setTimeout(() => {
        timer = null
        if (busy) return
        busy = true
        repair('the bundle changed on disk')
          .catch((error) => warn(`repair threw: ${safeMessage(error)}`))
          .finally(() => {
            busy = false
            lastStamp = stampOf()
          })
      }, REPAIR_DEBOUNCE_MS)
    }, settings.watchIntervalMs)
    interval.unref?.()

    // Startup check: the reinstall may have happened while the Harness was down.
    const startup = setTimeout(() => {
      repair('startup').catch((error) => warn(`startup repair threw: ${safeMessage(error)}`))
    }, STARTUP_REPAIR_DELAY_MS)
    startup.unref?.()

    return () => {
      clearInterval(interval)
      clearTimeout(startup)
      if (timer !== null) clearTimeout(timer)
    }
  }, 'workbuddy-kit: bundle watcher')

  log(
    `ready (v${kit.version}); patches ${settings.autoRepair ? 'auto-apply' : 'manual'}, engines ${settings.relaxEngines ? 'auto-relax' : 'manual'}, reloads ${settings.autoReload ? 'automatic' : 'manual'}`
  )
}
