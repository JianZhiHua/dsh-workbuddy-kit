/**
 * Tests for the SemVer subset the compatibility verdict needs.
 *
 * The interesting cases are the prerelease ones: `engines.dsh` bounds such as
 * `<0.3.0-0` exist precisely to exclude the whole `0.3.0` line including its
 * prereleases, and a naive numeric comparison gets that backwards.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compareVersions, describeCompatibility, satisfies } from '../lib/compat.mjs'

/** The range dsh-workbuddy 1.0.23–1.0.26 declares. */
const PROVIDER_RANGE = '>=0.2.0-rc.2 <0.2.1-0 || >=0.2.1-rc.1 <0.3.0-0'

test('compares releases and prereleases in SemVer order', () => {
  assert.equal(compareVersions('1.0.0', '1.0.0'), 0)
  assert.equal(compareVersions('1.0.0', '1.0.1'), -1)
  assert.equal(compareVersions('1.10.0', '1.9.0'), 1)
  assert.equal(compareVersions('0.3.0-rc.2', '0.3.0'), -1)
  assert.equal(compareVersions('0.3.0-rc.2', '0.3.0-rc.1'), 1)
  assert.equal(compareVersions('0.3.0-rc.10', '0.3.0-rc.9'), 1)
  assert.equal(compareVersions('0.3.0-rc.2', '0.3.0-0'), 1)
  assert.equal(compareVersions('nonsense', '1.0.0'), undefined)
})

test('evaluates the provider range it was written for', () => {
  assert.equal(satisfies('0.2.0-rc.2', PROVIDER_RANGE), true)
  assert.equal(satisfies('0.2.0-rc.1', PROVIDER_RANGE), false)
  assert.equal(satisfies('0.2.1-rc.1', PROVIDER_RANGE), true)
  assert.equal(satisfies('0.2.1', PROVIDER_RANGE), true)
  assert.equal(satisfies('0.2.9', PROVIDER_RANGE), true)
  assert.equal(satisfies('0.2.1-0', PROVIDER_RANGE), false)
  assert.equal(satisfies('0.3.0-0', PROVIDER_RANGE), false)
  assert.equal(satisfies('0.3.0-rc.2', PROVIDER_RANGE), false)
  assert.equal(satisfies('0.3.0', PROVIDER_RANGE), false)
})

test('evaluates this bundle’s own range on the versions it targets', () => {
  const own = '>=0.2.0-rc.2 <0.4.0-0'
  assert.equal(satisfies('0.2.2', own), true)
  assert.equal(satisfies('0.3.0-rc.2', own), true)
  assert.equal(satisfies('0.4.0-rc.1', own), false)
})

test('an unsupported or malformed range is unknown, never a wrong verdict', () => {
  assert.equal(satisfies('0.3.0-rc.2', '^0.3.0'), undefined)
  assert.equal(satisfies('0.3.0-rc.2', 'workspace:*'), undefined)
  assert.equal(satisfies('0.3.0-rc.2', ''), undefined)
  assert.equal(satisfies('not-a-version', PROVIDER_RANGE), undefined)
  assert.equal(describeCompatibility({ runtime: '0.3.0-rc.2' }).satisfied, null)
  assert.equal(describeCompatibility({ runtime: '0.3.0-rc.2', requirements: PROVIDER_RANGE }).satisfied, false)
  assert.equal(describeCompatibility({ runtime: '0.2.2', requirements: PROVIDER_RANGE }).satisfied, true)
})
