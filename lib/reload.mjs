/**
 * Reloading the provider's plugin row after its files changed.
 *
 * Two different changes need two different things, and conflating them is how a
 * patch silently does nothing:
 *
 *   - **A file change** (our transforms rewriting `lib/index.js`) only takes
 *     effect when the loader imports the module again. Node's ESM cache would
 *     otherwise keep serving the bytes it read at startup.
 *   - **A credential change** (account import) only takes effect when the plugin
 *     is torn down and re-applied, because it caches the account list in memory
 *     for the life of the instance and would otherwise write that stale list back
 *     over the files we just wrote.
 *
 * Asking for the row to be enabled when it is already enabled is the documented
 * way to force a recomposition, which re-imports a package whose files changed on
 * disk. `setPluginEnabled` also persists the desire, which is a no-op when the
 * value does not change.
 *
 * @module dsh-workbuddy-kit/lib/reload
 */

/** How long to wait for the plugin manager's change to be applied. */
const APPLY_TIMEOUT_MS = 20000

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
      entry.entryId === packageName
  )
}

/**
 * Recompose the provider's row so freshly written code or credentials load.
 *
 * @param pluginManager - the Host `pluginManager` service.
 * @param options - `packageName`, `timeoutMs`.
 * @returns `{ ok, entryId?, application?, detail? }`; never throws.
 */
export async function reloadProviderRow(pluginManager, options = {}) {
  const packageName = options.packageName ?? 'dsh-workbuddy'
  if (pluginManager === undefined || pluginManager === null) {
    return { ok: false, detail: 'the plugin manager service is not available in this profile' }
  }
  let row
  try {
    row = await findProviderRow(pluginManager, packageName)
  } catch (error) {
    return { ok: false, detail: `reading the plugin list failed: ${error instanceof Error ? error.message : String(error)}` }
  }
  if (row === undefined) {
    return { ok: false, detail: `${packageName} is not installed in this profile, so there is no row to reload` }
  }
  const entryId = row.entryId ?? row.patchId
  if (entryId === undefined) return { ok: false, detail: `${packageName} has no reloadable row id` }

  // Wait for one application before returning: the card reports the outcome, and
  // a caller that stores fresh credentials should know they are live.
  const applied = new Promise((resolve) => {
    const deadline = setTimeout(() => resolve(undefined), options.timeoutMs ?? APPLY_TIMEOUT_MS)
    const settle = (value) => {
      clearTimeout(deadline)
      resolve(value)
    }
    Promise.resolve(pluginManager.setPluginEnabled(entryId, true))
      .then((result) => settle(result ?? true))
      .catch((error) => settle({ __error: error }))
  })
  const result = await applied
  if (result === undefined) return { ok: false, entryId, detail: 'the reload did not settle in time' }
  if (result !== true && typeof result === 'object' && '__error' in result) {
    const error = /** @type {{ __error: unknown }} */ (result).__error
    return { ok: false, entryId, detail: error instanceof Error ? error.message : String(error) }
  }
  const application = typeof result === 'object' && result !== null ? result.application : undefined
  return {
    ok: application === undefined || application === 'applied',
    entryId,
    application,
    detail: application === undefined ? undefined : `row ${entryId}: ${application}`
  }
}
