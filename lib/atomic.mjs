/**
 * Writer coordination that speaks the same protocol as
 * `@deepseek-ai/dsh-atomic-write`, without importing it.
 *
 * dsh-workbuddy persists its account documents through `withFileLock` +
 * `writeFileAtomic`. This bundle cannot import that package: a profile-installed
 * plugin has no dependency tree of its own, so a bare `@deepseek-ai/*` import
 * would resolve from nowhere. Reimplementing the two halves is therefore the
 * only way to write the *same* files without racing the plugin that owns them.
 *
 * The protocol, read from that package's source:
 *   - the lock is a `wx`-created `<file>.lock` sibling holding the holder's PID;
 *   - a lock whose PID no longer exists is stale and may be taken over;
 *   - a commit is a rename of a same-directory temp file, so readers never
 *     observe a partial document and need no lock at all.
 *
 * @module dsh-workbuddy-kit/lib/atomic
 */
import { randomBytes } from 'node:crypto'
import { lstat, mkdir, open, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

/** First retry delay while waiting for a held lock. */
const LOCK_RETRY_INITIAL_MS = 25
/** Backoff ceiling while waiting for a held lock. */
const LOCK_RETRY_MAX_MS = 250
/** Default deadline for acquiring a lock another process holds. */
export const DEFAULT_LOCK_WAIT_MS = 5000

/** Windows answers a rename against a busy target with one of these. */
const WINDOWS_TRANSIENT_RENAME_ERRORS = new Set(['EACCES', 'EBUSY', 'EPERM'])

/** Whether a rename failure is Windows interference that a retry can clear. */
function isTransientRenameError(error) {
  if (process.platform !== 'win32') return false
  return WINDOWS_TRANSIENT_RENAME_ERRORS.has(/** @type {NodeJS.ErrnoException | null} */ (error)?.code ?? '')
}

/** A lock whose recorded holder process is gone. */
async function isStaleLock(lockPath) {
  let record
  try {
    record = await readFile(lockPath, 'utf8')
  } catch {
    return false
  }
  const pid = Number.parseInt(record.trim(), 10)
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return false
  } catch (error) {
    // ESRCH means the process is gone; EPERM means it exists under another user.
    return /** @type {NodeJS.ErrnoException} */ (error)?.code === 'ESRCH'
  }
}

/** Whether a failed exclusive create means another writer holds the lock. */
async function isLockContention(error, lockPath) {
  const code = /** @type {NodeJS.ErrnoException | null} */ (error)?.code
  if (code === 'EEXIST') return true
  if (code !== 'EPERM') return false
  try {
    await lstat(lockPath)
    return true
  } catch {
    return false
  }
}

/**
 * Run one read-modify-write cycle while holding the writer lock of `filename`.
 *
 * @param filename - the file whose writers this lock serializes.
 * @param operation - the cycle to run while holding it.
 * @param options - `waitMs` bounds the acquisition wait.
 * @returns the operation's result.
 * @throws {Error} `FILE_LOCK_TIMEOUT` when another writer still holds the lock at the deadline.
 */
export async function withFileLock(filename, operation, options = {}) {
  const lockPath = `${filename}.lock`
  const deadline = Date.now() + (options.waitMs ?? DEFAULT_LOCK_WAIT_MS)
  let delay = LOCK_RETRY_INITIAL_MS
  for (;;) {
    try {
      await writeFile(lockPath, `${process.pid}\n`, { mode: 0o600, flag: 'wx' })
      break
    } catch (error) {
      if (!(await isLockContention(error, lockPath))) throw error
      if (await isStaleLock(lockPath)) {
        await rm(lockPath, { force: true })
        continue
      }
    }
    if (Date.now() >= deadline) {
      const timeout = new Error(`atomic: timed out waiting for the writer lock at ${lockPath}`)
      timeout.code = 'FILE_LOCK_TIMEOUT'
      throw timeout
    }
    await new Promise((resolve) => setTimeout(resolve, delay))
    delay = Math.min(delay * 2, LOCK_RETRY_MAX_MS)
  }
  try {
    return await operation()
  } finally {
    await rm(lockPath, { force: true })
  }
}

/**
 * Replace `filename` in one atomic step.
 *
 * The content goes to an exclusively created random-suffix sibling first and is
 * renamed over the target, so a reader sees either the old or the new document
 * and the replacement inode carries exactly `options.mode`. Windows interference
 * is retried a bounded number of times; on any other failure the temp file is
 * removed and the error rethrown.
 *
 * @param filename - final path receiving the content.
 * @param content - complete next file content.
 * @param options - `mode` for the replacement inode and `dirMode` for created parents.
 */
export async function writeFileAtomic(filename, content, options = {}) {
  const mode = options.mode ?? 0o600
  await mkdir(dirname(filename), { recursive: true, mode: options.dirMode ?? 0o700 })
  const temp = `${filename}.kit-tmp-${randomBytes(6).toString('hex')}`
  const handle = await open(temp, 'wx', mode)
  try {
    await handle.writeFile(content, 'utf8')
  } finally {
    await handle.close()
  }
  let delay = 20
  try {
    for (let attempt = 0; ; attempt += 1) {
      try {
        await rename(temp, filename)
        return
      } catch (error) {
        if (!isTransientRenameError(error) || attempt >= 8) throw error
      }
      await new Promise((resolve) => setTimeout(resolve, delay))
      delay = Math.min(delay * 2, 200)
    }
  } catch (error) {
    await rm(temp, { force: true })
    throw error
  }
}
