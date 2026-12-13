---
title: Audit fix
status: approved
size: small
criteria:
  - id: AC101
    kind: new
    text: "In `package-lock.json`, every entry whose key ends in `node_modules/cross-spawn` has a `version` of 7.1.1 or later, and no entry whose key ends in `node_modules/minimatch` has a `version` from 11.0.6 to 11.0.9 inclusive."
  - id: AC102
    kind: existing
    text: "Every entry in `package-lock.json` whose key ends in `node_modules/cross-spawn` or `node_modules/minimatch` is marked `\"dev\": true`, so neither package is installed in `dist/flight` or packed in the core's tarball."
questions: []
---

# Audit fix

## What

The two advisories `npm audit` reports now, in `cross-spawn` and `minimatch`, are gone: `npm audit` reports `found 0 vulnerabilities`.
Only `package-lock.json` changes. Both packages are dev tools only, so the runtime packages, the CLI and the core stay as they are.
There is no release for this; it goes out with the next one.

## Approach

- Run `npm audit fix --ignore-scripts` at the repository root, on the pinned Node, as the Makefile runs npm (`make`'s `NODE_RUN`). `--ignore-scripts` is there because `.npmrc` is still missing (`AGENTS.md`).
  Never pass `--force`. The owner checked that both fixes are within the lockfile's ranges, so npm moves only the two transitive dev packages.
- The only manifest or lock file that changes is `package-lock.json`. `package.json`, `apps/cli/package.json` and `packages/core/package.json` stay as they are.
  If `npm audit fix` would change any of them, or would move a package not marked `"dev": true`, stop and say so instead of carrying on.
- Then the full `npm audit`, dev packages included, must print `found 0 vulnerabilities` at the time of the build, and `make check` still passes, including `check-audit`, which audits only the runtime packages.
  This is checked when the change is built, not by a criterion: `npm audit` needs the network and its answer changes whenever an advisory is published, so a frozen test of it would fail unrelated later changes.
- A new acceptance test, such as `acceptance/ac101-ac102-audit.test.ts`, checks AC101 and AC102 by reading `package-lock.json`. It needs no network.
- Standards: this follows `TYPESCRIPT.md`'s dependency audit and goes further: it clears dev advisories too, which the standard's `npm audit --omit=dev --audit-level=high` leaves out. `check-audit` stays as it is.
- No code, `docs/ARCHITECTURE.md` or ADR changes: this alters no part, boundary or decision.

Test seams:

- `package-lock.json` read as JSON, using its `packages` keys and their `version` and `dev` fields.

## Out of scope

- A release or a version bump: v0.7.1 would hold the same core as v0.7.0.
- Changing `check-audit` or CI to audit dev packages as well.
- Adding `.npmrc`.
- Updating any other package, direct or transitive.

## Assumptions

- AC101 reads `package-lock.json` rather than running `npm audit`, as the owner decided, so it stays stable as advisories are published. The versions in it, `cross-spawn` 7.1.1 or later and no `minimatch` from 11.0.6 to 11.0.9, are the owner's; I read "between 11.0.6 and 11.0.9" as including both ends, since the lockfile holds 11.0.9 now. The lockfile holds `cross-spawn` 7.0.6 now, and one entry of each.
- I did not run `npm audit`, so I have not seen the two advisories myself.
- That the diff touches only `package-lock.json` among the project's files, and that no runtime package's version changes, is checked in this change's review against the diff from `main`. It has no criterion, since a frozen test cannot see `main` in CI's shallow checkout.
- `size: small`: it is a fix, it changes no earlier acceptance file, and it has two criteria.

## Later

- Decide whether `check-audit` should cover dev packages too, perhaps at `--audit-level=moderate`, so dev advisories show up in `make check` and not only when someone runs the full `npm audit`.
