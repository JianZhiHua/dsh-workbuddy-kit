/**
 * One reversible edit of the provider's manifest: its `engines.dsh` range.
 *
 * Why this exists: when `engines.dsh` excludes the running Harness, the loader
 * drops **every row** the bundle contributes. The package still looks installed
 * and enabled; nothing loads, nothing explains it. For a package whose upstream
 * has stopped declaring new Harness versions, the range is the only thing
 * standing between "works" and "silently absent".
 *
 * What this is not: a compatibility claim. It rewrites a declaration, not code.
 * A provider that really uses a removed API will fail *after* loading, which is
 * why the kit reports the row's phase and diagnostic after every reload instead
 * of pretending the job ends here. `setVersionExemption` is the Harness's own
 * mechanism for the same bypass (it needs explicit risk acceptance and a profile
 * write); a manifest edit needs neither, and is undone by restoring the backup.
 *
 * The upper bounds of every alternative are replaced, not the whole range: a
 * lower bound is the upstream's statement about the API it was written against,
 * and widening it downwards is how a plugin gets loaded onto a Harness it never
 * supported.
 *
 * @module dsh-workbuddy-kit/lib/manifest
 */
import { copyFileSync, existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { rename } from 'node:fs/promises'
import { join } from 'node:path'
import { satisfies } from './compat.mjs'

/** Prefix of the manifest backups this module writes. */
const BACKUP_PREFIX = 'package.json.kit-backup-'

/**
 * The provider manifest's path.
 *
 * @param pluginDir - the provider package directory.
 */
export function manifestPath(pluginDir) {
  return join(pluginDir, 'package.json')
}

/**
 * Read the provider manifest.
 *
 * @param pluginDir - the provider package directory.
 * @returns the parsed manifest, or `undefined` when it is absent or unreadable.
 */
export function readManifest(pluginDir) {
  try {
    return JSON.parse(readFileSync(manifestPath(pluginDir), 'utf8'))
  } catch {
    return undefined
  }
}

/**
 * The declared `engines.dsh` range.
 *
 * @param manifest - a parsed manifest.
 * @returns the range, or `undefined`.
 */
export function enginesRange(manifest) {
  return typeof manifest?.engines?.dsh === 'string' ? manifest.engines.dsh : undefined
}

/**
 * Report what the manifest says about the running Harness.
 *
 * @param pluginDir - the provider package directory.
 * @param runtime - the running Harness version, when known.
 * @returns found/version/engines/satisfied plus the backup count.
 */
export function inspectManifest(pluginDir, runtime) {
  const manifest = readManifest(pluginDir)
  const file = manifestPath(pluginDir)
  if (manifest === undefined) {
    return { found: false, file, version: null, engines: null, runtime: runtime ?? null, satisfied: null, backups: manifestBackups(pluginDir).length }
  }
  const engines = enginesRange(manifest) ?? null
  const verdict = engines !== null && typeof runtime === 'string' ? satisfies(runtime, engines) : undefined
  return {
    found: true,
    file,
    version: typeof manifest.version === 'string' ? manifest.version : null,
    engines,
    runtime: runtime ?? null,
    satisfied: verdict === undefined ? null : verdict,
    backups: manifestBackups(pluginDir).length
  }
}

/**
 * Replace every upper bound of a range with a ceiling that accepts `runtime`.
 *
 * `>=0.2.0-rc.2 <0.2.1-0 || >=0.2.1-rc.1 <0.3.0-0` on a 0.3.0 Harness becomes
 * `>=0.2.0-rc.2 <0.4.0-0 || >=0.2.1-rc.1 <0.4.0-0`: each alternative keeps the
 * lower bound its author wrote, and gains the next major as its ceiling.
 *
 * @param range - the declared range.
 * @param runtime - the running Harness version.
 * @returns the widened range, or `undefined` when the runtime does not parse.
 */
export function widenRange(range, runtime) {
  const match = /^v?(\d+)\.(\d+)\./.exec(String(runtime ?? ''))
  if (match === null) return undefined
  const major = Number(match[1])
  const minor = Number(match[2])
  // For 0.x, a breaking change arrives on the minor bump (DSH's own ranges say
  // `<0.3.0-0`, not `<1.0.0-0`), so the ceiling follows that convention.
  const ceiling = major === 0 ? `<0.${minor + 1}.0-0` : `<${major + 1}.0.0-0`
  const alternatives = String(range)
    .split('||')
    .map((alternative) => {
      const tokens = alternative
        .trim()
        .split(/\s+/)
        .filter((token) => token !== '' && !token.startsWith('<') && !token.startsWith('!='))
      // An alternative made only of upper bounds keeps just the new ceiling:
      // "everything below 0.4.0-0" is exactly the widened statement.
      return [...tokens, ceiling].join(' ')
    })
    .filter((alternative) => alternative !== '')
  return alternatives.join(' || ')
}

/**
 * Widen `engines.dsh` when the running Harness is outside it.
 *
 * @param pluginDir - the provider package directory.
 * @param options - `runtime` (required), `now` for a deterministic backup name.
 * @returns the new range and backup path.
 * @throws {Error} when the manifest is unreadable or already satisfied.
 */
export async function relaxEngines(pluginDir, options = {}) {
  const manifest = readManifest(pluginDir)
  if (manifest === undefined) throw new Error(`dsh-workbuddy-kit: no readable manifest at ${manifestPath(pluginDir)}`)
  const current = enginesRange(manifest)
  if (current !== undefined) {
    const verdict = satisfies(options.runtime, current)
    if (verdict === true) return { changed: false, engines: current, backup: undefined }
    if (verdict === undefined) {
      throw new Error(`dsh-workbuddy-kit: cannot evaluate engines.dsh “${current}”, leaving it alone`)
    }
  }
  const widened = widenRange(current ?? `>=${options.runtime}`, options.runtime)
  if (widened === undefined) throw new Error(`dsh-workbuddy-kit: cannot widen engines.dsh without a parsable Harness version`)

  const file = manifestPath(pluginDir)
  const stamp = new Date(options.now ?? Date.now()).toISOString().replace(/[:.]/g, '-')
  const backup = join(pluginDir, `${BACKUP_PREFIX}${stamp}`)
  copyFileSync(file, backup)
  const next = { ...manifest, engines: { ...(manifest.engines ?? {}), dsh: widened } }
  const temp = `${file}.kit-write-${process.pid}.tmp`
  writeFileSync(temp, `${JSON.stringify(next, null, 2)}\n`, { mode: modeOf(file) })
  await rename(temp, file)
  return { changed: true, engines: widened, previous: current ?? null, backup }
}

/**
 * Restore the newest manifest backup.
 *
 * @param pluginDir - the provider package directory.
 * @returns the restored backup path.
 * @throws {Error} when there is no backup.
 */
export async function restoreManifest(pluginDir) {
  const backups = manifestBackups(pluginDir)
  if (backups.length === 0) throw new Error('dsh-workbuddy-kit: no manifest backup to restore')
  const newest = backups[backups.length - 1]
  const file = manifestPath(pluginDir)
  const temp = `${file}.kit-restore-${process.pid}.tmp`
  copyFileSync(newest, temp)
  await rename(temp, file)
  return newest
}

/**
 * The manifest backups this module wrote, oldest first.
 *
 * @param pluginDir - the provider package directory.
 */
export function manifestBackups(pluginDir) {
  try {
    return readdirSync(pluginDir)
      .filter((name) => name.startsWith(BACKUP_PREFIX))
      .sort()
      .map((name) => join(pluginDir, name))
  } catch {
    return []
  }
}

/**
 * The manifest's change stamp, so the watcher notices a reinstall.
 *
 * @param pluginDir - the provider package directory.
 * @returns the stamp, or -1 when the manifest is absent.
 */
export function manifestStamp(pluginDir) {
  try {
    const stat = statSync(manifestPath(pluginDir))
    return stat.mtimeMs + stat.size
  } catch {
    return -1
  }
}

/** Best-effort permission bits of an existing file. */
function modeOf(file) {
  try {
    return statSync(file).mode & 0o777
  } catch {
    return 0o644
  }
}

/** Whether the provider manifest exists at all. */
export function manifestPresent(pluginDir) {
  return existsSync(manifestPath(pluginDir))
}
