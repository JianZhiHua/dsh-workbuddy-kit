/**
 * Account-document tests.
 *
 * Every case writes into a temporary Harness home, so nothing here can touch a
 * real `$DSH_HOME`.
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import {
  ImportError,
  MAX_IMPORT_ACCOUNTS,
  exportAccounts,
  flattenPayload,
  importEntries,
  normalizeEntry,
  regionForDomain,
  summarizeAccounts
} from '../lib/accounts.mjs'

/** The account id the provider itself would compute. */
function expectedId(region, uid) {
  return `${region}-${createHash('sha256').update(uid).digest('hex').slice(0, 20)}`
}

/** A temp Harness home. */
async function makeHome() {
  const home = await mkdtemp(join(tmpdir(), 'wbkit-home-'))
  await mkdir(home, { recursive: true })
  return home
}

/** A buddy-switch export entry. */
function exportEntry({ uid, nickname, domain, access = 'access-' + uid }) {
  return {
    uid,
    nickname,
    domain,
    access_token: access,
    refresh_token: `refresh-${uid}`,
    expiresAt: 1893456000000,
    auth_raw: { accessToken: access, refreshToken: `refresh-${uid}`, domain },
    profile_raw: { uid, nickname, type: 'personal' }
  }
}

test('an import writes both files of each region and selects the first account', async () => {
  const home = await makeHome()
  const results = await importEntries({
    home,
    entries: [exportEntry({ uid: 'u-global', nickname: '甲', domain: 'www.workbuddy.ai' }), exportEntry({ uid: 'u-cn', nickname: '乙', domain: 'www.codebuddy.cn' })]
  })
  assert.equal(results.length, 2)
  assert.deepEqual(results.map((entry) => entry.region).sort(), ['cn', 'global'])
  for (const entry of results) {
    assert.equal(entry.total, 1)
    assert.equal(entry.added.length, 1)
    assert.ok(existsSync(entry.files.sidecar))
    assert.ok(existsSync(entry.files.primary))
    const primary = JSON.parse(await readFile(entry.files.primary, 'utf8'))
    assert.equal(primary.version, 1)
    assert.ok(primary.credential.accessToken.startsWith('access-'))
  }
  const global = results.find((entry) => entry.region === 'global')
  assert.equal(global.added[0].id, expectedId('global', 'u-global'))
  // The primary document must name the same account the sidecar selected.
  const sidecar = JSON.parse(await readFile(global.files.sidecar, 'utf8'))
  assert.equal(sidecar.selectedAccountId, global.added[0].id)
})

test('re-importing the same account updates it and keeps note and check-in', async () => {
  const home = await makeHome()
  await importEntries({ home, entries: [exportEntry({ uid: 'u1', nickname: '旧名', domain: 'www.workbuddy.ai' })] })
  const sidecarPath = join(home, '.workbuddy-ai-auth.json.accounts.json')
  const doc = JSON.parse(await readFile(sidecarPath, 'utf8'))
  doc.accounts[0].note = '工作号'
  doc.accounts[0].checkinEnabled = true
  await writeFile(sidecarPath, JSON.stringify(doc))

  const results = await importEntries({
    home,
    entries: [exportEntry({ uid: 'u1', nickname: '新名', domain: 'www.workbuddy.ai', access: 'access-rotated' })]
  })
  assert.equal(results[0].added.length, 0)
  assert.equal(results[0].updated.length, 1)
  assert.equal(results[0].total, 1)
  const after = JSON.parse(await readFile(sidecarPath, 'utf8'))
  assert.equal(after.accounts[0].credential.accessToken, 'access-rotated')
  assert.equal(after.accounts[0].credential.nickname, '新名')
  assert.equal(after.accounts[0].note, '工作号')
  assert.equal(after.accounts[0].checkinEnabled, true)
})

test('a forced region overrides the domain', async () => {
  const home = await makeHome()
  const results = await importEntries({
    home,
    region: 'cn',
    entries: [{ access_token: 'a', refresh_token: 'r', uid: 'no-domain' }]
  })
  assert.equal(results[0].region, 'cn')
  assert.ok(existsSync(join(home, '.workbuddy-cn-auth.json.accounts.json')))
})

test('an entry without a token, or without a decidable region, is refused', async () => {
  const home = await makeHome()
  await assert.rejects(
    () => importEntries({ home, entries: [{ nickname: 'no token' }] }),
    (error) => error instanceof ImportError && error.code === 'missing-token'
  )
  await assert.rejects(
    () => importEntries({ home, entries: [{ access_token: 'a', uid: 'u', nickname: 'x' }] }),
    (error) => error instanceof ImportError && error.code === 'unknown-region'
  )
  await assert.rejects(() => importEntries({ home, entries: [] }), (error) => error.code === 'empty')

  const many = Array.from({ length: MAX_IMPORT_ACCOUNTS + 1 }, (_, index) => ({
    access_token: `a${index}`,
    uid: `u${index}`,
    domain: 'www.workbuddy.ai'
  }))
  await assert.rejects(() => importEntries({ home, entries: many }), (error) => error.code === 'too-many')
})

test('a corrupt sidecar is refused instead of overwritten', async () => {
  const home = await makeHome()
  const sidecarPath = join(home, '.workbuddy-ai-auth.json.accounts.json')
  await writeFile(sidecarPath, '{ this is not json')
  await assert.rejects(
    () => importEntries({ home, entries: [exportEntry({ uid: 'u1', nickname: '甲', domain: 'www.workbuddy.ai' })] }),
    (error) => error instanceof ImportError && error.code === 'unreadable-store'
  )
  assert.equal(await readFile(sidecarPath, 'utf8'), '{ this is not json')
})

test('summary lists accounts without any token', async () => {
  const home = await makeHome()
  await importEntries({ home, entries: [exportEntry({ uid: 'u1', nickname: '甲', domain: 'www.workbuddy.ai' })] })
  const summary = summarizeAccounts(home)
  const global = summary.find((entry) => entry.region === 'global')
  assert.equal(global.accounts.length, 1)
  assert.equal(global.accounts[0].nickname, '甲')
  assert.equal(global.accounts[0].selected, true)
  assert.equal(global.accounts[0].expiresAtMs, 1893456000000)
  const text = JSON.stringify(summary)
  assert.ok(!text.includes('access-u1'))
  assert.ok(!text.includes('refresh-u1'))
})

test('a single-account primary document with no sidecar is still listed', async () => {
  const home = await makeHome()
  await writeFile(
    join(home, '.workbuddy-cn-auth.json'),
    JSON.stringify({ version: 1, credential: { accessToken: 'only', refreshToken: '', expiresAtMs: 1, domain: 'www.codebuddy.cn', uid: 'solo', source: 'dsh' } })
  )
  const cn = summarizeAccounts(home).find((entry) => entry.region === 'cn')
  assert.equal(cn.accounts.length, 1)
  assert.equal(cn.accounts[0].uid, 'solo')
  assert.equal(cn.selectedId, expectedId('cn', 'solo'))
})

test('an export round-trips back into the same account ids', async () => {
  const home = await makeHome()
  await importEntries({ home, entries: [exportEntry({ uid: 'u1', nickname: '甲', domain: 'www.workbuddy.ai' })] })
  const exported = exportAccounts(home)
  assert.equal(exported.length, 1)
  assert.equal(exported[0].access_token, 'access-u1')
  assert.equal(exported[0].refresh_token, 'refresh-u1')
  assert.equal(exported[0].region, 'global')
  assert.equal(exported[0].auth_raw.accessToken, 'access-u1')

  const otherHome = await makeHome()
  const results = await importEntries({ home: otherHome, entries: flattenPayload(exported) })
  assert.equal(results[0].region, 'global')
  assert.equal(results[0].added[0].id, expectedId('global', 'u1'))
})

test('the provider file shapes are understood', () => {
  const sidecar = {
    version: 1,
    selectedAccountId: 'global-abc',
    accounts: [{ id: 'global-abc', credential: { accessToken: 'tok', refreshToken: 'r', uid: 'u9', domain: 'www.workbuddy.ai' }, checkinEnabled: true }]
  }
  assert.equal(flattenPayload(sidecar).length, 1)
  const primary = { version: 1, credential: { accessToken: 'tok2', uid: 'u10', domain: 'www.workbuddy.ai' } }
  assert.equal(flattenPayload(primary).length, 1)
  const single = normalizeEntry({ access_token: 'tok3', uid: 'u11', domain: 'www.workbuddy.ai' })
  assert.equal(single.region, 'global')
  assert.equal(single.credential.domain, 'www.workbuddy.ai')
})

test('domains decide the region, including the domestic gateway host', () => {
  assert.equal(regionForDomain('www.codebuddy.cn'), 'cn')
  assert.equal(regionForDomain('copilot.tencent.com'), 'cn')
  assert.equal(regionForDomain('www.workbuddy.ai'), 'global')
  assert.equal(regionForDomain('example.com'), undefined)
})

test('a missing expiry is read from the token itself', () => {
  const payload = Buffer.from(JSON.stringify({ exp: 1893456000 })).toString('base64url')
  const entry = normalizeEntry({ access_token: `header.${payload}.sig`, uid: 'u', domain: 'www.workbuddy.ai' })
  assert.equal(entry.credential.expiresAtMs, 1893456000000)
})
