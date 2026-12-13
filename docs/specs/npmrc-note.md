---
title: The .npmrc note
status: approved
size: small
criteria:
  - id: AC103
    kind: new
    text: "`AGENTS.md` holds the line ``- `.npmrc` sets `save-exact`, `ignore-scripts` and `engine-strict`, so npm commands need no extra flags.`` exactly once, and no line of it holds `is not in the repository yet` or `` pass `--ignore-scripts` and `--save-exact` to npm yourself``."
  - id: AC104
    kind: existing
    text: "`.npmrc` at the repository root still has the lines `save-exact=true`, `ignore-scripts=true` and `engine-strict=true`, so what the new note says stays true."
questions: []
---

# The .npmrc note

## What

`AGENTS.md` stops telling agents that `.npmrc` is missing and that they must pass npm's flags themselves.
`.npmrc` has been in the repository since #19 with `save-exact`, `ignore-scripts` and `engine-strict`. The note now says so, in one line.

## Approach

- In `AGENTS.md`, under "Running things", replace lines 17 and 18 (the `.npmrc` bullet and its "Until it is, ..." continuation) with this one line:
  ``- `.npmrc` sets `save-exact`, `ignore-scripts` and `engine-strict`, so npm commands need no extra flags.``
- Nothing else changes: no other line of `AGENTS.md`, not the `Makefile` (it keeps passing `--ignore-scripts` and `--save-exact`, as the owner asked), not `.npmrc`, no code, no `docs/ARCHITECTURE.md`, no ADR.
- A new acceptance test, such as `acceptance/ac103-ac104-npmrc-note.test.ts`, reads `AGENTS.md` and `.npmrc` as text. It changes no earlier acceptance file.
- Standards: the note matches `TYPESCRIPT.md`, which puts `engine-strict=true` and install scripts off in `.npmrc`.

Test seams:

- `AGENTS.md` read as text and split into lines.
- `.npmrc` read as text and split into lines, each line trimmed.

## Out of scope

- Removing `--ignore-scripts` and `--save-exact` from the `Makefile`.
- Correcting other notes that mention the missing `.npmrc`, such as the earlier spec `docs/specs/audit-fix.md`.
- Any change to `.npmrc`. No agent can write it anyway.

## Assumptions

- The new line's wording is the owner's sentence, with the setting names in code spans to match the rest of `AGENTS.md`. AC103 checks it word for word so the test needs no judgement.
- That the rest of `AGENTS.md` is unchanged gets checked in review against the diff from `main`. It has no criterion: a frozen test cannot see `main` in CI's shallow checkout, and a line count would break whenever a later change adds a note.
- `size: small`: it is a tweak to one document, with two criteria, and it changes no earlier acceptance file.

## Later

- Once nothing depends on them, the `Makefile` could drop the npm flags that `.npmrc` already sets.
