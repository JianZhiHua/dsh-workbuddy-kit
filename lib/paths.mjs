/**
 * Where this bundle looks for the things it manages, resolved the way the
 * Harness itself resolves them.
 *
 * Nothing is hard-coded to one deployment: the DSH home comes from `DSH_HOME`,
 * the profile from `DSH_PROFILE_DIR`, and both are overridable per row through
 * the plugin's own config.
 *
 * @module dsh-workbuddy-kit/lib/paths
 */
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

/** The package name of the provider this bundle complements. */
export const WORKBUDDY_PACKAGE = 'dsh-workbuddy'

/** Region identifiers, in the order the card lists them. */
export const REGIONS = ['global', 'cn']

/** Per-region default domain, used when an import entry has none. */
export const DEFAULT_DOMAIN = { global: 'www.workbuddy.ai', cn: 'www.codebuddy.cn' }

/**
 * The Harness home: `$DSH_HOME`, else `~/.dsh`.
 *
 * @param config - optional plugin config with its own `dshHome`.
 * @returns the absolute home directory.
 */
export function resolveDshHome(config = {}) {
  if (typeof config.dshHome === 'string' && config.dshHome.trim() !== '') return resolve(config.dshHome)
  const fromEnv = process.env.DSH_HOME
  if (typeof fromEnv === 'string' && fromEnv.trim() !== '') return resolve(fromEnv)
  return join(homedir(), '.dsh')
}

/**
 * The provider bundle's package directory.
 *
 * An explicit location wins outright, even when it holds no bundle: a row that
 * names a directory is stating where the provider lives, and silently searching
 * elsewhere would patch a different installation than the operator pointed at.
 * Without one, the running profile's `node_modules` is probed, then the working
 * directory's, so a status request can still explain what is missing.
 *
 * @param config - plugin config, optionally with `pluginDir`.
 * @returns the configured directory, or the first existing candidate.
 */
export function resolvePluginDir(config = {}) {
  if (typeof config.pluginDir === 'string' && config.pluginDir.trim() !== '') return resolve(config.pluginDir)
  const fromEnv = process.env.WORKBUDDY_PLUGIN_DIR
  if (typeof fromEnv === 'string' && fromEnv.trim() !== '') return resolve(fromEnv)
  const candidates = []
  const profileDir = process.env.DSH_PROFILE_DIR
  if (typeof profileDir === 'string' && profileDir.trim() !== '') {
    candidates.push(join(resolve(profileDir), 'node_modules', WORKBUDDY_PACKAGE))
  }
  candidates.push(join(process.cwd(), 'node_modules', WORKBUDDY_PACKAGE))
  for (const candidate of candidates) {
    if (existsSync(join(candidate, 'lib', 'index.js'))) return candidate
  }
  return candidates[0] ?? join(process.cwd(), 'node_modules', WORKBUDDY_PACKAGE)
}

/**
 * The plugin-owned credential files of one region.
 *
 * The provider keeps a primary document (the selected account) and a sidecar
 * (`<primary>.accounts.json`) holding every account. Both are written together;
 * writing only one leaves the two out of step.
 *
 * @param home - the Harness home.
 * @param region - `global` or `cn`.
 * @returns the primary and sidecar paths.
 */
export function authPaths(home, region) {
  const primary = join(home, region === 'cn' ? '.workbuddy-cn-auth.json' : '.workbuddy-ai-auth.json')
  return { primary, sidecar: `${primary}.accounts.json` }
}

/**
 * The running Harness version, for the compatibility verdict.
 *
 * `cordis_inspect` is the authoritative source for a human, but a running plugin
 * cannot call it. Three sources are tried in order: an explicit `DSH_VERSION`,
 * the installation directory the web runtime exports to shells, then ordinary
 * module resolution from this package.
 *
 * @returns the version string, or `undefined` when none is readable.
 */
export function resolveRuntimeVersion() {
  const fromEnv = process.env.DSH_VERSION
  if (typeof fromEnv === 'string' && fromEnv.trim() !== '') return fromEnv.trim()
  const install = process.env.DSH_INSTALL_DIR
  if (typeof install === 'string' && install.trim() !== '') {
    const version = readPackageVersion(join(resolve(install), 'package.json'))
    if (version !== undefined) return version
  }
  try {
    const require = createRequire(import.meta.url)
    return readPackageVersion(require.resolve('@deepseek-ai/dsh/package.json'))
  } catch {
    return undefined
  }
}

/**
 * Read the `version` field of one manifest.
 *
 * @param manifestPath - absolute path of a `package.json`.
 * @returns the version, or `undefined`.
 */
function readPackageVersion(manifestPath) {
  try {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    return typeof manifest.version === 'string' ? manifest.version : undefined
  } catch {
    return undefined
  }
}
