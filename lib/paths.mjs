/**
 * Path resolution for the Harness home and WorkBuddy account stores.
 *
 * Nothing is hard-coded to one deployment: `$DSH_HOME` is read from config or
 * environment, falling back to `~/.dsh`.
 *
 * @module dsh-workbuddy-kit/lib/paths
 */
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

/** Region identifiers, in the order the UI lists them. */
export const REGIONS = ['global', 'cn']

/** Per-region default domain, used when an import entry has none. */
export const DEFAULT_DOMAIN = { global: 'www.workbuddy.ai', cn: 'www.codebuddy.cn' }

/**
 * The Harness home: `config.dshHome`, else `$DSH_HOME`, else `~/.dsh`.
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
 * The credential files of one region.
 *
 * WorkBuddy keeps a primary document (the selected account) and a sidecar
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
