---
title: The release files
status: approved
size: small
criteria:
  - id: AC98
    kind: new
    text: "`orc-project.toml` has a `[release]` table holding `command = \"make pack-core\"` and `files = [\"dist/core/flight-core-{version}.tgz\"]`, and on a copy of the repository whose commit is tagged `v0.7.0`, `make pack-core` exits 0, writes the file at that one `files` entry with `{version}` replaced by `0.7.0`, and prints `packed ` followed by that same path as a line on stdout."
questions: []
---

# The release files

## What

orc's release attaches the core's tarball to each GitHub release with no step by hand, starting with v0.7.0, so the site's Worker can install it (ADR 0012).
The change adds the `[release]` table orc reads to `orc-project.toml` and nothing else.

## Approach

Add these lines to `orc-project.toml`, after its `checks = "ci"` line, which stays as it is (TOML needs top-level keys before any table):

```toml
[release]
command = "make pack-core"
files = ["dist/core/flight-core-{version}.tgz"]
```

This is the form orc's `profiles/README.md` defines: `command` runs in a clean copy of the released commit after its tag exists, and `{version}` is the tag without its `v`, which is the version `scripts/pack-core` puts in the name.
It follows ADR 0012 and `DEPLOY.md` (the release carries the artefact); it adds no dependency, script or workflow.

One new acceptance file, `acceptance/ac98-release-files.test.ts`. Test seams:

- AC98 reads `orc-project.toml` at the repository's root as text, takes the lines from `[release]` up to the next `[` header or the end, and reads the `command` and `files` values with `JSON.parse` (a TOML basic string, and an array of them, are valid JSON here), so it needs no TOML parser.
- It then uses `repoCopy()`, `git(repo, "tag", "v0.7.0")` and `packCore(repo)` from `acceptance/pack-support.ts`, unchanged, and checks the file and the `packed` line against the `files` entry with `{version}` replaced by `0.7.0`.

## Out of scope

- Any change to `Makefile`, `scripts/pack-core`, `docs/ARCHITECTURE.md`, ADR 0012 or any other file.
- Making the v0.7.0 release itself, and the site's change that installs the tarball.

## Assumptions

- `checks = "ci"` is not repeated as a criterion: AC30's test already checks it and keeps running unchanged.
- `docs/ARCHITECTURE.md` and ADR 0012 already describe orc's release attaching `make pack-core`'s tarball, so they stay unchanged, as the owner asked; their wording "once its factory change is in" is left as it is.
- One version, `0.7.0`, is enough for the test: AC94 already checks other tags give other names.
- This is `size: small`: one criterion, and it changes no earlier acceptance file.

## Later

- Nothing.
