/**
 * A small SemVer range check for one question the card must answer honestly:
 * does the installed `dsh-workbuddy` accept this Harness version?
 *
 * Why it matters: a bundle whose `engines.dsh` excludes the running Harness is
 * loaded as a bundle but contributes **no rows** — it simply does not run, and
 * nothing in the UI says why. The card is the one place a user looks when
 * WorkBuddy accounts "stopped working after an upgrade", so it has to say
 * "1.0.23 does not accept 0.3.0-rc.2" instead of showing an empty account list.
 *
 * Why not `semver`: this package has no dependency tree of its own (a linked
 * profile install), so a runtime dependency cannot be resolved. The range shapes
 * an `engines.dsh` field actually uses are the comparator subset below; anything
 * outside it answers `undefined` ("cannot tell") instead of a guess.
 *
 * @module dsh-workbuddy-kit/lib/compat
 */

/**
 * Split a version into its numeric core and prerelease identifiers.
 *
 * @param version - a version string such as `0.3.0-rc.2`.
 * @returns `{ parts: [major, minor, patch], prerelease: string[] }`, or undefined.
 */
function parseVersion(version) {
  if (typeof version !== 'string') return undefined
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(version.trim())
  if (match === null) return undefined
  const prerelease = match[4] === undefined ? [] : match[4].split('.')
  return { parts: [Number(match[1]), Number(match[2]), Number(match[3])], prerelease }
}

/**
 * Compare two prerelease identifiers the way SemVer orders them.
 *
 * Numeric identifiers compare numerically and rank below alphanumeric ones;
 * a longer identifier list wins when every shared position is equal.
 *
 * @param left - identifiers of the left version (empty for a release).
 * @param right - identifiers of the right version.
 * @returns -1, 0, or 1.
 */
function comparePrerelease(left, right) {
  if (left.length === 0 && right.length === 0) return 0
  if (left.length === 0) return 1 // a release sorts after its prereleases
  if (right.length === 0) return -1
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const a = left[index]
    const b = right[index]
    if (a === undefined) return -1
    if (b === undefined) return 1
    const numericA = /^\d+$/.test(a)
    const numericB = /^\d+$/.test(b)
    if (numericA && numericB) {
      if (Number(a) !== Number(b)) return Number(a) < Number(b) ? -1 : 1
      continue
    }
    if (numericA) return -1
    if (numericB) return 1
    if (a !== b) return a < b ? -1 : 1
  }
  return 0
}

/**
 * Compare two versions.
 *
 * @param left - version string.
 * @param right - version string.
 * @returns -1, 0, or 1; undefined when either side does not parse.
 */
export function compareVersions(left, right) {
  const a = parseVersion(left)
  const b = parseVersion(right)
  if (a === undefined || b === undefined) return undefined
  for (let index = 0; index < 3; index += 1) {
    if (a.parts[index] !== b.parts[index]) return a.parts[index] < b.parts[index] ? -1 : 1
  }
  return comparePrerelease(a.prerelease, b.prerelease)
}

/**
 * Evaluate one comparator (`>=1.2.3`, `<0.3.0-0`, or a bare exact version).
 *
 * @param version - the version being tested.
 * @param comparator - one comparator token.
 * @returns true, false, or undefined when the token is unsupported or unparsable.
 */
function satisfiesComparator(version, comparator) {
  const match = /^(>=|<=|>|<|=)?\s*(.+)$/.exec(comparator)
  if (match === null) return undefined
  const operator = match[1] ?? '='
  const target = match[2].trim()
  const order = compareVersions(version, target)
  if (order === undefined) return undefined
  switch (operator) {
    case '>=':
      return order >= 0
    case '<=':
      return order <= 0
    case '>':
      return order > 0
    case '<':
      return order < 0
    case '=':
      return order === 0
    default:
      return undefined
  }
}

/**
 * Whether a version satisfies a range.
 *
 * `||` separates alternatives; whitespace inside one alternative means AND.
 * Stars and carets are deliberately unsupported: `engines.dsh` in the packages
 * this bundle knows does not use them, and answering "cannot tell" is better than
 * inventing SemVer's caret rules here.
 *
 * @param version - the running version.
 * @param range - the declared range.
 * @returns true, false, or undefined when the range cannot be evaluated.
 */
export function satisfies(version, range) {
  if (typeof range !== 'string' || range.trim() === '') return undefined
  if (parseVersion(version) === undefined) return undefined
  for (const alternative of range.split('||')) {
    const tokens = alternative.trim().split(/\s+/).filter((token) => token !== '')
    if (tokens.length === 0) continue
    let all = true
    let known = true
    for (const token of tokens) {
      const result = satisfiesComparator(version, token)
      if (result === undefined) {
        known = false
        break
      }
      if (!result) {
        all = false
        break
      }
    }
    if (!known) return undefined
    if (all) return true
  }
  return false
}

/**
 * Summarize the compatibility question for one installed package.
 *
 * @param options - `runtime` (the running Harness version) and `requirements`
 *   (the package's `engines.dsh`, when it declares one).
 * @returns `{ runtime, engines, satisfied }`; `satisfied: null` means the range
 *   is absent or outside the supported subset, not that it failed.
 */
export function describeCompatibility(options) {
  const runtime = typeof options.runtime === 'string' ? options.runtime : undefined
  const engines = typeof options.requirements === 'string' ? options.requirements : undefined
  if (runtime === undefined || engines === undefined) return { runtime: runtime ?? null, engines: engines ?? null, satisfied: null }
  const satisfied = satisfies(runtime, engines)
  return { runtime, engines, satisfied: satisfied === undefined ? null : satisfied }
}
