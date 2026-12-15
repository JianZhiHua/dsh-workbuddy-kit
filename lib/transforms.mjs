/**
 * The two source transforms this bundle applies to the installed
 * `dsh-workbuddy/lib/index.js`, as pure functions from source to source.
 *
 * Why source transforms at all: the upstream provider builds its outgoing
 * requests and its pi-ai provider profile entirely inside its own bundle, and
 * neither value is reachable from another plugin. A downstream fix therefore has
 * exactly one place to land — that file.
 *
 * Why these two, and not the older import patch:
 *   - `contextHeadroom` (upstream 1.0.23–1.0.26): the plugin reports each model's
 *     real `contextWindow` to pi-ai, so DSH compacts at 80% of it. Declaring a
 *     little *more* than reality moves the threshold just past true capacity:
 *     the upstream then refuses with an overflow error pi-ai recognises and
 *     retries through compaction, instead of a turn that dies. Declaring *less*
 *     is the unsafe direction — pi-ai's silent-overflow check compares
 *     `usage.input + cacheRead` against the declared window, so an under-declared
 *     window fails requests the upstream answered happily. Upward only, and
 *     capped at 10%.
 *   - `outputCap`: DSH builds compaction requests with its own `maxTokens`
 *     (default `headroomTokens` = 65536). The lineup is not uniform
 *     (`glm-5.4` 32768, `hy4std` 64000), and an over-cap `max_tokens` makes the
 *     upstream reject the whole request with `code 11133`, which pi-ai does not
 *     classify as overflow — so nothing retries and the turn simply dies.
 *
 * Account import used to need a third transform (`importAccounts` plus a raised
 * control-route body cap). This bundle does the import itself, so both are gone;
 * a file installed by the older scripts still carries them, which is harmless.
 *
 * Every transform is all-or-nothing: all anchors must occur exactly once in the
 * pristine bundle before anything is replaced, so a future upstream release that
 * moves one of them is refused with the offending anchor named instead of
 * producing a half-patched file.
 *
 * @module dsh-workbuddy-kit/lib/transforms
 */

/** A transform refused because the bundle did not match its anchors. */
export class AnchorError extends Error {
  /**
   * @param transformId - the transform that refused.
   * @param label - the anchor that did not occur exactly once.
   * @param count - how often it occurred.
   */
  constructor(transformId, label, count) {
    super(`${transformId}: anchor "${label}" occurs ${count} times (expected exactly 1)`)
    this.name = 'AnchorError'
    this.code = 'ANCHOR_MISMATCH'
    this.transformId = transformId
    this.anchorLabel = label
    this.anchorCount = count
  }
}

/**
 * Count occurrences of one anchor and refuse anything but exactly one.
 *
 * @param transformId - the transform being checked, for the diagnostic.
 * @param source - the pristine bundle source.
 * @param label - human-readable anchor name.
 * @param anchor - the exact anchor text.
 */
function requireOnce(transformId, source, label, anchor) {
  const count = source.split(anchor).length - 1
  if (count !== 1) throw new AnchorError(transformId, label, count)
}

// ---------------------------------------------------------------------------
// contextHeadroom
// ---------------------------------------------------------------------------

/** Marker present once this transform has been applied. */
const HEADROOM_MARKER = 'contextWindowHeadroom:'

/** Every anchor the headroom transform rewrites, in declaration order. */
const HEADROOM_ANCHORS = {
  toPiModel: 'function toPiModel(info, baseUrl, provider, observed) {',
  contextWindow: '\t\tcontextWindow: info.contextWindow,',
  modelBadges: 'function modelBadges(catalog) {',
  badgeContextWindow:
    '\t\t\t...model.contextWindow > 0 ? { contextWindow: model.contextWindow } : {},',
  adapterDeps: 'const { shim, catalog, resolveAttachments, observe } = options;',
  buildModels:
    'return catalog.current().map((info) => toPiModel(info, baseUrl, providerId, observe?.(info.id)));',
  configAllowedHosts:
    '\tallowedHosts: z.array(z.string()).default([]).description("Extra Host names for the plugin card when DSH Web is opened over LAN (empty = loopback only)")',
  savedFields: '\tallowedHosts: (value) => strings(value)\n};',
  globalAdapter:
    '\t\t\t\tresolveAttachments: () => ctx.get("attachments"),\n\t\t\t\tobserve: (modelId) => probeService.recordFor(modelId)',
  cnAdapter:
    '\t\t\t\tprovider: WORKBUDDY_CN_PROVIDER,\n\t\t\t\tdisplayName: WORKBUDDY_CN_DISPLAY_NAME,\n\t\t\t\tresolveAttachments: () => ctx.get("attachments")',
  badgeCall: '\tconst modelsField = modelBadges(catalog);',
  regionCall:
    '\t\t...options.catalog.all().length === 0 ? {} : { models: modelBadges(options.catalog) },',
  parseScope: '\tif (action === "setScope") {',
  dispatchScope: '\t\t\t\tcase "setScope":',
  depsScope: '\t\t\tsetScope: (scope, region) => {',
  statusDocument:
    '\t\tscope: catalog.currentScope(),\n\t\tfreeIds,\n\t\tpriceSource: "upstream",',
  statusRouteDeps: '\t\t\tprobe: () => probeSection(),\n\t\t\tcontrolKey,',
  regionGlobalOptions: '\t\t\t\t\tcatalog,\n\t\t\t\t\tprobe: () => probeSection()\n\t\t\t\t},',
  regionCnOptions: '\t\t\t\t\tcatalog: cnCatalog\n\t\t\t\t}'
}

/** Helpers prepended to the bundle: tier parsing and upward-only growth. */
const HEADROOM_HELPERS = `/** Percent of the upstream window to add on top: the only supported tiers. */
const CONTEXT_HEADROOM_TIERS = ["0", "5", "10"];
/**
* Parse a headroom tier into a percentage, clamped to 0..10. Anything else is 0
* (advertise exactly what the upstream declares).
*/
function contextHeadroomPercent(tier) {
	const value = typeof tier === "number" ? tier : Number.parseInt(String(tier ?? "0"), 10);
	if (!Number.isFinite(value) || value <= 0) return 0;
	return Math.min(10, Math.floor(value));
}
/**
* Grow a declared window by the headroom percentage.
*
* Only ever grows. A window declared smaller than reality makes pi-ai's silent
* overflow check fail turns the upstream answered fine, so a downward clamp is
* never applied here.
*/
function applyContextHeadroom(upstream, percent) {
	const value = Number.isInteger(upstream) && upstream > 0 ? upstream : 0;
	if (value <= 0) return value;
	const pct = contextHeadroomPercent(percent);
	if (pct <= 0) return value;
	return Math.floor(value * (1 + pct / 100));
}
/** Resolve a getter or a plain tier into the headroom percentage. */
function resolveHeadroom(source) {
	return contextHeadroomPercent(typeof source === "function" ? source() : source);
}
`

/** Control-route `parseAction` block: validates a `setContextWindowHeadroom` body. */
const HEADROOM_PARSE_BLOCK = `\tif (action === "setContextWindowHeadroom") {
\t\tconst tier = wrapped["tier"];
\t\tif (contextHeadroomPercent(tier) !== Number.parseInt(String(tier), 10)) return void 0;
\t\tif (!CONTEXT_HEADROOM_TIERS.includes(String(tier))) return void 0;
\t\treturn {
\t\t\taction: "setContextWindowHeadroom",
\t\t\ttier: String(tier)
\t\t};
\t}
`

/** Control-route dispatch case for `setContextWindowHeadroom`. */
const HEADROOM_DISPATCH_BLOCK = `\t\t\t\tcase "setContextWindowHeadroom":
\t\t\t\t\tdeps.setContextWindowHeadroom(action.tier);
\t\t\t\t\tjson(res, 200, {
\t\t\t\t\t\tstate: "ok",
\t\t\t\t\t\ttier: action.tier
\t\t\t\t\t});
\t\t\t\t\treturn;
`

/** Control-route dependency that persists the tier and rebuilds the catalog. */
const HEADROOM_DEPS_BLOCK = `\t\t\tsetContextWindowHeadroom: (tier) => {
\t\t\t\tpersistConfigPatch({ contextWindowHeadroom: tier });
\t\t\t\trefreshModels();
\t\t\t},
`

/**
 * Add the `contextWindowHeadroom` setting: a 0/5/10 percent growth of every
 * declared window, exposed through the control route and the status document.
 *
 * @param source - pristine bundle source.
 * @returns the patched source.
 */
function applyContextHeadroomTransform(source) {
  const id = 'contextHeadroom'
  for (const [label, anchor] of Object.entries(HEADROOM_ANCHORS)) {
    requireOnce(id, source, label, anchor)
  }

  const a = HEADROOM_ANCHORS
  let next = source
  // Stage 1: the value path — profile, badges, config schema, adapters, control route.
  next = next.replace(a.toPiModel, `${HEADROOM_HELPERS}${a.toPiModel.replace('observed) {', 'observed, headroom) {')}`)
  next = next.replace(
    a.contextWindow,
    '\t\tcontextWindow: applyContextHeadroom(info.contextWindow, resolveHeadroom(headroom)),'
  )
  next = next.replace(a.modelBadges, 'function modelBadges(catalog, headroom) {')
  next = next.replace(
    a.badgeContextWindow,
    '\t\t\t...applyContextHeadroom(model.contextWindow, resolveHeadroom(headroom)) > 0 ? { contextWindow: applyContextHeadroom(model.contextWindow, resolveHeadroom(headroom)), contextWindowDeclared: model.contextWindow } : {},'
  )
  next = next.replace(
    a.adapterDeps,
    'const { shim, catalog, resolveAttachments, observe, contextWindowHeadroom } = options;'
  )
  next = next.replace(
    a.buildModels,
    'return catalog.current().map((info) => toPiModel(info, baseUrl, providerId, observe?.(info.id), contextWindowHeadroom));'
  )
  next = next.replace(
    a.configAllowedHosts,
    `${a.configAllowedHosts},\n\tcontextWindowHeadroom: z.union([z.const("0"), z.const("5"), z.const("10")]).default("0").description("Extra context window to declare on top of the model's real one, in percent (0/5/10). Makes compaction fire a little past true capacity instead of failing the turn")`
  )
  next = next.replace(
    a.savedFields,
    '\tallowedHosts: (value) => strings(value),\n\tcontextWindowHeadroom: (value) => value === "0" || value === "5" || value === "10" ? value : void 0\n};'
  )
  next = next.replace(
    a.globalAdapter,
    `${a.globalAdapter},\n\t\t\t\tcontextWindowHeadroom: () => current().contextWindowHeadroom`
  )
  next = next.replace(
    a.cnAdapter,
    `${a.cnAdapter},\n\t\t\t\tcontextWindowHeadroom: () => current().contextWindowHeadroom`
  )
  next = next.replace(a.badgeCall, '\tconst modelsField = modelBadges(catalog, deps.contextWindowHeadroom);')
  next = next.replace(
    a.regionCall,
    '\t\t...options.catalog.all().length === 0 ? {} : { models: modelBadges(options.catalog, options.contextWindowHeadroom) },'
  )
  next = next.replace(a.parseScope, HEADROOM_PARSE_BLOCK + a.parseScope)
  next = next.replace(a.dispatchScope, HEADROOM_DISPATCH_BLOCK + a.dispatchScope)
  next = next.replace(a.depsScope, HEADROOM_DEPS_BLOCK + a.depsScope)

  // Stage 2: read paths — the status document and both region option sets must
  // see the live tier. These anchors live outside stage 1's replacements.
  next = next.replace(
    a.statusDocument,
    '\t\tscope: catalog.currentScope(),\n\t\tcontextWindowHeadroom: (typeof deps.contextWindowHeadroom === "function" ? deps.contextWindowHeadroom() : deps.contextWindowHeadroom) ?? "0",\n\t\tcontextWindowHeadroomTiers: CONTEXT_HEADROOM_TIERS,\n\t\tfreeIds,\n\t\tpriceSource: "upstream",'
  )
  next = next.replace(
    a.statusRouteDeps,
    '\t\t\tprobe: () => probeSection(),\n\t\t\tcontrolKey,\n\t\t\tcontextWindowHeadroom: () => current().contextWindowHeadroom,'
  )
  next = next.replace(
    a.regionGlobalOptions,
    '\t\t\t\t\tcatalog,\n\t\t\t\t\tprobe: () => probeSection(),\n\t\t\t\t\tcontextWindowHeadroom: () => current().contextWindowHeadroom\n\t\t\t\t},'
  )
  next = next.replace(
    a.regionCnOptions,
    '\t\t\t\t\tcatalog: cnCatalog,\n\t\t\t\t\tcontextWindowHeadroom: () => current().contextWindowHeadroom\n\t\t\t\t}'
  )

  return next
}

// ---------------------------------------------------------------------------
// outputCap
// ---------------------------------------------------------------------------

/** Marker present once this transform has been applied. */
const OUTPUT_CAP_MARKER = 'clampOutputTokens('

/** Every anchor the output-cap transform rewrites. */
const OUTPUT_CAP_ANCHORS = {
  helper:
    '/** Build one token-free region section',
  preparedCall:
    '\t\tconst prepared = prepareChatBody(raw, fixedEffortOf(catalog, modelOf(raw)));'
}

/** Helper prepended to the bundle: the clamp itself. */
const OUTPUT_CAP_HELPER = `/**
* Clamp an outgoing request's output-token cap to the model's real ceiling.
*
* The upstream rejects the entire request when \`max_tokens\` exceeds a model's
* maximum output with 11133 "Invalid request parameters" — an error pi-ai does
* not classify as overflow, so nothing retries and the turn simply dies. The
* cap is only ever lowered, never raised, and a body without one is left alone.
*
* @param source - JSON request body.
* @param ceiling - the model's maximum output tokens, or 0 when unknown.
* @returns the body with a clamped cap, or the input when nothing applies.
*/
function clampOutputTokens(source, ceiling) {
	if (!Number.isInteger(ceiling) || ceiling <= 0) return source;
	let body;
	try {
		body = JSON.parse(source);
	} catch {
		return source;
	}
	if (typeof body !== "object" || body === null || Array.isArray(body)) return source;
	let changed = false;
	for (const field of ["max_tokens", "max_completion_tokens"]) {
		const value = body[field];
		if (typeof value === "number" && value > ceiling) {
			body[field] = ceiling;
			changed = true;
		}
	}
	return changed ? JSON.stringify(body) : source;
}
`

/** The chat-body call site, rewritten to resolve the model and clamp. */
const OUTPUT_CAP_CALL = `\t\tconst modelId = modelOf(raw);
\t\tconst ceiling = modelId === void 0 ? 0 : catalog.current().find((entry) => entry.id === modelId)?.maxTokens ?? 0;
\t\tconst prepared = clampOutputTokens(prepareChatBody(raw, fixedEffortOf(catalog, modelId)), ceiling);`

/**
 * Clamp every outgoing request's output-token cap to the model's own maximum.
 *
 * @param source - pristine bundle source.
 * @returns the patched source.
 */
function applyOutputCapTransform(source) {
  const id = 'outputCap'
  for (const [label, anchor] of Object.entries(OUTPUT_CAP_ANCHORS)) {
    requireOnce(id, source, label, anchor)
  }
  const a = OUTPUT_CAP_ANCHORS
  return source
    .replace(a.helper, `${OUTPUT_CAP_HELPER}${a.helper}`)
    .replace(a.preparedCall, OUTPUT_CAP_CALL)
}

// ---------------------------------------------------------------------------
// hostContract
// ---------------------------------------------------------------------------

/** Marker present once the 0.3 profile fields are in place. */
const HOST_CONTRACT_MARKER = 'requestImageBudgetCount:'

/** The profile literal's tail, the one place these fields belong. */
const HOST_CONTRACT_ANCHORS = {
  profileTail: '\t\trequestImagePixelBudget: 4194304,\n\t\trequestImageMaxBytes: 1048576\n\t};'
}

/**
 * Add the provider-profile fields the Harness requires since 0.2.3.
 *
 * `dsh-llm-pi-ai` computes an image request's per-image budget as
 * `floor(maxRequestImageBytes / requestImageBudgetCount / 4) * 3`. A profile that
 * omits the divisor makes that `NaN`, and `Math.min(NaN, …)` stays `NaN`, so the
 * adapter's own `maxImageBytes < 1` guard never fires (any comparison with `NaN`
 * is false) and the request dies later in attachment validation. Once a session
 * history holds one image, *every* later turn fails — the failure looks like a
 * broken conversation, not like a missing field.
 *
 * `maxRequestImages` and `imageOffloadCountQuantum` are the companion bounds the
 * same interface requires; without them the count-overflow offload step is
 * `undefined` and no image is ever offloaded.
 *
 * Upstream fixed this in 1.0.25, so this transform reports `applied` on 1.0.25+
 * (its marker is already present) and only edits 1.0.23/1.0.24.
 *
 * @param source - pristine bundle source.
 * @returns the patched source.
 */
function applyHostContractTransform(source) {
  const id = 'hostContract'
  for (const [label, anchor] of Object.entries(HOST_CONTRACT_ANCHORS)) {
    requireOnce(id, source, label, anchor)
  }
  const a = HOST_CONTRACT_ANCHORS
  return source.replace(
    a.profileTail,
    '\t\trequestImagePixelBudget: 4194304,\n\t\trequestImageMaxBytes: 1048576,\n\t\trequestImageBudgetCount: 20,\n\t\tmaxRequestImages: 50,\n\t\timageOffloadCountQuantum: 10\n\t};'
  )
}

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------

/** Transforms in application order, with the copy the card and logs show. */
export const TRANSFORMS = [
  {
    id: 'contextHeadroom',
    marker: HEADROOM_MARKER,
    title: { zh: '上下文档位余量', en: 'Context window headroom' },
    effect: {
      zh: '把每个模型的声明窗口向上放宽 0/5/10%（默认跟随配置），并暴露 setContextWindowHeadroom 控制动作',
      en: 'Grows every declared window by 0/5/10% and exposes the setContextWindowHeadroom control action'
    },
    anchors: HEADROOM_ANCHORS,
    apply: applyContextHeadroomTransform
  },
  {
    id: 'outputCap',
    marker: OUTPUT_CAP_MARKER,
    title: { zh: '输出 token 钳制', en: 'Output token clamp' },
    effect: {
      zh: '把请求体里的 max_tokens 钳到模型自己的上限，避免上游 11133 整请求被拒',
      en: "Clamps max_tokens to the model's own ceiling so the upstream does not reject the request with 11133"
    },
    anchors: OUTPUT_CAP_ANCHORS,
    apply: applyOutputCapTransform
  },
  {
    id: 'hostContract',
    marker: HOST_CONTRACT_MARKER,
    title: { zh: '宿主契约字段', en: 'Harness profile fields' },
    effect: {
      zh: '补齐 dsh-llm-pi-ai 自 0.2.3 起要求的图片预算字段（requestImageBudgetCount / maxRequestImages / imageOffloadCountQuantum），否则带图请求每一轮都失败',
      en: 'Adds the image-budget fields dsh-llm-pi-ai requires since 0.2.3, without which every image-bearing request fails'
    },
    anchors: HOST_CONTRACT_ANCHORS,
    apply: applyHostContractTransform
  }
]

/**
 * Inspect one transform against a bundle source without changing anything.
 *
 * @param transform - the transform to check.
 * @param source - the current bundle source.
 * @returns `applied`, `ready` (all anchors present), or `unsupported` with the
 *   anchors that are missing or ambiguous.
 */
export function inspectTransform(transform, source) {
  if (source.includes(transform.marker)) {
    return { id: transform.id, title: transform.title, effect: transform.effect, state: 'applied', problems: [] }
  }
  const problems = []
  for (const [label, anchor] of Object.entries(transform.anchors)) {
    const count = source.split(anchor).length - 1
    if (count !== 1) problems.push({ label, count })
  }
  return {
    id: transform.id,
    title: transform.title,
    effect: transform.effect,
    state: problems.length === 0 ? 'ready' : 'unsupported',
    problems
  }
}

/**
 * Apply one transform, re-validating its anchors itself.
 *
 * `apply` is called only for transforms {@link inspectTransform} reported as
 * `ready`, but it validates again: a transform must never write a partial
 * result on its own.
 *
 * @param transform - the transform to apply.
 * @param source - the current bundle source.
 * @returns the patched source.
 */
export function applyTransform(transform, source) {
  return transform.apply(source)
}
