# Architecture

## Bundle shape

**DSH WorkBuddy Kit** is a single, standalone Cordis plugin row (`workbuddy-kit`) with a Host half (`index.js` + `lib/*`), a bundled WorkBuddy provider core (`vendor/workbuddy-1.0.27/`), and a browser half (`client.js`). It requires **no build step**, **zero runtime dependencies**, and **no external WorkBuddy packages**.

```text
index.js                    Host entry: config normalization, bundled core mount, HTTP routes, action dispatch
lib/paths.mjs               $DSH_HOME and per-region WorkBuddy credential path resolution
lib/accounts.mjs            Parse buddy-switch & native JSON shapes, lock+merge with dedup, flat JSON export
lib/atomic.mjs              File-lock + atomic-write protocol for credential documents
lib/vendor.mjs              Load metadata and mount the bundled provider core via ctx.plugin()
lib/http.mjs                Host/Origin allowlist fence, per-process control key, JSON body/response helpers
lib/reload.mjs              Fallback loader-row reload via pluginManager when a Cordis fork is unavailable
client.js                   Browser half: @layer workbuddy-kit scoped CSS + 4 native DSH slot components + zh/en copy
vendor/workbuddy-1.0.27/    Bundled self-contained provider core (MIT) with all enhancements pre-applied
```

---

## Standalone provider mounting & hot reload

Instead of depending on an external package or mode switching, `index.js` mounts the bundled core (`vendor/workbuddy-1.0.27/lib/index.js`) directly as a child plugin via `ctx.plugin(plugin, providerConfig)`.

- **Conflict guard**: If a legacy external `dsh-workbuddy` row happens to be left enabled in the profile, mounting safely skips with a clear status note rather than crashing on duplicate routes.
- **In-process reload**: `ctx.plugin()` returns a disposable Cordis fork. After `import` writes updated `.workbuddy-*-auth.json(.accounts.json)` files to disk (or when the user clicks "Reload core"), `index.js` disposes the fork and remounts the child plugin in-process so its in-memory account cache immediately reflects disk. If no fork handle is available, it falls back to `reloadProviderRow` for `dsh-workbuddy-kit`.

---

## Account import & export (`lib/accounts.mjs`)

Account documents live in `$DSH_HOME`:

- `.workbuddy-ai-auth.json` + `.workbuddy-ai-auth.json.accounts.json` (international)
- `.workbuddy-cn-auth.json` + `.workbuddy-cn-auth.json.accounts.json` (domestic)

`importEntries()` accepts `buddy-switch` flat JSON arrays/objects as well as native credential and account-store files, determines region from `domain` (or explicit override), computes the deterministic account ID `<region>-<sha256(uid || "domain:accessToken")[0..20]>`, merges while preserving selection/notes/check-in flags, and commits both primary and sidecar files atomically under a file lock (`lib/atomic.mjs`). `exportAccounts()` emits the flat `buddy-switch` JSON array for round-trip portability.

---

## Browser half (`client.js`)

`client.js` registers a single `workbuddy-kit` locale dictionary (`zh` & `en`), mounts a scoped `<style id="workbuddy-kit-styles">` stylesheet wrapped in `@layer workbuddy-kit` via `ctx.effect` (disposed cleanly on unload), and registers four native DSH slots:

| Slot | Identifier | Component | Purpose |
| --- | --- | --- | --- |
| `plugins.bundle.config` | `key: 'dsh-workbuddy-kit'` | `BundleConfigCard` / `SummaryLine` | Core runtime status & reload, sign-in/out, multi-account list & credit breakdowns, `buddy-switch` JSON import/export, headroom |
| `settings.section` | `id: 'workbuddy-kit'`, `order: 36` | `SettingsSection` | Host-styled Settings workspace: state, accounts, dense model table (badges, per-model image toggle, thinking state, clickable context tiers, real test/speed probes), auto check-in switch, connectivity tests, headroom |
| `conversation.input.right` | `id: 'workbuddy-kit-credits'`, `order: 20` | `CreditsPill` | Compact live balance pill polled every 5 minutes (`CN … · GL …` when both regions are signed in) |
| `conversation.input.model.options` | `id: 'workbuddy-kit-headroom'`, `order: 40` | `ModelMenuHeadroom` | Quick `0% / 5% / 10%` headroom picker inside the model menu (30s snapshot cache, fresh control key on click) |

All styles consume DSH's `--dsw-*` semantic CSS custom properties with `color-mix(in oklab, ...)` tints, `:focus-visible` outlines, `tabular-nums` alignment, `@media (pointer: coarse)` touch targets, `@media (prefers-reduced-motion: reduce)`, and `@media (forced-colors: active)` fallbacks.

---

## Request flow

```text
Browser UI ──GET  /plugins/workbuddy-kit/status──► redacted status (kit, bundled provider state, accounts, reload, key)
           ──POST /plugins/workbuddy-kit/action──► import | export | reload | status
                                                       │
                                          accounts.mjs │ vendor.mjs / reload.mjs
                                                       ▼
                           $DSH_HOME/.workbuddy-*-auth.json(.accounts.json)
                                                       │
                                                       ▼
                     dispose & remount bundled child fork (fallback: reload kit row)
```

Provider runtime operations talk directly to the bundled core's local routes (`/plugins/dsh-workbuddy/status` and `/plugins/dsh-workbuddy/control` with its own `x-workbuddy-control-key`) for sign-in/out, account switching/removal, model switches, per-model image toggles, context tiers, real model test/speed probes, auto check-in, connectivity tests, and headroom changes.

---

## Failure policy

| Situation | Behaviour |
| --- | --- |
| Legacy `dsh-workbuddy` row still enabled | Bundled core mount skips cleanly with an actionable note; never crashes the host |
| Account sidecar unreadable | Import is refused (`unreadable-store`) instead of overwriting potentially sole copy |
| Another writer holds the account lock | Lock protocol waits, then fails with `FILE_LOCK_TIMEOUT` |
| Reload fails to settle | Import still reports `ok: true` with `reload.ok: false` and displays a manual reload prompt |
| Untrusted Host/Origin or missing key | Local routes respond `403` (`request-not-trusted` / `control-key-required`) |

---

## Testing

`npm run check` and `node --check client.js` verify everything locally with zero network calls or external packages:

- **Accounts** (`test/accounts.test.mjs`): `buddy-switch` & native JSON shapes, domain region detection, JWT expiry fallback, dedup, corrupt-store refusal, export round-trip.
- **Bundled core** (`test/vendor.test.mjs`): `VENDOR.json` metadata, patch markers in bundled core, conflict-row guard, missing-dir failure isolation.
- **Host integration** (`test/plugin.test.mjs`): routes, Host/Origin fence, control key gate, `buddy-switch` JSON import/export & reload, unknown-action rejection, standalone config normalization.
- **Client sandbox** (`test/client.test.mjs`): `node:vm` evaluation of `client.js`, `zh`/`en` dictionary parity, all 4 slot registrations (`key: 'dsh-workbuddy-kit'`), render smoke checks, scoped CSS lifecycle, and static guards against key persistence and array `style` props.
