# Notice

This bundle contains no code copied from `dsh-workbuddy`. At run time it reads
that package's files, its account documents and its local control routes, and it
rewrites two small, anchored regions of its compiled host bundle (see
`lib/transforms.mjs` for the exact anchors and why each fix exists).

## dsh-workbuddy

- Source: https://github.com/Faide-cyber/dsh-workbuddy
- License: MIT, Copyright (c) 2026 Faide-cyber
- Used for: the provider this bundle complements — its account-document format
  (`<auth>.json` + `<auth>.json.accounts.json`), its account id scheme
  (`<region>-<sha256(uid || "domain:accessToken")[0..20]>`), its
  `withFileLock` / `writeFileAtomic` writer protocol (reimplemented in
  `lib/atomic.mjs` because a linked profile install has no dependency tree), and
  the two bug regions the transforms patch.
- The bundle's tests may download its release tarball to verify the anchors
  against a real build. That build is not redistributed here.

## qoder-trae-workbuddy-switch

- Source: https://github.com/NextAgentX/qoder-trae-workbuddy-switch
- License: see the repository (not MIT by inheritance — this project does not copy
  its code)
- Used for: the flat account export shape (`uid`, `nickname`, `domain`,
  `access_token`, `refresh_token`, `expiresAt`, `auth_raw`, `profile_raw`) that
  this bundle reads and writes, and the multi-account semantics it follows.
