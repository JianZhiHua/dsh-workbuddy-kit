<p align="center">
  <img src="./icon.svg" width="64" height="64" alt="DSH WorkBuddy Kit">
</p>

<h1 align="center">DSH WorkBuddy Kit</h1>

<p align="center">
  <strong>All-in-one WorkBuddy (domestic & international) integration and enhancement kit for DeepSeek Harness</strong><br>
  <em>Bundled Patched Provider · Three Access Modes · JSON Multi-Account Import/Export · Host-Styled Dense Model Table · Zero Runtime Dependencies</em>
</p>

<p align="center">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-65a30d" alt="MIT License"></a>
  <img src="https://img.shields.io/badge/DSH-0.2.x%20%7C%200.3.x-4f46e5" alt="DSH 0.2.x | 0.3.x">
  <img src="https://img.shields.io/badge/node-%3E%3D22.19-0f766e" alt="Node >=22.19">
  <img src="https://img.shields.io/badge/dependencies-zero-16a34a" alt="Zero Dependencies">
  <img src="https://img.shields.io/badge/bundled_provider-v1.0.27-0ea5e9" alt="Bundled Provider v1.0.27">
</p>

<p align="center">
  <a href="./README.md">中文</a> · <b>English</b> · <a href="./docs/ARCHITECTURE.md">Architecture</a> · <a href="./CHANGELOG.md">Changelog</a>
</p>

---

## Overview

**DSH WorkBuddy Kit** is a self-contained integration and enhancement plugin that connects WorkBuddy (domestic `codebuddy.cn` and international `workbuddy.ai`) to [DeepSeek Harness (DSH)](https://github.com/deepseek-ai).

With **no build step** and **zero runtime dependencies**, it supports both DSH 0.2.x and 0.3.x and solves the practical gaps of running WorkBuddy inside Harness:

- **Self-contained across DSH versions**: Ships upstream `dsh-workbuddy@1.0.27`'s MIT-licensed host half pre-patched inside `vendor/`. In `vendor` mode you do not need to install `dsh-workbuddy` separately, and you are not blocked by its `engines.dsh >=0.3.0-rc.4` constraint.
- **Pre-applied compaction & image-budget fixes**: Includes context window headroom (`contextHeadroom`), downward `max_tokens` clamping (`outputCap`), and image-budget profile fields (`hostContract`), while keeping upstream's `11128` fingerprint sanitization and session headers intact.
- **Multi-account management & bulk JSON migration**: Opens browser sign-in flows even on headless servers, imports/exports accounts in `buddy-switch` or native provider JSON formats, deduplicates by account ID, and reloads the provider automatically so in-memory caches never overwrite disk files.
- **Host-native UI across four surfaces**: A plugin configuration card, a host-styled Settings section with a dense model table (multiplier badges, per-model image switches, clickable context tiers, real test & speed probes), a composer credits pill, and a model-menu headroom picker.

---

## Highlights

| Area | Capabilities |
| --- | --- |
| **Three access modes** | `vendor` (recommended, bundled provider with zero extra install), `companion` (default backward-compatible mode that auto-patches & relaxes an installed `dsh-workbuddy`), `gateway` (connects DSH to `buddy-switch`'s local OpenAI-compatible gateway) |
| **Four patches & enhancements** | `contextHeadroom` (0/5/10% upward headroom), `outputCap` (downward `max_tokens` clamp preventing `11133`), `hostContract` (0.2.3+ image-budget fields), `modelSurface` (per-model image toggle, clickable context tiers, real test/speed probes) |
| **Accounts & credits** | Per-region account switching/removal, expandable package-grouped credit breakdowns, ≤72h expiry alerts, forced balance refresh, and a live composer credits pill |
| **JSON import / export** | Accepts flat `buddy-switch` exports, native provider credentials, and provider account lists; reloads the provider after writes |
| **Security & footprint** | Zero runtime dependencies; Host/Origin allowlist + in-process random control key; status endpoints never expose plaintext tokens |

---

## Quick Start

### 1. Install the plugin

```sh
dsh plugin --profile web add github:JianZhiHua/dsh-workbuddy-kit
```

### 2. Choose an access mode (`vendor` recommended)

Add or edit the `workbuddy-kit` entry in your profile's `cordis.patch.yml`:

```yaml
- id: workbuddy-kit
  name: dsh-workbuddy-kit
  config:
    mode: vendor # Recommended: mounts the bundled v1.0.27 host half with no dsh-workbuddy install
    # allowedHosts: ["dsh.example.com"] # Extra Host names when opening DSH Web over LAN / reverse proxy
```

> **Note**: For backward compatibility with existing setups, omitting `mode` falls back to `companion`. If you do not have `dsh-workbuddy` installed separately, set `mode: vendor` (and disable or uninstall any old `dsh-workbuddy` bundle to avoid duplicate route registration).

### Comparing the three modes

| Mode | Where the provider runs | Extra setup | Best for |
| --- | --- | --- | --- |
| `vendor` (**Recommended**) | Bundled in `vendor/workbuddy-1.0.27/`, mounted via `ctx.plugin()` | None | Most users: zero extra packages, works on DSH 0.2.x & 0.3.x, all enhancements built in |
| `companion` (default fallback) | An installed `dsh-workbuddy` package, auto-patched & `engines.dsh`-relaxed | Install `dsh-workbuddy` | Existing `dsh-workbuddy` users who want to keep their companion patch setup |
| `gateway` | `buddy-switch` local gateway (`http://127.0.0.1:57891/v1`) | Run `buddy-switch` desktop or Docker | Delegating account pools, check-in, quotas, and outbound sanitization to `buddy-switch` |

Example `gateway` configuration:

```yaml
- id: workbuddy-kit
  name: dsh-workbuddy-kit
  config:
    mode: gateway
    gateway:
      baseUrl: http://127.0.0.1:57891/v1
      apiKeyEnv: WORKBUDDY_GATEWAY_KEY
      # apiKey: sk-wb-… # Optional; can also be supplied via the matching environment variable
```

> In `gateway` mode, accounts belong to `buddy-switch`, so this plugin automatically hides its sign-in and import/export controls.

---

## Four UI Surfaces

The client module registers four native DSH slots that adapt to the host's `--dsw-*` light/dark tokens and Chinese/English locales:

1. **Plugins → DSH WorkBuddy (Configuration Card)**
   Inspect access mode, `engines.dsh` compatibility & loader row diagnostics, sign in/out per region, switch or remove accounts with expandable credit breakdowns, import/export JSON, manage patches (`companion` mode), and pick context headroom.
2. **Settings → WorkBuddy Kit (Settings Section)**
   A daily-driver settings workspace styled to match DSH:
   - Per-region state overview, sign-in/out, accounts & credits, import/export;
   - **Dense model table**: enable checkbox, Free / multiplier badges (`x0.11`), upstream promo badges, **per-model image toggle**, thinking capability status (Reasoning only / Cannot disable / Can disable), **clickable context tiers** (`200K / 500K / 960K / 1M / Auto`, with confirmation before capping downward), max output & reasoning efforts, per-model real `Test` / `Speed test` buttons, and header bulk actions;
   - Auto check-in switch, per-region connectivity tests, and context headroom control.
3. **Composer Right → Credits Pill**
   Displays the active account's balance and refreshes every 5 minutes. When both regions are signed in, displays `CN … · GL …`; hovering reveals the account name and soonest-expiring credit package.
4. **Model Menu → Context Headroom**
   One-click `0% / 5% / 10%` headroom selector right inside the model dropdown.

### Account semantics

- **Sign in / Sign in another account**: Always available; adds or updates that account by `uid` without touching other saved accounts. Opens the authorization URL in your own browser so headless servers work cleanly.
- **Sign out**: Scoped per region and deletes **all** stored accounts for that region (including imported ones). To delete a single account, use **Remove** on that account's row.

---

## Pre-applied Fixes & Enhancements

| Item | Scope | Why it exists |
| --- | --- | --- |
| **Context headroom** (`contextHeadroom`) | `vendor` & `companion` | DSH estimates ~4 chars/token, under-counting Chinese text by 3–5× so compaction fires too late. Declaring `0% / 5% / 10%` *above* the real window lets upstream return a recognized overflow error so pi-ai retries through compaction instead of failing the turn. |
| **Output clamp** (`outputCap`) | `vendor` & `companion` | Compaction requests carry a large default `max_tokens` (e.g. 65536), exceeding models with lower ceilings (`glm-5.4` 32768, `hy4std` 64000). Over-cap values trigger upstream `11133` with no retry; clamping downward to each model's ceiling fixes it. |
| **Harness profile fields** (`hostContract`) | `companion` (upstream since `1.0.25`) | Adds `requestImageBudgetCount` and companion image-budget fields required by `dsh-llm-pi-ai >=0.2.3`, preventing `NaN` image budgets on image-bearing histories. |
| **Model-table extensions** (`modelSurface`) | `vendor` bundled copy | Exposes full per-model metadata (`maxTokens`, `efforts`, `supportsImages`, `onlyReasoning`), adds persisted per-model image toggles (`setModelImages`), real single-request latency & first-byte testing (`testModel`), and downward context-tier caps (`setModelContextTier`). |

Upstream's `11128` fingerprint handling and session header trio remain active inside the vendored host copy.

---

## Account Import & Export

Paste JSON or choose a `.json` file in any of three shapes:

1. **Flat `buddy-switch` export** (array or object): `{ access_token, refresh_token, uid, nickname, domain, expiresAt, … }`
2. **Provider credential**: `{ accessToken, refreshToken, expiresAtMs, uid, domain, … }`
3. **Provider account store**: `{ version: 1, accounts: [{ id, credential }] }`

**Merge rules**:
- **Region detection**: Derived automatically from `domain` (`codebuddy.cn` / `copilot.tencent.com` → domestic, `workbuddy.ai` → international), with manual override if needed.
- **Idempotent deduplication**: Uses the provider's native account ID (`<region>-<sha256(uid)[0..20]>`), so re-importing updates in place while preserving the selected account, notes, and auto check-in flags.
- **Memory sync**: Reloads the provider after writing so its in-memory cache never overwrites the new files.

Export writes the flat `buddy-switch` JSON shape for round-trip portability. **Warning: exported files contain plaintext tokens — store them securely.**

---

## Configuration Reference

Configure under the `workbuddy-kit` row's `config` object in your profile's `cordis.patch.yml`:

| Key | Type | Default | Description |
| --- | --- | --- | --- |
| `mode` | `'vendor' \| 'companion' \| 'gateway'` | `'companion'` | Provider access mode (`'vendor'` recommended for zero-dependency installs) |
| `allowedHosts` | `string[]` | `[]` | Extra `Host` names allowed when accessing DSH Web over LAN or reverse proxy |
| `relaxEngines` | `boolean` | `true` | In `companion` mode, widens an unmet `engines.dsh` upper bound (backs up `package.json` first) |
| `autoRepair` | `boolean` | `true` | In `companion` mode, automatically re-applies patches when upstream files change |
| `autoReload` | `boolean` | `true` | Automatically reloads the provider row / bundle layer after patching or importing |
| `watchIntervalMs` | `number` | `2500` | Polling interval for upstream entry and manifest stamps (`500–60000` ms) |
| `bodyLimitBytes` | `number` | `524288` | Maximum JSON body size for local action requests (`64 KiB–4 MiB`) |
| `pluginDir` | `string` | `''` | Explicit `dsh-workbuddy` directory path in `companion` mode |
| `dshHome` | `string` | `''` | Explicit `$DSH_HOME` directory override (auto-resolved when empty) |
| `provider` | `object` | `{}` | Config object passed through to the bundled provider in `vendor` mode |
| `gateway.baseUrl` | `string` | `'http://127.0.0.1:57891/v1'` | Local gateway URL in `gateway` mode |
| `gateway.apiKeyEnv` | `string` | `'WORKBUDDY_GATEWAY_KEY'` | Environment variable holding the gateway API key |
| `gateway.apiKey` | `string` | `''` | Optional inline gateway API key |

---

## Security Boundary

- **Dual-gate local routes**: Both `/plugins/workbuddy-kit/status` and `/plugins/workbuddy-kit/action` enforce a **Host/Origin allowlist** (blocking DNS rebinding) and an **in-process random control key** (`x-workbuddy-kit-key`, held only in component state and never persisted to `localStorage`/`sessionStorage`).
- **Minimal credential exposure**: The status endpoint returns redacted summaries with no tokens; only key-authenticated `export` requests return credentials.
- **No external calls**: Zero runtime dependencies and no outbound network traffic of its own (other than a user-configured `gateway`).

---

## Upstream Provenance & Limitations

### Upstream tracking

| Upstream | Notes |
| --- | --- |
| **v1.0.27** (2026-12-20) | Currently bundled in `vendor/workbuddy-1.0.27/` with `contextHeadroom`, `outputCap`, and `modelSurface` applied (`hostContract` already upstream). Upstream fixed credit ordering by soonest expiry and added DSH 0.3.x metadata, React 19 peers, update checks, and factory reset. Its `engines.dsh >=0.3.0-rc.4` gate does not restrict `vendor` mode. |
| v1.0.25 | Upstream added image-budget fields, encrypted desktop credential detection, and catalog snapshots with 24h refresh. |
| v1.0.24 | Upstream established `onlyReasoning` precedence, resolving the default-effort `11133` failure. |

### Limitations

- `vendor` mode bundles upstream's **host half** only (excluding upstream's browser overlays and CLI); all day-to-day UI is provided by this package's four slots.
- `gateway` mode is implemented and unit-tested (`/v1/models` probe + `llm-pi-ai` provider writer) but has not yet been end-to-end verified against a live `buddy-switch` instance.
- Substantial upstream refactors require re-vendoring the host copy (process documented in [`vendor/workbuddy-1.0.27/VENDOR.json`](./vendor/workbuddy-1.0.27/VENDOR.json)).

---

## Development & Testing

No build step is needed; tests run directly on Node.js's built-in `node:test`:

```sh
# Run the full test suite (host, transforms, accounts, client sandbox)
npm test

# Syntax check + test suite
npm run check
node --check client.js

# Verify patch anchors against an unpatched upstream dsh-workbuddy/lib/index.js
WORKBUDDY_PRISTINE=/path/to/dsh-workbuddy/lib/index.js npm test
```

See [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) for module responsibilities, request flow, and failure policy.

---

## Credits

- [dsh-workbuddy](https://github.com/Faide-cyber/dsh-workbuddy) (MIT, Faide-cyber) — host half vendored here with attribution and pre-applied patches.
- [qoder-trae-workbuddy-switch](https://github.com/NextAgentX/qoder-trae-workbuddy-switch) (NextAgentX) — flat account export format and the local gateway targeted by `gateway` mode.
- [dsh-connect-workbuddy](https://github.com/dingminhua/dsh-connect-workbuddy) (MIT, LaoDing) — visual reference for the host-styled Settings layout, model multiplier badges, and composer credits pill.

## License

MIT — see [LICENSE](./LICENSE) and [NOTICE.md](./NOTICE.md).
