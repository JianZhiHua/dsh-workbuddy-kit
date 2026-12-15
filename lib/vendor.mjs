/**
 * Vendor mode: mount the provider that ships inside this package.
 *
 * The vendored copy in `vendor/workbuddy-<version>/lib` is upstream's compiled
 * host half with this bundle's three fixes already applied to the source, so this
 * mode needs no patching at run time, no `engines.dsh` widening, and no separate
 * `dsh-workbuddy` install. It is the "one command, nothing else" shape.
 *
 * Why mount instead of a second loader row: a package can only contribute rows
 * through its own bundle patch, and a row's module name must be resolvable as a
 * package. The vendored provider is a directory inside this package, not a
 * package, so the honest mechanism is a child plugin: `ctx.plugin(module)` runs
 * the provider's `apply` on a context owned by this row, and the loader maps its
 * bare `@deepseek-ai/*` imports the same way it maps ours.
 *
 * Two guards, because a second registration is not recoverable:
 *   - if a `dsh-workbuddy` loader row is enabled, mounting would register the same
 *     provider ids and the same routes twice (a duplicate route path throws);
 *   - a failed import must degrade to a status message, never take this row down.
 *
 * @module dsh-workbuddy-kit/lib/vendor
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

/** The vendored directory, relative to this package. */
export const VENDOR_DIR = 'vendor/workbuddy-1.0.23'

/**
 * Read the vendored copy's provenance record.
 *
 * @param packageDir - this package's directory.
 * @returns the parsed `VENDOR.json`, or `{ version: 'unknown' }`.
 */
export function vendorInfo(packageDir) {
  try {
    const record = JSON.parse(readFileSync(join(packageDir, VENDOR_DIR, 'VENDOR.json'), 'utf8'))
    return {
      version: typeof record.version === 'string' ? record.version : 'unknown',
      source: typeof record.source === 'string' ? record.source : null,
      license: typeof record.license === 'string' ? record.license : null,
      patches: Array.isArray(record.patches) ? record.patches.map((patch) => patch?.id).filter(Boolean) : []
    }
  } catch {
    return { version: 'unknown', source: null, license: null, patches: [] }
  }
}

/**
 * Import the vendored provider module.
 *
 * @param packageDir - this package's directory.
 * @returns the module namespace.
 * @throws {Error} when the directory is missing or the module does not load.
 */
export function importVendored(packageDir) {
  return import(pathToFileURL(join(packageDir, VENDOR_DIR, 'lib', 'index.js')).href)
}

/**
 * Mount the vendored provider on this row's context.
 *
 * @param options - `ctx`, `packageDir`, `providerConfig`, `rowStatus`.
 * @returns `{ state, version, error? }` where state is `mounted`, `skipped` or `failed`.
 */
export async function mountVendored(options) {
  const { ctx, packageDir, providerConfig, rowStatus } = options
  const info = vendorInfo(packageDir)
  if (rowStatus !== undefined && rowStatus?.present === true && rowStatus?.enabled !== false) {
    return {
      state: 'skipped',
      version: info.version,
      note: 'a dsh-workbuddy loader row is active; disable that bundle to use the bundled provider instead'
    }
  }
  try {
    const module = await importVendored(packageDir)
    const plugin = module?.default ?? module
    if (typeof plugin?.apply !== 'function') {
      return { state: 'failed', version: info.version, error: 'the vendored module exports no apply()' }
    }
    ctx.plugin(plugin, providerConfig ?? {})
    return { state: 'mounted', version: info.version }
  } catch (error) {
    return { state: 'failed', version: info.version, error: error instanceof Error ? error.message : String(error) }
  }
}
