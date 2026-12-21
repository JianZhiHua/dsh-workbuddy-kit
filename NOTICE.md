# Notice

This repository contains original MIT-licensed code (`index.js`, `client.js`, `lib/*`, `test/*`, `locale/*`, `icon.svg`) alongside one vendored MIT-licensed upstream host artifact (`vendor/workbuddy-1.0.27/`). Third-party provenance and attributions are listed below.

## dsh-workbuddy

- **Source**: https://github.com/Faide-cyber/dsh-workbuddy
- **License**: MIT, Copyright (c) 2026 Faide-cyber
- **Vendored copy (`vendor/workbuddy-1.0.27/`)**:
  Contains upstream `dsh-workbuddy@1.0.27`'s compiled host half (`lib/index.js` and `lib/host-heartbeat-*.js`), copied from the MIT-licensed release and patched in place with this bundle's `contextHeadroom`, `outputCap`, and `modelSurface` changes (`hostContract` was already included upstream since 1.0.25). The upstream `LICENSE` file and a detailed provenance record (`vendor/workbuddy-1.0.27/VENDOR.json`) travel alongside the code. Upstream's browser half (`lib/client.js`) and CLI (`lib/bin.js`) are deliberately not vendored.
- **Companion-mode interop**:
  In `companion` mode, this bundle reads an installed `dsh-workbuddy` package's files, account documents (`<auth>.json` + `<auth>.json.accounts.json`), and local control routes, uses its account ID scheme (`<region>-<sha256(uid || "domain:accessToken")[0..20]>`), reimplements its `withFileLock` / `writeFileAtomic` protocol in `lib/atomic.mjs`, and applies anchored source transforms defined in `lib/transforms.mjs`.
- **CI anchor checks**:
  Tests may download an upstream release tarball in CI when `WORKBUDDY_PRISTINE` is configured to verify transform anchors against an unpatched build.

## qoder-trae-workbuddy-switch

- **Source**: https://github.com/NextAgentX/qoder-trae-workbuddy-switch
- **License**: See the upstream repository (no code from that repository is copied here).
- **Used for**:
  - The local OpenAI-compatible gateway targeted by `mode: gateway`, including outbound `11128` sanitization and session header handling maintained by that project.
  - Interoperability with its flat JSON account export/import format (`uid`, `nickname`, `domain`, `access_token`, `refresh_token`, `expiresAt`, `auth_raw`, `profile_raw`).

## dsh-connect-workbuddy

- **Source**: https://github.com/dingminhua/dsh-connect-workbuddy
- **License**: MIT, Copyright (c) LaoDing (no code from that repository is copied here).
- **Used for**:
  Visual layout inspiration for the host-styled Settings section, model multiplier badges, and composer credits pill.
