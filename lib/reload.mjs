/**
 * Reloading the plugin row through the Harness plugin manager when an in-process
 * child-plugin remount is not available.
 *
 * After an account import writes `.workbuddy-*-auth.json(.accounts.json)` on
 * disk, the provider instance still holds its previous account list in memory.
 * Tearing down and re-applying the child plugin (or recomposing this bundle row)
 * forces it to re-read the files from disk.
 *
 * @module dsh-workbuddy-kit/lib/reload
 */

/** How long to wait for the plugin manager's change to be applied. */
const APPLY_TIMEOUT_MS = 20000

/**
 * Find a loader row through the plugin manager.
 *
 * @param pluginManager - the Host `pluginManager` service.
 * @param packageName - the package name to match.
 * @returns the inventory entry, or `undefined`.
 */
export async function findProviderRow(pluginManager, packageName = 'dsh-workbuddy-kit') {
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
 * Check whether a conflicting external row is active.
 *
 * @param pluginManager - the Host `pluginManager` service.
 * @param packageName - the package name to inspect.
 * @returns `{ present, entryId, phase, diagnostic, enabled }`; never throws.
 */
export async function providerRowStatus(pluginManager, packageName = 'dsh-workbuddy') {
  if (pluginManager === undefined || pluginManager === null) {
    return { present: false, entryId: null, phase: null, diagnostic: null, enabled: false }
  }
  try {
    const row = await findProviderRow(pluginManager, packageName)
    if (row === undefined) {
      return { present: false, entryId: null, phase: null, diagnostic: null, enabled: false }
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

/** Turn one settled call into a structured outcome. */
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
 * Reload a plugin row in place through `pluginManager.setPluginEnabled`.
 *
 * @param pluginManager - the Host `pluginManager` service.
 * @param options - `packageName` (default `dsh-workbuddy-kit`).
 * @returns `{ ok, mechanism, entryId, application, detail }`; never throws.
 */
export async function reloadProviderRow(pluginManager, options = {}) {
  const packageName = options.packageName ?? 'dsh-workbuddy-kit'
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

  if (row === undefined) {
    return { ok: false, mechanism: 'none', detail: `${packageName} has no active loader row` }
  }

  const entryId = row.entryId ?? row.patchId
  if (entryId === undefined) return { ok: false, mechanism: 'row', detail: `${packageName} has no reloadable row id` }

  const result = outcome(await settle(() => pluginManager.setPluginEnabled(entryId, true)), 'the reload did not settle in time')
  return {
    ok: result.ok === true,
    mechanism: 'row',
    entryId,
    application: result.application,
    detail: result.detail
  }
}
