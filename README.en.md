<p align="center">
  <img src="./icon.svg" width="64" height="64" alt="DSH WorkBuddy Kit">
</p>

<h1 align="center">DSH WorkBuddy Kit</h1>

<p align="center">
  <strong>Standalone all-in-one WorkBuddy (domestic & international) plugin for DeepSeek Harness</strong><br>
  <em>One-Command Install · Zero Upstream Dependencies · buddy-switch JSON Import/Export · Host-Styled Dense Model Table · Zero Runtime Dependencies</em>
</p>

<p align="center">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-65a30d" alt="MIT License"></a>
  <img src="https://img.shields.io/badge/DSH-0.2.x%20%7C%200.3.x-4f46e5" alt="DSH 0.2.x | 0.3.x">
  <img src="https://img.shields.io/badge/node-%3E%3D22.19-0f766e" alt="Node >=22.19">
  <img src="https://img.shields.io/badge/dependencies-zero-16a34a" alt="Zero Dependencies">
  <img src="https://img.shields.io/badge/standalone-all--in--one-0ea5e9" alt="Standalone All-in-One">
</p>

<p align="center">
  <a href="./README.md">中文</a> · <b>English</b> · <a href="./docs/ARCHITECTURE.md">Architecture</a> · <a href="./CHANGELOG.md">Changelog</a>
</p>

---

## Overview

**DSH WorkBuddy Kit** is a **standalone, all-in-one WorkBuddy plugin** connecting both domestic (`codebuddy.cn`) and international (`workbuddy.ai`) WorkBuddy accounts to [DeepSeek Harness (DSH)](https://github.com/deepseek-ai).

With **no build step**, **zero runtime dependencies**, and **no external upstream plugin dependency**, it runs directly on DSH 0.2.x and 0.3.x out of the box:

- **Full-featured & self-contained**: No mode switches and no separate WorkBuddy packages required — install once and the complete built-in provider core starts automatically.
- **Built-in compaction & stability safeguards**: Ships with upward context-window headroom (`0% / 5% / 10%`), downward `max_tokens` clamping per model (preventing `11133` compaction failures), image-budget profile fields, and `11128` fingerprint/session handling.
- **Multi-account management & `buddy-switch` JSON import/export**: Opens browser sign-in flows directly (even on headless servers), imports/exports **`buddy-switch` JSON** (as well as native credential and account-store files), deduplicates by `uid`, and reloads the core automatically.
- **Four host-styled UI surfaces**: A plugin configuration card, a host-styled Settings workspace with a dense model table (multiplier badges, per-model image switches, clickable context tiers, real test & speed probes), a composer credits pill, and a model-menu headroom selector.

---

## Highlights

| Area | Capabilities |
| --- | --- |
| **Standalone all-in-one** | Complete built-in WorkBuddy core with no mode switching, no external plugin dependencies, and zero third-party runtime packages |
| **Accounts & credits** | Per-region sign-in/out, multi-account switching/removal, expandable package-grouped credit breakdowns, ≤72h expiry warnings, forced refresh, and a live composer balance pill |
| **JSON import / export** | Accepts flat `buddy-switch` JSON arrays/objects (plus native credential and account-store shapes) and reloads in-memory state automatically |
| **Dense model table** | Enable checkbox, Free / multiplier badges (`x0.11`), promo badges, per-model image switches, thinking capability state, clickable context tiers (`200K / 500K / 960K / 1M / Auto`), real single-request latency & first-byte probes |
| **Stability & utilities** | `0% / 5% / 10%` context headroom, downward `max_tokens` clamping, auto check-in switch, and per-region connectivity tests |
| **Security boundary** | Host/Origin allowlist + in-process random control key on local routes; status responses never expose plaintext tokens |

---

## Quick Start

### 1. Install the plugin

```sh
# Way 1 (recommended; no git needed):
dsh plugin --profile web add https://codeload.github.com/JianZhiHua/dsh-workbuddy-kit/tar.gz/refs/heads/main

# Pin a commit (replace <commit> with the full sha, e.g. cafda8416bfa697a44380f11257b081165aafe1a):
dsh plugin --profile web add https://codeload.github.com/JianZhiHua/dsh-workbuddy-kit/tar.gz/<commit>

# Way 2 (requires git on PATH): the github: shorthand is a git clone and fails without git.
```

Once installed, the built-in provider starts automatically — no extra packages or mode configuration are needed.

> Why not `github:JianZhiHua/dsh-workbuddy-kit`? That is pnpm's git shorthand and needs a `git` executable (often missing on Windows: `'git' is not recognized` / `Failed to resolve git dependency`). The tarball URLs above download the source archive over HTTPS — no git, no build scripts. The package is not on npm yet (`dsh-workbuddy-kit` is unclaimed), so the bare package name will not resolve.

> If you previously installed a legacy `dsh-workbuddy` package, disable or uninstall it so routes do not conflict.

### 2. Optional configuration (LAN / reverse proxy)

Local routes accept loopback requests by default. When accessing DSH Web over a LAN or reverse proxy, add your hostname to `allowedHosts` in your profile's `cordis.patch.yml`:

```yaml
- id: workbuddy-kit
  name: dsh-workbuddy-kit
  config:
    allowedHosts: ["dsh.example.com"]
```

---

## Four UI Surfaces

The browser module registers four native DSH slots that follow the host's `--dsw-*` light/dark tokens and Chinese/English locales:

1. **Plugins → DSH WorkBuddy Kit (Configuration Card)**
   View core runtime status with manual reload, sign in/out per region, manage accounts & expandable credit breakdowns, import/export `buddy-switch` JSON, and set context headroom.
2. **Settings → WorkBuddy Kit (Settings Section)**
   Full daily-driver workspace:
   - Per-region state overview, sign-in/out, accounts & credits, import/export;
   - **Dense model table**: enable toggle, Free / multiplier badges, promo badges, **per-model image toggle**, thinking capability status (Reasoning only / Cannot disable / Can disable), **clickable context tiers** (`200K / 500K / 960K / 1M / Auto`, with confirmation before capping downward), max output & reasoning efforts, per-model real `Test` / `Speed test` buttons, and bulk actions;
   - Auto check-in switch, per-region connectivity tests, and context headroom picker.
3. **Composer Right → Credits Pill**
   Shows the active account's balance, refreshed every 5 minutes (`CN … · GL …` when both regions are signed in); hover for account name and soonest-expiring package.
4. **Model Menu → Context Headroom**
   One-click `0% / 5% / 10%` headroom switcher at the bottom of the model dropdown.

### Account semantics

- **Sign in / Sign in another account**: Always available; adds or updates that account by `uid` without affecting other accounts. Opens the authorization URL in your browser so headless servers work cleanly.
- **Sign out**: Scoped per region and deletes **all** stored accounts for that region (including imported ones). Use **Remove** on an individual account row to delete just one.

---

## Account Import & Export (`buddy-switch` Compatible)

Paste text or pick a `.json` file in any of these formats:

1. **Flat `buddy-switch` JSON** (array or single object): `{ access_token, refresh_token, uid, nickname, domain, expiresAt, … }`
2. **Native credential object**: `{ accessToken, refreshToken, expiresAtMs, uid, domain, … }`
3. **Native account-store file**: `{ version: 1, accounts: [{ id, credential }] }`

**Merge rules**:
- **Region detection**: Derived from `domain` (`codebuddy.cn` / `copilot.tencent.com` → domestic, `workbuddy.ai` → international), with manual selection when a record omits a domain.
- **Idempotent dedup**: Computes the stable account ID `<region>-<sha256(uid)[0..20]>`, updating existing records in place while preserving selection, notes, and check-in flags.
- **Automatic reload**: Reloads the built-in core after writing disk files so in-memory state stays synchronized.

Exports write the flat `buddy-switch` JSON shape for two-way portability. **Warning: exported files contain plaintext tokens — keep them secure.**

---

## Built-in Enhancements

| Feature | What it solves |
| --- | --- |
| **Context headroom** (`0% / 5% / 10%`) | DSH estimates ~4 chars/token, under-counting Chinese prompts so compaction fires too late. Declaring modest upward headroom ensures upstream returns a recognized overflow error and triggers normal compaction retries instead of hard turn failures. |
| **Output token clamp** (`max_tokens`) | Compaction requests send high default `max_tokens` values that exceed lower model ceilings (`glm-5.4` 32768, `hy4std` 64000), triggering non-retried `11133` errors. Values are clamped downward to each model's real ceiling. |
| **Per-model image switch** | Disable image input for individual multimodal models without disabling the model itself. |
| **Clickable context tiers** | Cap any model downward to `200K / 500K / 960K / 1M` or return to `Auto` (confirms before lowering below the current window). |
| **Real test & speed probes** | Sends one tiny real request (`max_tokens: 1`) per model and reports status, first-byte latency, and total latency. |

---

## Configuration Reference

All options are optional and live under `workbuddy-kit.config` in your profile's `cordis.patch.yml`:

| Key | Type | Default | Description |
| --- | --- | --- | --- |
| `allowedHosts` | `string[]` | `[]` | Extra `Host` names permitted when accessing DSH Web over LAN or reverse proxy |
| `autoReload` | `boolean` | `true` | Automatically reloads the built-in core after importing accounts |
| `bodyLimitBytes` | `number` | `524288` | Max JSON body size for local action requests (`64 KiB–4 MiB`) |
| `dshHome` | `string` | `''` | Explicit `$DSH_HOME` directory override (auto-resolved when empty) |
| `provider` | `object` | `{}` | Extra config object forwarded to the built-in provider core |

---

## Security Boundary

- **Dual-gate local routes**: Both `GET /plugins/workbuddy-kit/status` and `POST /plugins/workbuddy-kit/action` enforce a **Host/Origin allowlist** (blocking DNS rebinding) and an **in-process random control key** (`x-workbuddy-kit-key`, held only in component state and never persisted to `localStorage`/`sessionStorage`).
- **Minimal credential exposure**: Status responses never include plaintext tokens; only key-authenticated `export` requests return credentials.
- **Zero external dependencies**: Built strictly on Node.js built-ins and self-contained package code.

---

## Development & Testing

No build step is needed; run checks directly on Node.js's built-in `node:test`:

```sh
# Syntax checks + full test suite
npm run check
node --check client.js
```

See [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) for module layout, request flow, and browser slot details.

---

## Credits & License

- MIT License — see [LICENSE](./LICENSE) and third-party attributions in [NOTICE.md](./NOTICE.md).
- Account JSON format is compatible with [qoder-trae-workbuddy-switch](https://github.com/NextAgentX/qoder-trae-workbuddy-switch); host-styled Settings layout and model table cues inspired by [dsh-connect-workbuddy](https://github.com/dingminhua/dsh-connect-workbuddy).
