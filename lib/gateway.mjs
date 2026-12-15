/**
 * Gateway mode: point the Harness at buddy-switch's local OpenAI-compatible
 * gateway instead of running a provider here.
 *
 * Why this exists, and why it is the recommended long-term shape: the two hard
 * parts of talking to WorkBuddy are not the model calls — they are
 *
 *   1. the upstream's **literal-content channel check** (`code 11128`, "Illegal
 *      API invocation from an unapproved channel"), which matches a handful of
 *      prompt fragments verbatim, including DeepSeek Harness's own
 *      `Tokens prefixed by @…` line, and which must be neutralised on the way
 *      out; and
 *   2. the **session header trio** (`X-Conversation-ID`, `-Request-ID`,
 *      `-Message-ID`) plus account rotation, token refresh, quotas and check-in.
 *
 * `qoder-trae-workbuddy-switch` already implements both, in a maintained Rust
 * gateway that ships a Docker image (`crates/buddy-switch-gateway`,
 * `outbound/sanitize.rs` even names DSH's own fingerprint). A provider plugin
 * that reimplements them here would be a fork with less coverage, so this mode
 * does the only thing the Harness side genuinely needs:
 *
 *   - probe the gateway (`GET /v1/models`) to check it is up and to learn the
 *     model ids it currently serves;
 *   - write one `llm-pi-ai` provider block pointing at it, so the user does not
 *     hand-edit YAML and does not have to keep model ids in sync by hand.
 *
 * Nothing else changes: accounts, refresh, check-in and quota stay in
 * buddy-switch, which is what its own UI and API are for.
 *
 * @module dsh-workbuddy-kit/lib/gateway
 */

/** Default base URL of the WorkBuddy gateway (its OpenAI surface includes `/v1`). */
export const DEFAULT_GATEWAY_BASE = 'http://127.0.0.1:57891/v1'

/** Default credential name the generated provider row reads its key from. */
export const DEFAULT_KEY_ENV = 'WORKBUDDY_GATEWAY_KEY'

/** Default provider id written into `llm-pi-ai`. */
export const DEFAULT_PROVIDER_ID = 'workbuddy-gw'

/** How long a probe may take before it is reported as unreachable. */
const PROBE_TIMEOUT_MS = 5000

/**
 * Normalize the gateway section of this row's config.
 *
 * @param raw - the row's `gateway` object.
 * @returns base URL, credential name, provider id, model overrides and limits.
 */
export function normalizeGateway(raw) {
  const source = typeof raw === 'object' && raw !== null ? raw : {}
  const baseUrl = typeof source.baseUrl === 'string' && source.baseUrl.trim() !== ''
    ? source.baseUrl.trim().replace(/\/+$/, '')
    : DEFAULT_GATEWAY_BASE
  return {
    baseUrl,
    apiKey: typeof source.apiKey === 'string' && source.apiKey.trim() !== '' ? source.apiKey.trim() : '',
    apiKeyEnv: typeof source.apiKeyEnv === 'string' && source.apiKeyEnv.trim() !== '' ? source.apiKeyEnv.trim() : DEFAULT_KEY_ENV,
    providerId: typeof source.providerId === 'string' && source.providerId.trim() !== '' ? source.providerId.trim() : DEFAULT_PROVIDER_ID,
    api: source.api === 'openai-responses' ? 'openai-responses' : 'openai-completions',
    contextWindow: Number.isFinite(source.contextWindow) && source.contextWindow > 0 ? Math.trunc(source.contextWindow) : 1048576,
    maxTokens: Number.isFinite(source.maxTokens) && source.maxTokens > 0 ? Math.trunc(source.maxTokens) : 0,
    models: Array.isArray(source.models) ? source.models.filter((entry) => typeof entry === 'object' && entry !== null) : []
  }
}

/**
 * Ask the gateway which models it serves.
 *
 * `GET /v1/models` needs the same key as chat, so a wrong key reads as
 * `401` rather than "gateway down" — the caller reports the status code.
 *
 * @param gateway - a {@link normalizeGateway} result.
 * @param options - `apiKey` overrides the config's key; `fetchImpl` for tests.
 * @returns `{ ok, status, models, error, at }`; never throws.
 */
export async function probeGateway(gateway, options = {}) {
  const key = options.apiKey ?? gateway.apiKey
  const fetchImpl = options.fetchImpl ?? fetch
  const headers = { accept: 'application/json' }
  if (typeof key === 'string' && key !== '') headers.authorization = `Bearer ${key}`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? PROBE_TIMEOUT_MS)
  const at = new Date().toISOString()
  try {
    const response = await fetchImpl(`${gateway.baseUrl}/models`, { headers, signal: controller.signal })
    const body = await response.json().catch(() => null)
    const rows = Array.isArray(body?.data) ? body.data : Array.isArray(body) ? body : []
    const models = rows
      .map((entry) => (typeof entry === 'string' ? entry : entry?.id))
      .filter((id) => typeof id === 'string' && id !== '')
    return {
      ok: response.ok === true,
      status: typeof response.status === 'number' ? response.status : 0,
      models,
      at,
      error: response.ok === true ? null : `HTTP ${String(response.status)}`
    }
  } catch (error) {
    return {
      ok: false,
      status: 0,
      models: [],
      at,
      error: error instanceof Error && error.name === 'AbortError' ? 'the gateway did not answer in time' : String(error?.message ?? error)
    }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Build the `llm-pi-ai` provider block for this gateway.
 *
 * @param gateway - a {@link normalizeGateway} result.
 * @param modelIds - ids returned by the probe, or the configured overrides.
 * @returns the provider entry `llm-pi-ai` accepts.
 */
export function providerBlock(gateway, modelIds) {
  const overrides = new Map(gateway.models.map((entry) => [String(entry.id), entry]))
  const ids = modelIds.length > 0 ? modelIds : [...overrides.keys()]
  return {
    apiKeyEnv: gateway.apiKeyEnv,
    api: gateway.api,
    baseURL: gateway.baseUrl,
    models: ids.map((id) => {
      const override = overrides.get(id) ?? {}
      return {
        id,
        name: typeof override.name === 'string' && override.name !== '' ? override.name : id,
        contextWindow: Number.isFinite(override.contextWindow) && override.contextWindow > 0 ? Math.trunc(override.contextWindow) : gateway.contextWindow,
        ...(Number.isFinite(override.maxTokens) && override.maxTokens > 0 ? { maxTokens: Math.trunc(override.maxTokens) } : gateway.maxTokens > 0 ? { maxTokens: gateway.maxTokens } : {})
      }
    })
  }
}

/**
 * Find the `llm-pi-ai` loader entry through the config editor.
 *
 * @param editor - the Host `configEditor` service.
 * @returns the entry, or `undefined`.
 */
export function findPiAiEntry(editor) {
  const entries = editor?.entries?.() ?? []
  return entries.find(
    (entry) =>
      entry?.name === '@deepseek-ai/dsh-llm-pi-ai' ||
      entry?.moduleName === '@deepseek-ai/dsh-llm-pi-ai' ||
      entry?.id === 'llm-pi-ai' ||
      entry?.patchId === 'llm-pi-ai'
  )
}

/**
 * Write (or remove) the gateway provider block in the profile.
 *
 * The edit goes through `configEditor.edit`, which serializes profile writes,
 * validates the candidate against the owning plugin's schema, and refuses
 * values a higher layer overrides — the documented way for a plugin to change
 * configuration it does not own.
 *
 * @param options - `editor`, `gateway`, `modelIds`, `remove`.
 * @returns `{ ok, providerId, models, error }`.
 */
export async function writeProviderRow(options) {
  const { editor, gateway, modelIds = [], remove = false } = options
  if (editor === undefined || editor === null) {
    return { ok: false, error: 'the config editor service is not available in this profile' }
  }
  const entry = findPiAiEntry(editor)
  if (entry === undefined) {
    return { ok: false, error: 'the llm-pi-ai row was not found in this profile' }
  }
  const block = remove ? undefined : providerBlock(gateway, modelIds)
  await editor.edit(entry, (current) => {
    const providers = { ...(current?.providers ?? {}) }
    if (remove) delete providers[gateway.providerId]
    else providers[gateway.providerId] = block
    return { ...current, providers }
  })
  return {
    ok: true,
    providerId: gateway.providerId,
    models: remove ? [] : block.models.map((model) => model.id),
    apiKeyEnv: gateway.apiKeyEnv
  }
}
