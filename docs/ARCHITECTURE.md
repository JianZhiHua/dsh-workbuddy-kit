# Architecture

## Bundle shape

One Cordis plugin row (`workbuddy-kit`) with a Host half (`index.js` + `lib/*`) and a browser half (`client.js`), **no build step**, and **zero runtime dependencies**. A profile-installed plugin has no dependency tree of its own, so every Host import uses Node built-ins (`node:*`) or sibling `.mjs` modules, and `client.js` requires only `'react'` from `window.__ModuleLoader__`.

```text
index.js                    Host entry: config normalization, HTTP routes, watcher, action dispatch
lib/paths.mjs               $DSH_HOME / profile / provider directory and runtime version resolution
lib/transforms.mjs          Three pure source-to-source transforms (contextHeadroom, outputCap, hostContract)
lib/patch.mjs               Anchor-verified patch engine (inspect, apply, syntax check, backup, restore)
lib/accounts.mjs            Parse 3 JSON shapes, merge into provider stores with dedup, export round-trip
lib/atomic.mjs              Reimplementation of the provider's file-lock + atomic-write protocol
lib/compat.mjs              Minimal SemVer range evaluator for provider-vs-Harness compatibility verdicts
lib/manifest.mjs            Widen engines.dsh upper bounds with timestamped backups and restore
lib/gateway.mjs             Gateway mode: /v1/models probe + llm-pi-ai provider config edit
lib/vendor.mjs              Vendor mode: read VENDOR.json provenance and mount the bundled provider
lib/http.mjs                Host/Origin allowlist fence, per-process control key, JSON body/response helpers
lib/reload.mjs              Recompose the provider loader row (or full bundle layer when blocked)
client.js                   Browser half: scoped CSS layer + 4 UI slot components + zh/en dictionaries
vendor/workbuddy-1.0.27/    Bundled upstream host half (MIT) with contextHeadroom, outputCap & modelSurface
```

---

## Three access modes

`config.mode` selects where the WorkBuddy provider runs (and therefore which actions and UI surfaces are active). When `mode` is omitted, `normalizeConfig` falls back to `'companion'` for backward compatibility; `'vendor'` is the recommended mode for standalone installs.

| Mode | Mechanism | What this bundle owns |
| --- | --- | --- |
| `vendor` | Imports `vendor/workbuddy-1.0.27/lib/index.js` and mounts it as a child plugin via `ctx.plugin()` | The pre-patched bundled host half (`contextHeadroom`, `outputCap`, `modelSurface`; `hostContract` already upstream) + all 4 browser UI surfaces + JSON import/export |
| `companion` | Patches an installed `dsh-workbuddy` package on disk and widens its `engines.dsh` when needed | The 3-transform patch engine, manifest layer, mtime/size watcher, account import/export, and UI surfaces |
| `gateway` | Probes `buddy-switch`'s OpenAI-compatible gateway (`/v1/models`) and writes a `workbuddy-gw` provider into `llm-pi-ai` | Probe and profile config editing — accounts, refresh, check-in, and `11128` sanitization live in `buddy-switch` |

### Why `vendor` mounts as a child plugin

A Harness package can only contribute loader rows through its own bundle patch, and a subdirectory inside a package is not an addressable package. Running the vendored entry through `ctx.plugin(plugin, providerConfig)` mounts it under the `workbuddy-kit` row while letting the Harness loader map its `@deepseek-ai/*` imports identically. Two guards protect it:

1. If an active `dsh-workbuddy` loader row already exists, mounting is skipped (`state: 'skipped'`) to avoid duplicate route registration.
2. Any import or mount failure degrades to `state: 'failed'` in the status document rather than crashing the kit row.

### Why `lib/compat.mjs` exists

When a bundle's `engines.dsh` excludes the running Harness version, DSH loads the bundle metadata without contributing any plugin rows: it looks installed and enabled yet silently serves 404. Evaluating the provider's SemVer range against the running version turns that silent failure into an explicit verdict and one-click repair on the card. The evaluator intentionally supports only comparator sets and `||`; unrecognized syntax returns `null` ("unknown") instead of guessing.

---

## Patching strategy (`companion` vs `vendor`)

`dsh-workbuddy` constructs both its pi-ai provider profile (`contextWindow`, image budgets) and its outgoing chat request bodies (`max_tokens`) inside its compiled host bundle, below any middleware hook the Harness exposes.

- In **`companion` mode**, `lib/transforms.mjs` applies three pure, anchor-verified transforms (`contextHeadroom`, `outputCap`, `hostContract`) against `dsh-workbuddy/lib/index.js`. Every anchor must appear **exactly once** (all-or-nothing); the transformed output must pass `node --check` (using `DSH_NODE_EXECUTABLE` when running under Electron); and every write creates a timestamped `.kit-backup-*` first.
- In **`vendor` mode**, `vendor/workbuddy-1.0.27/lib/index.js` ships pre-patched with `contextHeadroom`, `outputCap`, and `modelSurface` (which adds per-model metadata, `setModelImages`, real single-request `testModel` probes, region-routed `probe`, and `setModelContextTier`). No runtime file patching or backup files are needed.

---

## Browser half (`client.js`)

`client.js` registers a single `workbuddy-kit` locale dictionary (`zh` & `en`), mounts a scoped `<style id="workbuddy-kit-styles">` stylesheet wrapped in `@layer workbuddy-kit` via `ctx.effect` (disposed cleanly on unload), and registers four native slots:

| Slot | Identifier | Component | Purpose |
| --- | --- | --- | --- |
| `plugins.bundle.config` | `key: 'dsh-workbuddy'` | `BundleConfigCard` / `SummaryLine` | Access mode, compatibility/row diagnostics, login/logout, accounts & credit breakdowns, import/export, patch controls, headroom |
| `settings.section` | `id: 'workbuddy-kit'`, `order: 36` | `SettingsSection` | Host-styled Settings workspace: state, accounts, dense model table (badges, per-model image toggle, thinking state, clickable context tiers, test/speed probes), auto check-in switch, connectivity check, headroom |
| `conversation.input.right` | `id: 'workbuddy-kit-credits'`, `order: 20` | `CreditsPill` | Compact live balance pill polled every 5 minutes (`CN … · GL …` when both regions are signed in) |
| `conversation.input.model.options` | `id: 'workbuddy-kit-headroom'`, `order: 40` | `ModelMenuHeadroom` | Quick 0/5/10% headroom segmented picker inside the model menu (30s snapshot cache, fresh key on click) |

All styling consumes DSH's `--dsw-*` semantic CSS custom properties with `color-mix(in oklab, ...)` tints, `:focus-visible` outlines, `tabular-nums` alignment, `@media (pointer: coarse)` touch target sizing, `@media (prefers-reduced-motion: reduce)`, and `@media (forced-colors: active)` fallbacks.

---

## Request flow

```text
Browser UI ──GET  /plugins/workbuddy-kit/status──► status document (no tokens; kit, vendor, gateway, accounts, manifest, row)
           ──POST /plugins/workbuddy-kit/action──► import | export | patch | restore | reload | compat | restoreManifest | gatewayProbe | gatewayApply
                                                       │
                                          accounts.mjs │ patch.mjs / manifest.mjs / gateway.mjs
                                                       ▼
                            $DSH_HOME/.workbuddy-*-auth.json(.accounts.json)
                            <profile>/node_modules/dsh-workbuddy/lib/index.js
                            <profile>/node_modules/dsh-workbuddy/package.json
                                                       │
                                            reload.mjs ▼
             row exists?   pluginManager.setPluginEnabled(row, true)
             no row?       pluginManager.setBundleEnabled(bundle, false → true)
                                                       │
                                         read back loader row phase & diagnostic
```

Provider-owned controls stay directly with the provider: the browser UI talks to `/plugins/dsh-workbuddy/status` and `/plugins/dsh-workbuddy/control` (using the provider's own `x-workbuddy-control-key`) for sign-in/out, account switching/removal, model enablement, per-model image switches, context tiers, real model test/speed probes, check-in, connectivity tests, and headroom changes.

---

## Failure policy

| Situation | Behaviour |
| --- | --- |
| Provider not installed (`companion` mode) | Status reports `found: false`; patch actions answer `ok: false`; nothing is written |
| Upstream release moves an anchor | That transform reports `unsupported` with anchor label and count; untouched transforms still apply |
| Patched source fails syntax check | Write is discarded, live file stays untouched, error names the failed check |
| Account sidecar unreadable | Import is refused (`unreadable-store`) instead of overwriting potentially sole copy |
| Reload fails to settle | Action still returns `ok: true` with `reload.ok: false` and diagnostic detail shown in the UI |
| Another writer holds the account lock | Lock protocol waits, then fails with `FILE_LOCK_TIMEOUT` rather than corrupting files |
| `engines.dsh` excludes running Harness | Upper bounds are widened and the bundle layer recomposed; UI reports actual row phase & diagnostic |
| Patch fails after manifest widening | Manifest edit is preserved and reported; transform error rides alongside it |

---

## Testing

`npm test` (`node --test`) runs pure Node tests with zero external packages:

- **Patch engine & transforms** (`test/engine.test.mjs`, `test/transforms.test.mjs`): anchor validation, all-or-nothing refusal, syntax rejection, backup/restore, all three transforms on synthetic sources (and against a real upstream `lib/index.js` when `WORKBUDDY_PRISTINE` is set).
- **Compatibility & manifest** (`test/compat.test.mjs`, `test/manifest.test.mjs`): SemVer comparisons, upper-bound widening, restore, unknown-range refusal.
- **Account store** (`test/accounts.test.mjs`): all 3 JSON input shapes, domain-based region detection, dedup, corrupt-store refusal, export round-trip.
- **Vendor & gateway** (`test/vendor.test.mjs`, `test/gateway.test.mjs`): `VENDOR.json` provenance & patch markers, duplicate-row mount guard, `/v1/models` probe, `llm-pi-ai` write/remove.
- **Host integration** (`test/plugin.test.mjs`): end-to-end Cordis routes, Host/Origin fence, control key gate, import/export, compat & reload reporting.
- **Client sandbox** (`test/client.test.mjs`): `node:vm` evaluation of `client.js`, `zh`/`en` dictionary parity, all 4 slot registrations, render smoke checks, scoped CSS lifecycle, and static guards against key persistence and array `style` props.
