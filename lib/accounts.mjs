/**
 * Account documents: parse what other tools export, merge it into the provider's
 * own store, and read that store back without exposing tokens.
 *
 * The provider already supports several accounts per region; what it lacks is a
 * way to *get them in* without one browser login each. Its store is two files it
 * owns end to end (see {@link module:dsh-workbuddy-kit/lib/paths}):
 *
 *   .workbuddy-ai-auth.json                 `{ version: 1, credential }` — selected account
 *   .workbuddy-ai-auth.json.accounts.json   `{ version: 1, selectedAccountId, accounts: [{ id, credential, note?, checkinEnabled }] }`
 *
 * and `.workbuddy-cn-auth.json` for the domestic region. This module writes both
 * halves of the pair in one lock so the selected account never disagrees with the
 * list, using exactly the provider's own account id, so re-importing the same
 * account updates it instead of duplicating it:
 *
 *   `<region>-<sha256(uid || "domain:accessToken")[0..20]>`
 *
 * After a write the provider still holds the old list in memory and will happily
 * persist it over ours on its next refresh, so a caller must reload its plugin row
 * — {@link module:dsh-workbuddy-kit/lib/reload} does that.
 *
 * @module dsh-workbuddy-kit/lib/accounts
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { DEFAULT_DOMAIN, REGIONS, authPaths } from './paths.mjs'
import { withFileLock, writeFileAtomic } from './atomic.mjs'

/** Most accounts one import request may carry. */
export const MAX_IMPORT_ACCOUNTS = 200

/** Longest account note the provider keeps. */
const ACCOUNT_NOTE_MAX = 200

/** An import request this module refuses, with a machine-readable reason. */
export class ImportError extends Error {
  /**
   * @param code - stable reason code the card maps to a message.
   * @param message - human-readable detail.
   * @param details - extra fields for the response payload.
   */
  constructor(code, message, details = {}) {
    super(message)
    this.name = 'ImportError'
    this.code = code
    Object.assign(this, details)
  }
}

/** First non-empty string. */
function firstText(...values) {
  for (const value of values) {
    if (typeof value === 'string' && value.trim() !== '') return value.trim()
  }
  return undefined
}

/** First finite number. */
function firstNumber(...values) {
  for (const value of values) {
    if (typeof value === 'number' && Number.isFinite(value)) return value
  }
  return undefined
}

/** A plain object (not an array, not null). */
function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * The provider's account id for one credential.
 *
 * @param region - `global` or `cn`.
 * @param credential - a normalized credential.
 * @returns the stable id the provider itself would compute.
 */
export function accountId(region, credential) {
  const seed = credential.uid.trim() !== '' ? credential.uid.trim() : `${credential.domain}:${credential.accessToken}`
  return `${region}-${createHash('sha256').update(seed).digest('hex').slice(0, 20)}`
}

/**
 * Normalize an edition label the way the provider does.
 *
 * @param value - raw label from an export.
 * @returns `personal`, `education`, `unknown`, or undefined.
 */
export function normalizeEdition(value) {
  if (typeof value !== 'string') return undefined
  const normalized = value.trim().toLowerCase()
  if (normalized === 'personal') return 'personal'
  if (normalized === 'education' || normalized === 'ultimate') return 'education'
  if (normalized === 'unknown') return 'unknown'
  return undefined
}

/**
 * The `exp` claim of a JWT, in milliseconds.
 *
 * Exports frequently omit an expiry; the token itself carries one.
 *
 * @param token - a JWT.
 * @returns epoch milliseconds, or undefined.
 */
export function jwtExpiryMs(token) {
  if (typeof token !== 'string') return undefined
  const parts = token.split('.')
  if (parts.length < 2) return undefined
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
    return typeof payload.exp === 'number' && Number.isFinite(payload.exp) ? payload.exp * 1000 : undefined
  } catch {
    return undefined
  }
}

/**
 * The region a domain belongs to.
 *
 * @param domain - a host name.
 * @returns `cn`, `global`, or undefined when the domain names neither.
 */
export function regionForDomain(domain) {
  if (typeof domain !== 'string') return undefined
  const value = domain.toLowerCase()
  if (value.includes('codebuddy.cn') || value.includes('copilot.tencent.com')) return 'cn'
  if (value.includes('workbuddy.ai')) return 'global'
  return undefined
}

/**
 * Flatten every accepted container shape into a list of raw account entries.
 *
 * Accepted, because each is what some tool actually writes:
 *   - the buddy-switch export: a bare array of `{ access_token, refresh_token, uid, nickname, domain, auth_raw, profile_raw }`
 *   - this kit's own export: the same array, or `{ accounts: [...] }`
 *   - the provider's own files: `{ version, accounts: [{ id, credential }] }` and `{ version, credential }`
 *   - a single account object
 *
 * @param payload - the parsed JSON document.
 * @returns raw entries; entries already wrapped as `{ credential }` are unwrapped.
 * @throws {ImportError} when the document holds no account list at all.
 */
export function flattenPayload(payload) {
  if (Array.isArray(payload)) return payload
  if (!isRecord(payload)) throw new ImportError('invalid-json', 'the JSON document is not an object or an array')
  if (Array.isArray(payload.accounts)) return payload.accounts
  if (isRecord(payload.credential)) return [payload]
  // A single flat account object.
  return [payload]
}

/**
 * Build a normalized credential from one raw entry.
 *
 * Field precedence follows the buddy-switch export first, then the provider's own
 * credential shape, then the nested `auth_raw` / `profile_raw` envelopes.
 *
 * @param raw - one entry from {@link flattenPayload}.
 * @param options - `region` forces the region; `index` labels errors.
 * @returns `{ region, credential }`.
 * @throws {ImportError} when the entry has no token or its region is undecidable.
 */
export function normalizeEntry(raw, options = {}) {
  const index = options.index ?? 0
  if (!isRecord(raw)) throw new ImportError('invalid-entry', `account #${index + 1} is not an object`, { index })
  const source = isRecord(raw.credential) ? raw.credential : raw
  const auth = isRecord(source.auth_raw) ? source.auth_raw : {}
  const profile = isRecord(source.profile_raw) ? source.profile_raw : {}

  const accessToken = firstText(source.accessToken, source.access_token, auth.accessToken, auth.access_token)
  if (accessToken === undefined) {
    throw new ImportError('missing-token', `account #${index + 1} has no access token`, { index })
  }
  const refreshToken = firstText(source.refreshToken, source.refresh_token, auth.refreshToken, auth.refresh_token) ?? ''
  const uid = firstText(source.uid, profile.uid, source.id) ?? ''
  const nickname = firstText(source.nickname, profile.nickname, source.name)
  const declaredDomain = firstText(source.domain, auth.domain, profile.domain)
  const expiresAtMs =
    firstNumber(source.expiresAtMs, source.expiresAt, source.expires_at) ?? jwtExpiryMs(accessToken) ?? 0
  const refreshExpiresAtMs = firstNumber(source.refreshExpiresAtMs, source.refreshExpiresAt)
  const edition = normalizeEdition(firstText(source.edition, source.type, source.accountType, profile.type, profile.accountType))
  const enterpriseId = firstText(source.enterpriseId, profile.enterpriseId)

  const region = options.region ?? regionForDomain(declaredDomain) ?? regionForDomain(auth.domain)
  if (region === undefined || !REGIONS.includes(region)) {
    throw new ImportError(
      'unknown-region',
      `account #${index + 1} names no known domain; choose 国内版 or 国际版 for this import`,
      { index, nickname: nickname ?? null }
    )
  }

  const credential = {
    accessToken,
    refreshToken,
    expiresAtMs,
    ...(refreshExpiresAtMs === undefined ? {} : { refreshExpiresAtMs }),
    domain: DEFAULT_DOMAIN[region],
    uid,
    ...(enterpriseId === undefined ? {} : { enterpriseId }),
    ...(nickname === undefined ? {} : { nickname }),
    ...(edition === undefined ? {} : { edition }),
    source: 'dsh'
  }
  return { region, credential }
}

/**
 * Read one region's documents.
 *
 * An unreadable document is never silently replaced: a corrupt sidecar may still
 * hold the only copy of an account, so the caller gets the parse error instead.
 *
 * @param home - the Harness home.
 * @param region - `global` or `cn`.
 * @returns the parsed documents (or null) and any read error.
 */
export function readRegion(home, region) {
  const paths = authPaths(home, region)
  const result = { region, paths, accounts: /** @type {any[]} */ ([]), selectedId: undefined, sidecarExists: false, error: undefined }
  if (existsSync(paths.sidecar)) {
    result.sidecarExists = true
    try {
      const doc = JSON.parse(readFileSync(paths.sidecar, 'utf8'))
      if (!isRecord(doc) || doc.version !== 1 || !Array.isArray(doc.accounts)) {
        throw new Error('sidecar is not a version-1 account document')
      }
      for (const entry of doc.accounts) {
        if (!isRecord(entry) || !isRecord(entry.credential)) continue
        const credential = entry.credential
        if (typeof credential.accessToken !== 'string' || credential.accessToken === '') continue
        const id = typeof entry.id === 'string' && entry.id !== '' ? entry.id : accountId(region, { ...credential, uid: credential.uid ?? '', domain: DEFAULT_DOMAIN[region] })
        result.accounts.push({
          id,
          credential: { ...credential, domain: DEFAULT_DOMAIN[region] },
          ...(typeof entry.note === 'string' ? { note: entry.note } : {}),
          checkinEnabled: entry.checkinEnabled === true
        })
      }
      if (typeof doc.selectedAccountId === 'string') result.selectedId = doc.selectedAccountId
    } catch (error) {
      result.error = `the account sidecar is unreadable, refusing to overwrite it: ${error instanceof Error ? error.message : String(error)}`
    }
  }
  if (!result.error && result.accounts.length === 0 && existsSync(paths.primary)) {
    // A single account may live only in the primary document.
    try {
      const doc = JSON.parse(readFileSync(paths.primary, 'utf8'))
      const credential = isRecord(doc) && isRecord(doc.credential) ? doc.credential : undefined
      if (credential !== undefined && typeof credential.accessToken === 'string' && credential.accessToken !== '') {
        const normalized = { ...credential, domain: DEFAULT_DOMAIN[region] }
        const id = accountId(region, { ...normalized, uid: normalized.uid ?? '' })
        result.accounts.push({ id, credential: normalized, checkinEnabled: false })
        result.selectedId = id
      }
    } catch (error) {
      result.error = `the primary credential file is unreadable: ${error instanceof Error ? error.message : String(error)}`
    }
  }
  return result
}

/**
 * Import entries into one or more regions.
 *
 * Entries are grouped by region, each region is merged once, and both files of
 * that region are written under its own writer lock. The previously selected
 * account stays selected when it survives the merge; otherwise the first account
 * is selected, exactly as the provider does.
 *
 * @param options - `home`, `entries` (raw), `region` (forced, optional), `now`.
 * @returns per-region counts, or a structured refusal.
 */
export async function importEntries(options) {
  const home = options.home
  const rawEntries = options.entries
  if (!Array.isArray(rawEntries) || rawEntries.length === 0) {
    throw new ImportError('empty', 'the request carries no account entries')
  }
  if (rawEntries.length > MAX_IMPORT_ACCOUNTS) {
    throw new ImportError('too-many', `one request may import at most ${MAX_IMPORT_ACCOUNTS} accounts`)
  }

  const grouped = new Map()
  for (const [index, raw] of rawEntries.entries()) {
    const { region, credential } = normalizeEntry(raw, { index, region: options.region })
    const list = grouped.get(region) ?? []
    list.push(credential)
    grouped.set(region, list)
  }

  const results = []
  for (const [region, credentials] of grouped) {
    results.push(await mergeRegion(home, region, credentials))
  }
  return results
}

/**
 * Merge credentials into one region's documents and commit both files.
 *
 * @param home - the Harness home.
 * @param region - `global` or `cn`.
 * @param credentials - normalized credentials to merge.
 * @returns what changed in that region.
 */
async function mergeRegion(home, region, credentials) {
  const paths = authPaths(home, region)
  const before = readRegion(home, region)
  if (before.error !== undefined) throw new ImportError('unreadable-store', before.error)

  const records = new Map(before.accounts.map((entry) => [entry.id, entry]))
  const added = []
  const updated = []
  for (const credential of credentials) {
    const id = accountId(region, credential)
    const existing = records.get(id)
    if (existing === undefined) {
      records.set(id, { id, credential, checkinEnabled: false })
      added.push({ id, nickname: credential.nickname ?? null, uid: credential.uid, expiresAtMs: credential.expiresAtMs, edition: credential.edition ?? 'unknown' })
    } else {
      records.set(id, { ...existing, credential: { ...existing.credential, ...credential } })
      updated.push({ id, nickname: credential.nickname ?? existing.credential.nickname ?? null, uid: credential.uid, expiresAtMs: credential.expiresAtMs, edition: credential.edition ?? 'unknown' })
    }
  }

  const list = [...records.values()]
  const selectedId = list.some((entry) => entry.id === before.selectedId) ? before.selectedId : list[0]?.id
  const selected = list.find((entry) => entry.id === selectedId) ?? list[0]
  const sidecar = {
    version: 1,
    ...(selectedId === undefined ? {} : { selectedAccountId: selectedId }),
    accounts: list
  }

  await withFileLock(paths.primary, async () => {
    await writeFileAtomic(paths.sidecar, `${JSON.stringify(sidecar, null, 2)}\n`, { mode: 0o600, dirMode: 0o700 })
    await writeFileAtomic(paths.primary, `${JSON.stringify({ version: 1, credential: selected?.credential }, null, 2)}\n`, {
      mode: 0o600,
      dirMode: 0o700
    })
  })

  return {
    region,
    added,
    updated,
    total: list.length,
    selectedId: selectedId ?? null,
    files: { primary: paths.primary, sidecar: paths.sidecar }
  }
}

/**
 * Every region's accounts, without tokens, for the status route.
 *
 * @param home - the Harness home.
 * @returns one entry per region plus any read error.
 */
export function summarizeAccounts(home) {
  return REGIONS.map((region) => {
    const state = readRegion(home, region)
    return {
      region,
      exists: state.sidecarExists,
      selectedId: state.selectedId ?? null,
      error: state.error ?? null,
      accounts: state.accounts.map((entry) => ({
        id: entry.id,
        nickname: entry.credential.nickname ?? null,
        uid: entry.credential.uid ?? '',
        edition: normalizeEdition(entry.credential.edition) ?? 'unknown',
        expiresAtMs: typeof entry.credential.expiresAtMs === 'number' ? entry.credential.expiresAtMs : 0,
        selected: entry.id === state.selectedId,
        note: entry.note ?? null,
        checkinEnabled: entry.checkinEnabled === true,
        source: entry.credential.source ?? 'dsh'
      }))
    }
  })
}

/**
 * A token-bearing export in the flat shape the buddy-switch app reads, so
 * accounts can move between the two tools in either direction.
 *
 * @param home - the Harness home.
 * @param options - `regions` limits the export; the default is every region.
 * @returns an array of flat account records.
 */
export function exportAccounts(home, options = {}) {
  const wanted = options.regions ?? REGIONS
  const records = []
  for (const region of wanted) {
    const state = readRegion(home, region)
    for (const entry of state.accounts) {
      const credential = entry.credential
      records.push({
        uid: credential.uid ?? '',
        nickname: credential.nickname ?? '',
        domain: DEFAULT_DOMAIN[region],
        region,
        access_token: credential.accessToken,
        refresh_token: credential.refreshToken ?? '',
        expiresAt: typeof credential.expiresAtMs === 'number' ? credential.expiresAtMs : 0,
        ...(credential.refreshExpiresAtMs === undefined ? {} : { refreshExpiresAt: credential.refreshExpiresAtMs }),
        ...(credential.edition === undefined ? {} : { edition: credential.edition }),
        ...(credential.enterpriseId === undefined ? {} : { enterpriseId: credential.enterpriseId }),
        auth_raw: {
          accessToken: credential.accessToken,
          refreshToken: credential.refreshToken ?? '',
          domain: DEFAULT_DOMAIN[region],
          uid: credential.uid ?? ''
        },
        profile_raw: {
          uid: credential.uid ?? '',
          ...(credential.nickname === undefined ? {} : { nickname: credential.nickname }),
          ...(credential.edition === undefined ? {} : { type: credential.edition }),
          ...(credential.enterpriseId === undefined ? {} : { enterpriseId: credential.enterpriseId })
        },
        ...(entry.note === undefined ? {} : { note: normalizeNote(entry.note) }),
        createdAt: 0
      })
    }
  }
  return records
}

/** Trim and collapse one note, mirroring the provider's own normalization. */
function normalizeNote(value) {
  if (typeof value !== 'string') return undefined
  const note = value.trim().replace(/\s+/gu, ' ')
  return note === '' ? undefined : note.slice(0, ACCOUNT_NOTE_MAX)
}
