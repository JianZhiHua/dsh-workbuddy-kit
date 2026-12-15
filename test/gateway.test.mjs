/**
 * Gateway-mode tests: the probe against a real local HTTP server, the provider
 * block it generates, and the profile edit that installs it.
 *
 * The probe is exercised against `node:http` rather than a stubbed `fetch`,
 * because the shape that matters is what an OpenAI-compatible `/v1/models`
 * answer actually looks like on the wire.
 */
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { test } from 'node:test'
import {
  DEFAULT_GATEWAY_BASE,
  DEFAULT_KEY_ENV,
  DEFAULT_PROVIDER_ID,
  normalizeGateway,
  probeGateway,
  providerBlock,
  writeProviderRow
} from '../lib/gateway.mjs'

/** Start one throwaway server answering `/v1/models`. */
async function serveModels(handler) {
  const requests = []
  const server = createServer((request, response) => {
    requests.push({ url: request.url, authorization: request.headers.authorization })
    handler(request, response)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  return {
    baseUrl: `http://127.0.0.1:${port}/v1`,
    requests,
    close: () => new Promise((resolve) => server.close(resolve))
  }
}

test('normalizeGateway defaults to the WorkBuddy gateway and a key name', () => {
  const gateway = normalizeGateway(undefined)
  assert.equal(gateway.baseUrl, DEFAULT_GATEWAY_BASE)
  assert.equal(gateway.apiKeyEnv, DEFAULT_KEY_ENV)
  assert.equal(gateway.providerId, DEFAULT_PROVIDER_ID)
  assert.equal(gateway.api, 'openai-completions')
  assert.equal(gateway.contextWindow, 1048576)
  assert.deepEqual(gateway.models, [])

  const custom = normalizeGateway({
    baseUrl: 'http://192.168.1.9:57891/v1/',
    api: 'openai-responses',
    providerId: 'wb',
    contextWindow: 200000,
    maxTokens: 32000,
    apiKey: ' sk-wb-test '
  })
  assert.equal(custom.baseUrl, 'http://192.168.1.9:57891/v1', 'trailing slashes are stripped')
  assert.equal(custom.api, 'openai-responses')
  assert.equal(custom.providerId, 'wb')
  assert.equal(custom.contextWindow, 200000)
  assert.equal(custom.maxTokens, 32000)
  assert.equal(custom.apiKey, 'sk-wb-test')
})

test('the probe reads model ids from a live OpenAI-compatible answer', async () => {
  const server = await serveModels((request, response) => {
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify({ object: 'list', data: [{ id: 'deepseek-v4.1-flash' }, { id: 'glm-5.4' }, { notAnId: true }] }))
  })
  try {
    const gateway = normalizeGateway({ baseUrl: server.baseUrl, apiKey: 'sk-wb-test' })
    const probe = await probeGateway(gateway)
    assert.equal(probe.ok, true)
    assert.equal(probe.status, 200)
    assert.deepEqual(probe.models, ['deepseek-v4.1-flash', 'glm-5.4'], 'an entry without an id is dropped')
    assert.equal(probe.error, null)
    assert.equal(server.requests.length, 1)
    assert.equal(server.requests[0].url, '/v1/models')
    assert.equal(server.requests[0].authorization, 'Bearer sk-wb-test')
  } finally {
    await server.close()
  }
})

test('a wrong key reads as 401, an absent gateway as an error, neither throws', async () => {
  const server = await serveModels((request, response) => {
    response.writeHead(401, { 'content-type': 'application/json' })
    response.end(JSON.stringify({ error: 'invalid_api_key' }))
  })
  try {
    const probe = await probeGateway(normalizeGateway({ baseUrl: server.baseUrl }))
    assert.equal(probe.ok, false)
    assert.equal(probe.status, 401)
    assert.equal(probe.error, 'HTTP 401')
    assert.deepEqual(probe.models, [])
  } finally {
    await server.close()
  }

  // A closed port: the fetch rejects, and the probe reports it instead of raising.
  const dead = await probeGateway(normalizeGateway({ baseUrl: 'http://127.0.0.1:1/v1' }))
  assert.equal(dead.ok, false)
  assert.equal(dead.status, 0)
  assert.ok(typeof dead.error === 'string' && dead.error.length > 0)
})

test('the generated provider block carries the models the gateway serves', () => {
  const gateway = normalizeGateway({
    baseUrl: 'http://127.0.0.1:57891/v1',
    apiKeyEnv: 'WB_GW',
    contextWindow: 200000,
    maxTokens: 32000,
    models: [{ id: 'glm-5.4', name: 'GLM 5.4', contextWindow: 128000, maxTokens: 32768 }]
  })
  const block = providerBlock(gateway, ['deepseek-v4.1-flash', 'glm-5.4'])
  assert.equal(block.apiKeyEnv, 'WB_GW')
  assert.equal(block.api, 'openai-completions')
  assert.equal(block.baseURL, 'http://127.0.0.1:57891/v1')
  assert.deepEqual(
    block.models.map((model) => [model.id, model.name, model.contextWindow, model.maxTokens]),
    [
      ['deepseek-v4.1-flash', 'deepseek-v4.1-flash', 200000, 32000],
      ['glm-5.4', 'GLM 5.4', 128000, 32768]
    ]
  )
})

/** A config editor that records the edit it was asked to make. */
function fakeEditor(entries) {
  const calls = []
  let config = { providers: { existing: { apiKeyEnv: 'X', api: 'openai-completions', baseURL: 'http://example', models: [] } } }
  return {
    calls,
    config: () => config,
    entries: () => entries,
    async edit(entry, change) {
      calls.push({ entry, before: config })
      config = change(config)
    }
  }
}

test('writing the provider row keeps other providers and can be undone', async () => {
  const editor = fakeEditor([{ id: 'llm-pi-ai', name: '@deepseek-ai/dsh-llm-pi-ai' }])
  const gateway = normalizeGateway({ providerId: 'workbuddy-gw', apiKeyEnv: 'WB_GW' })

  const written = await writeProviderRow({ editor, gateway, modelIds: ['hy3'] })
  assert.equal(written.ok, true)
  assert.equal(written.providerId, 'workbuddy-gw')
  assert.deepEqual(written.models, ['hy3'])
  assert.equal(editor.calls.length, 1)
  assert.deepEqual(Object.keys(editor.config().providers).sort(), ['existing', 'workbuddy-gw'], 'the existing provider survives')

  const removed = await writeProviderRow({ editor, gateway, remove: true })
  assert.equal(removed.ok, true)
  assert.deepEqual(Object.keys(editor.config().providers), ['existing'])
})

test('a missing editor or row is reported, not thrown', async () => {
  const gateway = normalizeGateway({})
  assert.equal((await writeProviderRow({ editor: undefined, gateway })).ok, false)
  const wrong = fakeEditor([{ id: 'something-else', name: 'x' }])
  const result = await writeProviderRow({ editor: wrong, gateway, modelIds: ['m'] })
  assert.equal(result.ok, false)
  assert.match(result.error, /llm-pi-ai row was not found/)
})
