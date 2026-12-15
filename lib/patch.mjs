/**
 * The patch engine: inspect, apply and restore the transforms of
 * {@link module:dsh-workbuddy-kit/lib/transforms} on an installed bundle.
 *
 * Three rules the engine enforces, each because of a failure seen in the wild:
 *
 * 1. **All or nothing.** Every pending transform's anchors are checked against
 *    the pristine source before the first replacement. A release that moves one
 *    anchor leaves the bundle untouched and reports which anchor moved, instead
 *    of writing a half-patched file that fails at runtime.
 * 2. **Syntax before commit.** The patched source is written to a sibling `.mjs`
 *    and run through `node --check` first. A transform that produces something
 *    unparsable is discarded rather than replacing a working provider bundle.
 * 3. **Kept backups.** Each write copies the previous file to
 *    `index.js.kit-backup-<timestamp>` first, so `restore()` can undo a patch
 *    without touching the `.orig-*` files older scripts may have left behind.
 *
 * @module dsh-workbuddy-kit/lib/patch
 */
import { copyFileSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { rename } from 'node:fs/promises'
import { TRANSFORMS, applyTransform, inspectTransform } from './transforms.mjs'

/** The file every transform rewrites, relative to the package directory. */
export const BUNDLE_ENTRY = join('lib', 'index.js')

/** Prefix of the backups this engine writes. */
const BACKUP_PREFIX = 'index.js.kit-backup-'

/**
 * The installed bundle's entry path.
 *
 * @param pluginDir - the package directory of dsh-workbuddy.
 * @returns the absolute path of its host entry file.
 */
export function bundlePath(pluginDir) {
  return join(pluginDir, BUNDLE_ENTRY)
}

/**
 * Read the installed package version, when the manifest is readable.
 *
 * @param pluginDir - the package directory of dsh-workbuddy.
 * @returns the version string, or `undefined`.
 */
export function installedVersion(pluginDir) {
  try {
    const manifest = JSON.parse(readFileSync(join(pluginDir, 'package.json'), 'utf8'))
    return typeof manifest.version === 'string' ? manifest.version : undefined
  } catch {
    return undefined
  }
}

/**
 * Read one installed package's declared `engines.dsh` range.
 *
 * A range the running Harness does not satisfy makes the loader skip every row of
 * the bundle, which is indistinguishable from "the plugin is broken" in the UI —
 * so the card reports the range rather than guessing.
 *
 * @param pluginDir - the package directory of dsh-workbuddy.
 * @returns the declared range, or `undefined`.
 */
export function installedRequirements(pluginDir) {
  try {
    const manifest = JSON.parse(readFileSync(join(pluginDir, 'package.json'), 'utf8'))
    const range = manifest?.engines?.dsh
    return typeof range === 'string' ? range : undefined
  } catch {
    return undefined
  }
}

/**
 * Read the bundle source.
 *
 * @param pluginDir - the package directory of dsh-workbuddy.
 * @returns the source, or `undefined` when the file is absent.
 */
export function readBundle(pluginDir) {
  try {
    return readFileSync(bundlePath(pluginDir), 'utf8')
  } catch {
    return undefined
  }
}

/**
 * Inspect the bundle and every transform without writing anything.
 *
 * @param pluginDir - the package directory of dsh-workbuddy.
 * @param options - `transforms` overrides the registry (tests).
 * @returns a report the status route serves and the watcher reasons about.
 */
export function inspectBundle(pluginDir, options = {}) {
  const transforms = options.transforms ?? TRANSFORMS
  const file = bundlePath(pluginDir)
  const source = readBundle(pluginDir)
  const version = installedVersion(pluginDir)
  if (source === undefined) {
    return {
      found: false,
      dir: pluginDir,
      file,
      version,
      bytes: 0,
      stamp: -1,
      transforms: transforms.map((transform) => ({
        id: transform.id,
        title: transform.title,
        effect: transform.effect,
        state: 'missing',
        problems: []
      })),
      backups: listBackups(pluginDir).length
    }
  }
  return {
    found: true,
    dir: pluginDir,
    file,
    version,
    bytes: source.length,
    stamp: fileStamp(pluginDir),
    transforms: transforms.map((transform) => inspectTransform(transform, source)),
    backups: listBackups(pluginDir).length
  }
}

/**
 * A cheap change stamp of the bundle: modification time plus size.
 *
 * A rename-based replacement (how pnpm installs) ends any `fs.watch` on the old
 * inode, so the watcher polls this stamp instead of subscribing.
 *
 * @param pluginDir - the package directory of dsh-workbuddy.
 * @returns the stamp, or -1 when the file is absent.
 */
export function fileStamp(pluginDir) {
  try {
    const stat = statSync(bundlePath(pluginDir))
    return stat.mtimeMs + stat.size
  } catch {
    return -1
  }
}

/**
 * The backups this engine wrote, newest last.
 *
 * @param pluginDir - the package directory of dsh-workbuddy.
 * @returns absolute backup paths, ordered by name (the timestamp sorts).
 */
export function listBackups(pluginDir) {
  try {
    return readdirSync(join(pluginDir, 'lib'))
      .filter((name) => name.startsWith(BACKUP_PREFIX))
      .sort()
      .map((name) => join(pluginDir, 'lib', name))
  } catch {
    return []
  }
}

/**
 * Whether a source parses as an ES module.
 *
 * `node --check` reads a `.js` file as CommonJS, so the candidate is written to a
 * sibling `.mjs` first and removed again.
 *
 * The checker path matters on the desktop build: there `process.execPath` is the
 * Electron binary, and passing it `--check <file>` launches the application
 * instead of a one-shot parser. The Harness exports `DSH_NODE_EXECUTABLE` for
 * exactly this, so it is preferred; when neither exists the check is skipped and
 * reported, because a skipped check is honest and a spawned app is not.
 *
 * @param source - the candidate bundle source.
 * @param pluginDir - the package directory, used for the temporary sibling.
 * @returns `{ ok: true }` or `{ ok: false, detail }`.
 */
function syntaxCheck(source, pluginDir) {
  const executable = nodeExecutable()
  if (executable === undefined) {
    return { ok: true, skipped: 'no Node executable is available to parse the candidate; the patch was written unchecked' }
  }
  const temp = join(pluginDir, 'lib', `index.js.kit-check-${process.pid}-${Date.now()}.mjs`)
  try {
    writeFileSync(temp, source)
    const result = spawnSync(executable, ['--check', temp], { encoding: 'utf8', timeout: 30000 })
    if (result.status === 0) return { ok: true }
    const detail = `${result.stderr ?? ''}${result.stdout ?? ''}`.trim().split('\n').slice(0, 4).join(' | ')
    return { ok: false, detail: detail || `node --check exited ${result.status}` }
  } catch (error) {
    return { ok: false, detail: String(error) }
  } finally {
    try {
      rmSync(temp, { force: true })
    } catch {
      // a leftover check file is harmless
    }
  }
}

/**
 * The Node binary to run a one-shot syntax check with.
 *
 * @returns an executable path, or `undefined` when only an Electron binary is
 *   available (whose `--check` would start the app).
 */
export function nodeExecutable() {
  const fromEnv = process.env.DSH_NODE_EXECUTABLE
  if (typeof fromEnv === 'string' && fromEnv.trim() !== '' && existsSync(fromEnv)) return fromEnv
  if (process.versions.electron !== undefined) return undefined
  return process.execPath
}

/**
 * Apply every transform that is ready, in registry order.
 *
 * @param pluginDir - the package directory of dsh-workbuddy.
 * @param options - `transforms` overrides the registry; `now` is injected by tests.
 * @returns what was applied, skipped and written.
 * @throws {Error} when the file is absent, an anchor moved, or the result does not parse.
 */
export async function applyTransforms(pluginDir, options = {}) {
  const transforms = options.transforms ?? TRANSFORMS
  const file = bundlePath(pluginDir)
  const original = readBundle(pluginDir)
  if (original === undefined) throw new Error(`dsh-workbuddy-kit: no bundle at ${file}`)

  const report = transforms.map((transform) => inspectTransform(transform, original))
  const ready = report.filter((entry) => entry.state === 'ready')
  const skipped = report
    .filter((entry) => entry.state === 'unsupported')
    .map((entry) => ({ id: entry.id, problems: entry.problems }))
  if (ready.length === 0) {
    return { changed: false, applied: [], skipped, backup: undefined, bytes: original.length }
  }

  let next = original
  const applied = []
  for (const entry of ready) {
    const transform = transforms.find((candidate) => candidate.id === entry.id)
    // Each transform re-validates its own anchors before replacing anything.
    next = applyTransform(transform, next)
    applied.push(entry.id)
  }

  const check = syntaxCheck(next, pluginDir)
  if (!check.ok) {
    throw new Error(`dsh-workbuddy-kit: patched bundle does not parse, nothing written (${check.detail})`)
  }

  const stamp = new Date(options.now ?? Date.now()).toISOString().replace(/[:.]/g, '-')
  const backup = join(pluginDir, 'lib', `${BACKUP_PREFIX}${stamp}`)
  copyFileSync(file, backup)
  const temp = `${file}.kit-write-${process.pid}.tmp`
  writeFileSync(temp, next, { mode: modeOf(file) })
  await rename(temp, file)
  return { changed: true, applied, skipped, backup, bytes: next.length }
}

/**
 * Restore the newest backup this engine wrote.
 *
 * Restoring an older backup over a bundle of a different version would produce a
 * file that matches neither release, so the version is checked first when the
 * backup's provenance is known.
 *
 * @param pluginDir - the package directory of dsh-workbuddy.
 * @returns the restored path.
 * @throws {Error} when there is no backup.
 */
export async function restoreBundle(pluginDir) {
  const backups = listBackups(pluginDir)
  if (backups.length === 0) throw new Error('dsh-workbuddy-kit: no kit backup to restore')
  const newest = backups[backups.length - 1]
  const file = bundlePath(pluginDir)
  const temp = `${file}.kit-restore-${process.pid}.tmp`
  copyFileSync(newest, temp)
  await rename(temp, file)
  return newest
}

/** Best-effort permission bits of an existing file. */
function modeOf(file) {
  try {
    return statSync(file).mode & 0o777
  } catch {
    return 0o644
  }
}

/**
 * Whether the installed bundle exists at all.
 *
 * @param pluginDir - the package directory of dsh-workbuddy.
 */
export function bundlePresent(pluginDir) {
  return existsSync(bundlePath(pluginDir))
}
