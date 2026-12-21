<h1 align="center">DSH WorkBuddy Kit</h1>

<p align="center">
  <em>WorkBuddy (domestic and international) for DeepSeek Harness, self-contained: the provider ships inside this package, so the unmaintained <code>dsh-workbuddy</code> package is no longer required.</em>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-65a30d" alt="MIT"></a>
  <img src="https://img.shields.io/badge/dsh-0.2.x%20%7C%200.3.x-4f46e5" alt="DSH 0.2.x / 0.3.x">
  <img src="https://img.shields.io/badge/runtime_dependencies-zero-brightgreen" alt="zero runtime dependencies">
  <img src="https://img.shields.io/badge/provider-bundled-0ea5e9" alt="provider bundled">
</p>

<p align="center">
  <a href="./README.md">中文</a> · <b>English</b>
</p>

---

## One line

`dsh plugin --profile web add github:JianZhiHua/dsh-workbuddy-kit` — one command, **no `dsh-workbuddy` install needed**. The provider (upstream 1.0.27's host half, MIT) is bundled under `vendor/` and mounted by this plugin; accounts, balances, model switches, context headroom and the compatibility patches all live here.

## Why it no longer depends on upstream

`dsh-workbuddy` stopped being maintained and its `engines.dsh` blocks it on DSH 0.3 (the whole bundle contributes no rows, and nothing in the UI explains why). Since 1.2 this plugin **vendors upstream's host half**:

- code: `vendor/workbuddy-1.0.27/` (upstream v1.0.27 `lib/index.js` + `lib/host-heartbeat-*.js` + LICENSE + `VENDOR.json` provenance), MIT, attribution kept;
- mount: this row runs it as a child plugin through `ctx.plugin()` (a directory is not a package, and loader rows can only come from a bundle patch — this is the mechanism that actually works);
- fixes: three patches are pre-applied at vendoring time, so no patch scripts and no `workbuddy-patch-guard` are needed;
- result: the `dsh-workbuddy` package can be disabled or removed entirely.

## The three pre-applied fixes

| Fix | Why |
| --- | --- |
| **Context headroom** (`contextWindowHeadroom`) | Declares each model's window 0/5/10% above the real one (default follows config). DSH estimates 4 chars/token, which under-estimates Chinese by 3–5×, so compaction fired too late; declaring slightly *more* moves the threshold past true capacity, where the upstream answers an overflow error pi-ai recognises and DSH retries through compaction instead of failing the turn. |
| **Output clamp** (`clampOutputTokens`) | Compaction requests carry their own `max_tokens` (65536 by default) while model ceilings differ (`glm-5.4` 32768, `hy4std` 64000). Over-cap values make the upstream answer `11133`, which pi-ai does **not** treat as overflow — nothing retries and compaction always dies. The cap is clamped to the model's own ceiling, only ever downwards. |
| **Harness profile fields** (`requestImageBudgetCount`, …) | `dsh-llm-pi-ai` has required image-budget fields since 0.2.3; a missing divisor makes the per-image budget `NaN`, and once a history holds a single image every later turn fails. (Upstream fixed this in 1.0.25; 1.0.27 ships it.) |

Upstream's `11128` handling (rewriting prompt fingerprints and inserting line breaks when the gateway matches literal content, plus the session header trio) keeps running with the vendored code — it is the capability easiest to lose when "replacing upstream", and the one most worth keeping.

## Three ways to run it

| mode | where the provider runs | extra install | for whom |
| --- | --- | --- | --- |
| `vendor` (**default**) | inside this package, mounted with `ctx.plugin()` | none | almost everyone: one command, no upstream dependency |
| `gateway` | buddy-switch's local gateway (`127.0.0.1:57891/v1`) | run its Docker image or desktop app | when account pools, check-in, quotas and the fingerprint sanitizer should be maintained by an active project |
| `companion` | an installed `dsh-workbuddy` package, patched and `engines.dsh`-relaxed by this plugin | install `dsh-workbuddy` | existing users of that patch stack |

```yaml
- id: workbuddy-kit
  name: dsh-workbuddy-kit
  config:
    mode: vendor            # vendor | gateway | companion
    allowedHosts: ["dsh.example.com"]   # LAN / reverse proxy
    # gateway:
    #   baseUrl: http://127.0.0.1:57891/v1
    #   apiKeyEnv: WORKBUDDY_GATEWAY_KEY
    #   apiKey: sk-wb-…
```

In `gateway` mode accounts belong to buddy-switch, so this plugin hides its import/export surfaces.

## Where it shows up

Four places, sharing one account/credits component:

- **Plugins → DSH WorkBuddy**: the full card (mode, sign-in/out, accounts, balance with expandable per-package credits, import/export, patch state, headroom).
- **Settings → WorkBuddy Kit**: a section styled like DSH's own settings — status line, sign-in/out, accounts (edition, expiry, balance, nearest expiring package), import, export, a dense **model table** (enable checkbox, multiplier and promo badges, per-model image switch, thinking capability as text, **clickable context tiers** — 200K/500K/960K/1M/auto, with a confirmation before dropping below the current value — max output and efforts, per-row real probe/speed test (one tiny request each) and bulk actions in the header), auto check-in, per-region connectivity test, headroom.
- **Composer credits pill**: the current region's balance, refreshed every 5 minutes; shows `CN … · GL …` when both regions have accounts.
- **Model menu**: one row, "Context window headroom", three tiers one click away.

Two account semantics, identical in both surfaces: **sign-in** can be used at any time and *adds or updates that account* (merged by uid, others untouched); **sign out** deletes **every** account of that region (credential files and list). Use the per-account 「删除」 to remove just one.

## Account import / export

Import accepts three JSON shapes (paste or pick a file): the flat buddy-switch export (`access_token` / `refresh_token` / `uid` / `domain` / `expiresAt`), the provider's own credential (`accessToken` / `refreshToken` / `expiresAtMs`), or the provider's account file (`{ version: 1, accounts: [{ id, credential }] }`).

Region comes from the domain (`codebuddy.cn` / `copilot.tencent.com` → domestic, `workbuddy.ai` → international); dedup uses the provider's own account id (`<region>-<sha256(uid)[0..20]>`), so re-importing updates instead of duplicating; the selected account stays selected; notes and the auto check-in flag survive; the provider row is reloaded after an import because it caches the account list in memory.

Export writes buddy-switch's flat shape, so accounts move between the two tools either way. The file contains plaintext tokens.

## Configuration

```yaml
- id: workbuddy-kit
  name: dsh-workbuddy-kit
  config:
    mode: vendor            # see above
    relaxEngines: true      # companion mode: widen an unmet engines.dsh
    autoRepair: true        # companion mode: re-apply missing patches
    autoReload: true        # reload the provider after patching / importing
    watchIntervalMs: 2500
    allowedHosts: []
    # pluginDir: …          # companion mode: where dsh-workbuddy lives
```

## Security boundary

Both local routes (`/plugins/workbuddy-kit/{status,action}`) pass two gates, the same ones the provider uses: a **Host/Origin allowlist** (drops DNS-rebinding pages) and **an in-process random key** (`x-workbuddy-kit-key`, handed only to the same-origin card). The status document carries no tokens; only the key-protected `export` action returns credentials. The package has zero runtime dependencies and makes no network calls of its own (except a gateway you configure).

## Limitations

- In `vendor` mode upstream's browser half is not shipped, so its check-in notifications and probe overlays are absent (this plugin covers accounts, balances, models, the check-in switch and connectivity testing with its card and settings section).
- `gateway` mode has not been verified against a real gateway yet (the code is ready: probe `/v1/models`, then write `workbuddy-gw` into `llm-pi-ai`).
- If upstream changes its interfaces substantially, the vendored copy must be re-carried (`VENDOR.json` documents how).

## Upstream history

| Upstream | What we did |
| --- | --- |
| **v1.0.27** (2026-12-20) | Re-vendored: re-applied `contextHeadroom` + `outputCap` (`hostContract` is upstream now). That release fixed credit-row ordering by soonest expiry, added DSH 0.3.x compatibility metadata, React 19 peers, release-update checks and a WorkBuddy-only factory reset, plus JSON account import. Its `engines.dsh` says `>=0.3.0-rc.4`, newer than 0.3.0-rc.2 — the vendor mount path is not subject to that gate. |
| v1.0.25 | image-budget fields, encrypted desktop auth detection, catalog snapshot + 24 h refresh |
| v1.0.24 | `onlyReasoning` precedence, fixing the "default effort → 11133" failure |

## Development

```sh
node --test                                   # 72 cases, plain node:test, zero dependencies
WORKBUDDY_PRISTINE=/path/to/1.0.27/index.js node --test   # verify anchors against the real artifact
node --check client.js
```

CI downloads the real upstream artifact on every push and runs the full suite.

## Credits

- [dsh-workbuddy](https://github.com/Faide-cyber/dsh-workbuddy) (MIT, Faide-cyber) — its host half is vendored here with three fixes pre-applied.
- [qoder-trae-workbuddy-switch](https://github.com/NextAgentX/qoder-trae-workbuddy-switch) (NextAgentX) — the account export shape, and the local gateway `gateway` mode targets (it implements the 11128 sanitizer and the session header trio).
- [dsh-connect-workbuddy](https://github.com/dingminhua/dsh-connect-workbuddy) (MIT, LaoDing) — the visual reference for this release (host-styled settings, multiplier badges, composer credits pill).

## License

MIT. See [LICENSE](LICENSE) and [NOTICE.md](NOTICE.md).
