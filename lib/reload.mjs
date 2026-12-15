/**
 * Recomposing the provider after its files or manifest changed.
 *
 * Three different changes need three different things, and conflating them is how
 * a fix silently does nothing:
 *
 *   - **A file change** (our transforms rewriting `lib/index.js`) only takes
 *     effect when the loader imports the module again. Node's ESM cache would
 *     otherwise keep serving the bytes it read at startup.
 *   - **A manifest change** (`engines.dsh`) only takes effect when the bundle
 *     layer is recomposed: the compatibility check happens while composing, so a
 *     row that was never contributed cannot be re-enabled — it does not exist.
 *   - **A credential change** (account import) only takes effect when the plugin
 *     is torn down and re-applied, because it caches the account list in memory
 *     for the life of the instance and would otherwise write that stale list back
 *     over the files we just wrote.
 *
 * The caller therefore asks for "make it live" and this module picks the
 * mechanism from what the loader currently reports, then reads the row back so the
 * card can show whether the provider actually came up.
 *
 * @module dsh-workbuddy-kit/lib/reload
 */

/** How long to wait for the plugin manager's change to be applied. */
const APPLY_TIMEOUT_MS = 20000

/** Pause between disabling and re-enabling a bundle, so the layer really unloads. */
const BUNDLE_TOGGLE_PAUSE_MS = 150

/**
 * Find the provider's loader row through the plugin manager.
 *
 * @param pluginManager - the Host `pluginManager` service.
 * @param packageName - the package name to match.
 * @returns the inventory entry, or `undefined`.
 */
export async function findProviderRow(pluginManager, packageName = 'dsh-workbuddy') {
  const plugins = await pluginManager.listPlugins()
  return plugins.find(
    (entry) =>
      entry.moduleName === packageName ||
      entry.moduleName === `${packageName}/index.js` ||
      entry.moduleName?.startsWith(`${packageName}/`) ||
      entry.entryId === `include:${packageName}`
  )
}

/**
 * The provider row's live phase and diagnostic, as the card reports them.
 *
 * @param pluginManager - the Host `pluginManager` service.
 * @param packageName - the package name to match.
 * @returns `{ present, entryId, phase, diagnostic, enabled }`; never throws.
 */
export async function providerRowStatus(pluginManager, packageName = 'dsh-workbuddy') {
  if (pluginManager === undefined || pluginManager === null) {
    return { present: false, entryId: null, phase: null, diagnostic: 'the plugin manager service is not available', enabled: false }
  }
  try {
    const row = await findProviderRow(pluginManager, packageName)
    if (row === undefined) {
      return {
        present: false,
        entryId: null,
        phase: null,
        diagnostic: 'no loader row: the bundle contributes nothing, which is what an unmet engines.dsh looks like',
        enabled: false
      }
    }
    return {
      present: true,
      entryId: row.entryId ?? null,
      phase: row.fiberPhase ?? null,
      diagnostic: row.diagnostic ?? null,
      enabled: row.enabled === true
    }
  } catch (error) {
    return {
      present: false,
      entryId: null,
      phase: null,
      diagnostic: `reading the plugin list failed: ${error instanceof Error ? error.message : String(error)}`,
      enabled: false
    }
  }
}

/** Wait for one enabling call, bounded. */
function settle(operation, timeoutMs = APPLY_TIMEOUT_MS) {
  return new Promise((resolve) => {
    const deadline = setTimeout(() => resolve(undefined), timeoutMs)
    Promise.resolve()
      .then(operation)
      .then((value) => {
        clearTimeout(deadline)
        resolve(value ?? true)
      })
      .catch((error) => {
        clearTimeout(deadline)
        resolve({ __error: error })
      })
  })
}

/** Turn one settled call into the card's vocabulary. */
function outcome(result, detail) {
  if (result === undefined) return { ok: false, detail: detail ?? 'the reload did not settle in time' }
  if (result !== true && typeof result === 'object' && '__error' in result) {
    const error = /** @type {{ __error: unknown }} */ (result).__error
    return { ok: false, detail: error instanceof Error ? error.message : String(error) }
  }
  const application = typeof result === 'object' && result !== null ? result.application : undefined
  return { ok: application === undefined || application === 'applied', application }
}

/**
 * Recompose one bundle layer: disable it, then enable it again.
 *
 * This is the only mechanism that helps when a manifest edit made rows appear, and
 * the only one that re-reads a manifest at all.
 *
 * @param pluginManager - the Host `pluginManager` service.
 * @param bundleName - the bundle package name.
 * @returns `{ ok, application, detail }`; never throws.
 */
export async function recomposeBundle(pluginManager, bundleName) {
  if (pluginManager === undefined || pluginManager === null) {
    return { ok: false, detail: 'the plugin manager service is not available in this profile' }
  }
  const off = outcome(await settle(() => pluginManager.setBundleEnabled(bundleName, false)), 'disabling the bundle did not settle')
  if (off.ok !== true) return { ok: false, application: off.application, detail: off.detail ?? `disabling ${bundleName} failed: ${off.application ?? 'unknown'}` }
  // The layer's disposals run asynchronously; re-enabling immediately can race
  // them and leave the bundle half-mounted.
  await new Promise((resolve) => setTimeout(resolve, BUNDLE_TOGGLE_PAUSE_MS))
  const on = outcome(await settle(() => pluginManager.setBundleEnabled(bundleName, true)), 'enabling the bundle did not settle')
  return { ok: on.ok === true, application: on.application, detail: on.detail }
}

/**
 * Make the provider's current files and manifest live.
 *
 * A row that exists is recomposed in place (`setPluginEnabled(id, true)` also
 * recomposes an already-enabled row). When no row exists — the bundle is blocked,
 * or its layer was never composed — the bundle layer itself is toggled, which
 * re-runs the compatibility check against the edited manifest.
 *
 * @param pluginManager - the Host `pluginManager` service.
 * @param options - `packageName`, `bundleName`, `timeoutMs`.
 * @returns `{ ok, mechanism, entryId, application, detail, row }`; never throws.
 */
export async function reloadProviderRow(pluginManager, options = {}) {
  const packageName = options.packageName ?? 'dsh-workbuddy'
  const bundleName = options.bundleName ?? packageName
  if (pluginManager === undefined || pluginManager === null) {
    return { ok: false, mechanism: 'none', detail: 'the plugin manager service is not available in this profile' }
  }

  let row
  try {
    row = await findProviderRow(pluginManager, packageName)
  } catch (error) {
    return {
      ok: false,
      mechanism: 'none',
      detail: `reading the plugin list failed: ${error instanceof Error ? error.message : String(error)}`
    }
  }

  let result
  let mechanism
  if (row !== undefined) {
    mechanism = 'row'
    const entryId = row.entryId ?? row.patchId
    if (entryId === undefined) return { ok: false, mechanism, detail: `${packageName} has no reloadable row id` }
    result = {
      ...outcome(await settle(() => pluginManager.setPluginEnabled(entryId, true)), 'the reload did not settle in time'),
      entryId
    }
  } else {
    mechanism = 'bundle'
    result = await recomposeBundle(pluginManager, bundleName)
  }

  const status = await providerRowStatus(pluginManager, packageName)
  return {
    ok: result.ok === true && status.present === true,
    mechanism,
    entryId: status.entryId,
    application: result.application,
    detail: result.detail ?? (status.present ? undefined : status.diagnostic ?? 'the provider did not come back as a loader row'),
    row: status
  }
}
