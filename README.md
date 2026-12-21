<h1 align="center">DSH WorkBuddy Kit</h1>

<p align="center">
  <em>A companion bundle for dsh-workbuddy: import accounts from JSON, manage them per region, and keep two known provider bugs patched.</em>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-65a30d" alt="MIT"></a>
  <img src="https://img.shields.io/badge/dsh-0.2.x-4f46e5" alt="DSH 0.2.x">
  <img src="https://img.shields.io/badge/runtime_dependencies-zero-brightgreen" alt="zero runtime dependencies">
</p>

<p align="center">
  <a href="./README.zh.md">中文</a> · <b>English</b>
</p>

---

[`dsh-workbuddy`](https://github.com/Faide-cyber/dsh-workbuddy) brings WorkBuddy models into DeepSeek Harness. Four gaps make it awkward in daily use:

| Gap | What it costs | What this bundle does |
| --- | --- | --- |
| Accounts can only be added one browser sign-in at a time | Importing an existing set of accounts is a lot of clicking | Reads WorkBuddy / buddy-switch JSON exports and imports a whole batch |
| The plugin has no configuration card of its own | Accounts, credits and model scope are scattered across the Settings page | Adds a card on **Plugins → DSH WorkBuddy**: regions, accounts, switch, delete, import, export |
| The declared context window equals the real ceiling | Chinese text is ~1–1.5 chars/token while DSH estimates 4 chars/token, so compaction fires late and an overflow that the upstream answers kills the turn | Declares 0/5/10% more than the real window, moving the compaction threshold just past true capacity — the upstream then returns an overflow error pi-ai recognises and DSH retries through compaction |
| Compaction requests carry their own `max_tokens` | Model ceilings differ (`glm-5.4` 32768, `hy4std` 64000); an over-cap value makes the upstream answer `11133`, which pi-ai does **not** classify as overflow, so nothing retries and compaction always fails | Clamps `max_tokens` / `max_completion_tokens` to the model's own ceiling, only ever downwards |
| Upstream still declares 0.2.x | After a DSH upgrade its `engines.dsh` no longer matches, the loader skips **every** row it contributes, and accounts and models vanish with nothing in the UI | Widens `engines.dsh` (upper bounds only, the upstream's floor untouched), recomposes that bundle layer, then reports the loader row's real phase and diagnostic |
| `dsh-llm-pi-ai` requires image-budget fields since 0.2.3 | The older provider ships without `requestImageBudgetCount`, so the divisor is `undefined`, the per-image budget becomes `NaN`, and once a history holds one image **every later turn fails** | Adds `requestImageBudgetCount` / `maxRequestImages` / `imageOffloadCountQuantum` (upstream only fixed this in 1.0.25) |

## Three ways to get the provider

One install covers all three; the row's `mode` says which one is live.

| mode | where the provider runs | extra install | for whom |
| --- | --- | --- | --- |
| `vendor` (**recommended**, self-contained) | **inside this package** (`vendor/workbuddy-1.0.23`, MIT, three fixes pre-applied), mounted by this row through `ctx.plugin()` | nothing | anyone who wants one command and no upstream dependency |
| `gateway` (**least maintenance long term**) | **buddy-switch's local gateway** (default `http://127.0.0.1:57891/v1`) | run its Docker image or desktop app and sign in there | anyone willing to run one more service so that accounts, refresh, check-in, quota and the upstream fingerprint sanitizer are maintained by an active project |
| `companion` (default, backwards compatible) | an installed `dsh-workbuddy` package, patched in place by this bundle | the `dsh-workbuddy` package | existing users of that patch stack |

Why `gateway` deserves a look: the two hard parts of talking to WorkBuddy are not model calls — they are (1) the upstream's **literal-fingerprint content check** (`code 11128`, which matches DSH's own `Tokens prefixed by @` line) and (2) the **session header trio** (`X-Conversation-ID` and friends) plus account rotation. `qoder-trae-workbuddy-switch`'s Rust gateway implements both and is actively maintained (`outbound/sanitize.rs` names DSH's fingerprint explicitly). So this bundle only does the Harness-side work: probe `/v1/models`, then write the `workbuddy-gw` provider into `llm-pi-ai` for you (and put the key in the credential store when one is configured) — no hand-edited YAML.

In `vendor` mode the provider is **not** a loader row of its own — it is a child plugin of this row, so the status document reports `vendor.state: mounted` and `provider.row.phase: mounted` with a note saying so. Verified on DSH 0.3.0-rc.2 with the `dsh-workbuddy` bundle disabled: the heartbeat is written again and `/plugins/dsh-workbuddy/{status,control}` move from 404 to 401 (registered, auth-gated).

In `gateway` mode accounts belong to buddy-switch, so the card hides its import/export blocks: writing to a store that is no longer authoritative is worse than not writing.

```yaml
- id: workbuddy-kit
  name: dsh-workbuddy-kit
  config:
    mode: vendor            # vendor | gateway | companion
    # gateway:
    #   baseUrl: http://127.0.0.1:57891/v1
    #   apiKey: sk-wb-…        # or only apiKeyEnv, served by the credential store
    #   apiKeyEnv: WORKBUDDY_GATEWAY_KEY
    allowedHosts: ["dsh.example.com"]
```

> `companion` needs `dsh-workbuddy` installed; `vendor` needs nothing; `gateway` needs buddy-switch running.

## Install

```sh
# 1. the provider
dsh plugin --profile web add github:Faide-cyber/dsh-workbuddy

# 2. this bundle
dsh plugin --profile web add github:JianZhiHua/dsh-workbuddy-kit
```

Start `dsh web`, open **Plugins → DSH WorkBuddy**, and the card is on that page. For development, **Plugins → Add plugin** also installs this checkout as a local directory.

## Importing accounts

The card's import box accepts three JSON shapes:

```jsonc
// 1. the flat export buddy-switch and similar tools write
[{ "uid": "u1", "nickname": "Ada", "domain": "www.workbuddy.ai",
   "access_token": "…", "refresh_token": "…", "expiresAt": 1893456000000 }]

// 2. the provider's own credential shape (one object or an array)
[{ "accessToken": "…", "refreshToken": "…", "expiresAtMs": 1893456000000, "uid": "u1", "domain": "www.codebuddy.cn" }]

// 3. the provider's own account file (migration and restore)
{ "version": 1, "accounts": [{ "id": "global-…", "credential": { "accessToken": "…" } }] }
```

Rules that matter:

- **Region** comes from `domain`: `codebuddy.cn` (or `copilot.tencent.com`) → domestic, `workbuddy.ai` → international. When it cannot be decided, the card asks you to pick one.
- **Deduplication** uses the provider's own account id: `<region>-<sha256(uid || "domain:accessToken")[0..20]>`. Re-importing an account **updates** it instead of adding a second row.
- **The selected account stays selected**; the first account is only chosen when the previously selected one disappeared.
- **Notes and the auto check-in flag** survive an update.
- After an import the provider's row is **reloaded automatically**: it caches the account list in memory and would otherwise write that stale list back over the files just written. Set `autoReload: false` to keep reloads manual.

**Export** writes `workbuddy-accounts-<timestamp>.json` in buddy-switch's flat shape, so accounts can move between the two tools in either direction. That file contains plaintext tokens.

## Staying compatible with 0.3+ (companion mode)

Upstream has not been updated for a long time, so "wait for the upstream to support the new release" is not a plan. This bundle owns that layer:

1. **Widen the declaration.** The running DSH version is compared with the provider's `engines.dsh`. On a mismatch, every alternative's upper bound is replaced with the next minor (`<0.4.0-0` on a `0.3.x` Harness, matching how DSH writes its own ranges) while **every lower bound stays untouched** — a floor is the upstream's statement about the API it was written against, and lowering it is how a plugin ends up on a Harness it never supported. The original is backed up as `package.json.kit-backup-<timestamp>` and the card restores it.
2. **Recompose the bundle layer.** Editing the declaration is not enough: the row was never contributed, so a row-level reload has nothing to reload. The layer is disabled and re-enabled, which re-runs the compatibility check. When a row does exist, the row is recomposed in place.
3. **Report what actually happened.** The action returns `mechanism` (`bundle` or `row`), `application`, and the loader row's `phase` and `diagnostic` read back afterwards. A widened declaration is **not** a compatibility claim: if the provider really calls a removed API, the row shows `failed` and the card says so.
4. **Fill the contract fields.** Since 0.2.3 the Harness requires image-budget fields the older provider omits (see the table above).

Container and desktop behave the same; only "who opens the authorization page" differs. In a container there is no browser, so the card hands the URL to *your* browser; on the desktop build the local browser works just as well. Before writing a patched bundle the syntax check prefers `DSH_NODE_EXECUTABLE`, because on the desktop build `process.execPath` is the Electron binary and `--check` would launch the application; when no real Node is available the check is skipped and labelled as skipped rather than faked.

## How the patching behaves (companion mode)

Both patches rewrite the **installed** `dsh-workbuddy/lib/index.js`, because both values are constructed inside that bundle and are not reachable from another plugin.

- **All or nothing.** Every anchor must occur exactly once in the pristine bundle before anything is replaced. If a release moves one, the whole write is refused and the card names the anchor and how often it occurred — never a half-patched file.
- **Syntax before commit.** The patched source is written to a sibling `.mjs` and checked with `node --check` first; a result that does not parse is discarded and the live file is untouched.
- **Backups.** Each write copies the file to `lib/index.js.kit-backup-<timestamp>` first. "Restore backup" only ever uses those, never `.orig-*` files left by other scripts.
- **Self-repair.** The watcher compares `lib/index.js` mtime+size every 2.5 s; a change (a `pnpm install` reinstall, a plugin upgrade) is debounced by 1.5 s and the missing patches are re-applied, then the row is reloaded. It polls instead of using `fs.watch` because pnpm replaces the file by rename, which silently ends a watch on the old inode.
- **Version aware.** The anchors are verified against `dsh-workbuddy@1.0.23`–`1.0.26` builds (CI runs against the real artifact). Once upstream fixes one of them, that patch reports "applied" or "mismatch" and is skipped without affecting the others; `hostContract` is already applied on 1.0.25+.

## Configuration

```yaml
- id: workbuddy-kit
  name: dsh-workbuddy-kit
  config:
    autoRepair: true          # re-apply missing patches automatically (default true)
    autoReload: true          # reload the provider after patching / importing (default true)
    relaxEngines: true        # widen an unmet engines.dsh automatically (default true, backed up)
    watchIntervalMs: 2500     # polling interval, 500–60000
    allowedHosts: []          # LAN authorities the card may be served from
    # pluginDir: /data/dsh/profiles/web/node_modules/dsh-workbuddy   # inferred from the profile by default
```

> The context headroom (0/5/10%) is **not** a setting of this bundle: it belongs to the provider. The card changes it through the provider's own `setContextWindowHeadroom` control action, which persists to the provider's settings file and applies immediately.

## Diagnosis: installed, yet nothing happens

The usual cause is a **version mismatch**, not a broken plugin. When `dsh-workbuddy`'s `engines.dsh` does not accept the running DSH version, the loader skips **every** row the bundle contributes: the bundle still looks enabled and its files are all there, but the provider is not running, its status route answers 404, accounts and models disappear together, and nothing in the UI explains why.

The card reads the provider's `engines.dsh` and the running DSH version and says so, naming both versions and the range. For example `dsh-workbuddy@1.0.23`–`1.0.26` declares `>=0.2.0-rc.2 <0.2.1-0 || >=0.2.1-rc.1 <0.3.0-0`, which skips the whole bundle on DSH `0.3.0-rc.2`.

There are only two ways out, and both are your call: move to a provider release that declares support for that DSH version, or grant a **version exemption** for that exact pair in Plugin Manager (possible crashes and data loss — your risk). This bundle's patching, import and export do not depend on the provider running, so accounts can be prepared before it loads.

## Where it shows up

- **Plugins → DSH WorkBuddy**: the full card (sign-in, accounts, import, export, patch state, headroom).
- **Settings → WorkBuddy Kit**: the same account surface as the card — sign-in and logout per region, the account list (edition, expiry, balance, an expandable per-package credits breakdown, nearest expiring package), JSON import and export — plus model scope (free / all), per-model switches, enable/disable all, auto check-in, per-region connectivity test, and the headroom tiers. Upstream's browser half is not part of the `vendor` copy, so this section is registered by this bundle (`settings.section` id `workbuddy-kit`, coexisting with upstream's section in companion mode).
- **Model menu**: one extra row, "Context window headroom", with the three tiers one click away.

Two account semantics, identical in both surfaces: **sign-in** can be used at any time and *adds or updates that account* (merged by uid, other accounts untouched), so several accounts can be added one after another; **sign out** deletes **every** account of that region (credential files and the list). Use the per-account 「删除」 to remove just one.

## Security boundary

Both local routes pass two gates, the same ones the provider puts on its own routes:

1. **Host + Origin allowlist.** Loopback is always accepted; a LAN authority must be listed in `allowedHosts`. This drops DNS-rebinding pages, whose Host names the attacker's domain even though the socket reached this process.
2. **An in-process random key.** State-changing requests must carry `x-workbuddy-kit-key`, which only the same-origin card was ever handed. Loopback alone is not authentication: any local process can send `Host: 127.0.0.1`.

The status document contains **no tokens**; only the key-protected `export` action returns credentials.

## Limitations

- The patches edit a compiled artifact, not an API. If upstream restructures those two regions the patches stop applying — the card says so, it does not fail silently.
- All three changes are process-local: if another tool rewrites `lib/index.js` while the Harness runs, the next poll puts the patches back.
- The newer desktop builds wrap tokens in a `$wbEncrypted` envelope that cannot be decrypted here; use the provider's own OAuth sign-in, or export flat JSON from buddy-switch and import that.
- The provider's own card and Settings page remain the place for model scope, disabled models and connectivity probes; this bundle does not duplicate them.

## Development

```sh
node --test                       # 59 cases, plain node:test, zero dependencies
WORKBUDDY_PRISTINE=/path/to/dsh-workbuddy/lib/index.js node --test   # also patch a real bundle
node --check client.js            # browser half syntax
```

Transforms and their anchors: `lib/transforms.mjs`. Engine (validation, syntax check, backups, restore): `lib/patch.mjs`.

## Credits

- [dsh-workbuddy](https://github.com/Faide-cyber/dsh-workbuddy) (MIT, Faide-cyber) — the provider this bundle complements; its source is never modified, only two spots of its built artifact.
- [qoder-trae-workbuddy-switch](https://github.com/NextAgentX/qoder-trae-workbuddy-switch) (NextAgentX) — the account export shape and multi-account semantics this bundle follows.

## License

MIT
