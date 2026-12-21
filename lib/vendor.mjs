/**
 * Bundled provider loader: mounts the self-contained WorkBuddy provider runtime
 * shipped inside this package.
 *
 * The bundled copy in `vendor/workbuddy-1.0.27/lib` ships with all enhancements
 * pre-applied (context headroom, output token clamp, model table surface,
 * clickable context tiers, per-model image switches, real test/speed probes).
 * It is mounted as a child plugin via `ctx.plugin(plugin, providerConfig)`, so
 * this package is completely self-contained with zero external package dependencies.
 *
 * @module dsh-workbuddy-kit/lib/vendor
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

/** The bundled provider directory, relative to this package. */
export const VENDOR_DIR = 'vendor/workbuddy-1.0.27'

/**
 * Read the bundled provider's provenance metadata.
 *
 * @param packageDir - this package's directory.
 * @returns parsed metadata, or `{ version: 'unknown', source: null, license: null, patches: [] }`.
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
 * Import the bundled provider module.
 *
 * @param packageDir - this package's directory.
 * @returns the module namespace.
 */
export function importVendored(packageDir) {
  return import(pathToFileURL(join(packageDir, VENDOR_DIR, 'lib', 'index.js')).href)
}

/**
 * Mount the bundled provider on this row's Cordis context.
 *
 * Returns the Cordis fork (when provided by `ctx.plugin`) so the caller can
 * dispose and re-mount it cleanly in-process after importing accounts.
 *
 * @param options - `ctx`, `packageDir`, `providerConfig`, `conflictRow`.
 * @returns `{ state, version, fork?, note?, error? }`.
 */
export async function mountVendored(options) {
  const { ctx, packageDir, providerConfig, conflictRow } = options
  const info = vendorInfo(packageDir)
  if (conflictRow !== undefined && conflictRow?.present === true && conflictRow?.enabled !== false) {
    return {
      state: 'skipped',
      version: info.version,
      note: 'a legacy dsh-workbuddy plugin row is still enabled; disable or remove it so WorkBuddy Kit can mount cleanly'
    }
  }
  try {
    const module = await importVendored(packageDir)
    const plugin = module?.default ?? module
    if (typeof plugin?.apply !== 'function') {
      return { state: 'failed', version: info.version, error: 'the bundled provider module exports no apply()' }
    }
    const fork = ctx.plugin(plugin, providerConfig ?? {})
    return { state: 'mounted', version: info.version, fork }
  } catch (error) {
    return { state: 'failed', version: info.version, error: error instanceof Error ? error.message : String(error) }
  }
}
