# Architecture

## Shape of the bundle

One row (`workbuddy-kit`) with a Host half and a browser half, no build step and no
runtime dependencies — a profile-installed plugin has no dependency tree of its
own, so a bare `@deepseek-ai/*` import would resolve from nowhere.

```
index.js            plugin row: config, routes, watcher, action dispatch
lib/paths.mjs       $DSH_HOME / profile / provider directory resolution
lib/transforms.mjs  the two source transforms, as pure source -> source functions
lib/patch.mjs       inspect / apply / restore around them (anchors, node --check, backups)
lib/accounts.mjs    parse exports, merge into the provider's account documents, read back
lib/atomic.mjs      the provider's own lock + atomic write protocol, reimplemented
lib/compat.mjs      minimal SemVer range check for the provider-vs-Harness verdict
lib/manifest.mjs    the one manifest edit: widen engines.dsh, back it up, restore it
lib/gateway.mjs     gateway mode: /v1/models probe + the llm-pi-ai provider edit
lib/vendor.mjs      vendor mode: mount the provider bundled under vendor/
lib/http.mjs        Host/Origin fence, control key, JSON body/response helpers
lib/reload.mjs      recompose the provider's loader row
client.js           the card and the model-menu row
vendor/workbuddy-1.0.23/  upstream host half, MIT, three fixes pre-applied
```

## Three modes

`mode` decides where the provider runs, and therefore what this bundle does:

| mode | mechanism | what this bundle owns |
| --- | --- | --- |
| `companion` | patches an installed `dsh-workbuddy` on disk and widens its `engines.dsh` | the patch engine, the manifest layer, account import/export |
| `vendor` | imports `vendor/workbuddy-1.0.23/lib/index.js` and mounts it with `ctx.plugin()` | the vendored copy (already patched) plus the same account surfaces |
| `gateway` | writes a `workbuddy-gw` provider into `llm-pi-ai` pointing at buddy-switch | the probe and the profile edit — accounts, refresh, check-in and the upstream fingerprint sanitizer stay in buddy-switch |

Verified in this deployment: with the upstream bundle disabled, `vendor.state` reaches
`mounted`, the provider's heartbeat file is written again, and its two local routes
answer 401 instead of 404 — the provider is serving from inside this package.

Vendoring exists because a package can only contribute loader rows through its
own bundle patch, and a directory inside a package is not a package; a child
plugin is the mechanism that actually mounts it. Two guards keep it safe: an
active `dsh-workbuddy` row makes it skip (a duplicate route path throws), and a
failed import is reported in the status document instead of failing the row.

Gateway mode exists because the upstream's hard parts — literal-fingerprint
sanitization for `11128` and the session header trio — are already implemented
and maintained in `qoder-trae-workbuddy-switch`'s Rust gateway. Reimplementing
them here would be a fork with worse coverage than the thing it forked.

`lib/compat.mjs` exists because a bundle whose `engines.dsh` excludes the running
Harness is loaded as a bundle but contributes no rows at all: it looks installed,
enabled and completely inert. Reading the provider's own range and comparing it
with the running version turns that silent state into one sentence on the card.
The range subset is deliberate (comparators and `||` only); a range outside it
answers "unknown" instead of a wrong verdict.

## Why the patches live in a companion bundle

`dsh-workbuddy` builds two values entirely inside its own compiled bundle:

- the pi-ai provider profile, where `contextWindow` is declared;
- the outgoing chat request body, from which `max_tokens` comes.

Neither is reachable from another plugin — there is no provider-profile middleware,
and the request is assembled below the event surface the Harness exposes. A
downstream fix therefore has exactly one place to land: that file. The alternative,
forking the provider, would duplicate ~12k lines and tie this repository to every
upstream release, so the bundle instead edits two small, anchored regions and
reports honestly when an anchor has moved.

## Request flow

```
browser card ──GET  /plugins/workbuddy-kit/status──► status document (no tokens; manifest + loader row included)
             ──POST /plugins/workbuddy-kit/action──► import | export | patch | restore | reload
                                                        │
                                            accounts.mjs│patch.mjs
                                                        ▼
                             $DSH_HOME/.workbuddy-*-auth.json(.accounts.json)
                             <profile>/node_modules/dsh-workbuddy/lib/index.js
                             <profile>/node_modules/dsh-workbuddy/package.json
                                                        │
                                              reload.mjs▼
              row exists?  pluginManager.setPluginEnabled(row, true)
              no row?      pluginManager.setBundleEnabled(bundle, false → true)
                                                        │
                                          read back the loader row
```

Provider-owned concerns stay with the provider: the card calls
`/plugins/dsh-workbuddy/status` and `/plugins/dsh-workbuddy/control` for sign-in,
account switching, removal, and the headroom tier, using the provider's own
control key. This bundle never proxies those.

## Failure policy

| Situation | Behaviour |
| --- | --- |
| Provider not installed | Status reports `found: false`; actions answer `ok: false`; nothing is written |
| Anchor moved by an upstream release | That transform reports `unsupported` with the anchor label and count; other transforms still apply |
| Patched source does not parse | The write is discarded, the live file is untouched, the error names the check |
| Account sidecar unreadable | The import is refused (`unreadable-store`) instead of overwriting a file that may hold the only copy |
| Reload cannot settle | The action still returns `ok: true` with `reload.ok: false` and a detail the card shows |
| Another writer holds the account lock | The lock protocol waits, then fails with `FILE_LOCK_TIMEOUT` rather than writing underneath it |
| `engines.dsh` excludes the running Harness | The range is widened (upper bounds only) and the bundle layer recomposed; the card then reports the row's phase and diagnostic, because a widened declaration is not a compatibility claim |
| A patch is refused after the manifest edit | The manifest change is still reported; the transform error rides along instead of discarding it |

## Testing

`node --test` covers: engine mechanics (anchors, all-or-nothing, syntax rejection,
backup/restore), both transforms on synthetic sources, the account documents
(shapes, dedup, region rules, corrupt files, export round-trip), the routes
(key gate, trust fence, import, export, reload reporting), and the browser half
(module contract, slot registrations, mount). With `WORKBUDDY_PRISTINE` pointing
at an unpatched `dsh-workbuddy/lib/index.js` the transforms are additionally
applied to that real artifact; CI downloads the release tarball to do exactly that.
