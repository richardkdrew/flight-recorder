---
title: Private detail in the retro's friction notes
status: draft
size: small
criteria:
  - id: AC45
    kind: new
    text: "In a log whose friction note under a covered change is `stuck on /Users/x/Projects/tide-tables/src/a.ts (and ~/notes.md), mail a.b@example.com; Tide-Tables again, and/or flight-recorder`, both `flight retro` and `flight propose` print that note's list item as `- stuck on \\[path\\] (and \\[path\\]), mail \\[email address\\]; Tide-Tables again, and/or flight-recorder (`<id>`)`, and their stdout holds no `/Users/`, no `~/` and no `@`; the same holds for a note printed under `## Other friction notes`."
  - id: AC46
    kind: existing
    text: "A friction note with no filesystem path and no email address (as AC20 defines them) is printed by `flight retro` exactly as before this change, once, under the same heading; after `flight seed <file>`, `flight retro --log <file>` still lists the note `2b00fbfddd465d1e8b9d3f19445dc37e` under `## tide-alerts (tide-tables)` with its text unchanged."
  - id: AC47
    kind: new
    text: "`docs/ARCHITECTURE.md` no longer contains `apps/web`, and its `## Parts` section says the public site lives in its own repository, `flight-recorder-site`."
questions:
  - id: Q1
    question: "The export's filter also replaces other projects' names with `[project]`. Should the retro's notes lose project names too, or only paths and email addresses?"
    recommendation: "Only paths and email addresses: every section of the retro is already headed with its project's name, so `[project]` in a note would hide nothing and make the note harder to read; the request's aim, no machine path printed, is met either way."
    answer: null
---

# Private detail in the retro's friction notes

## What

`flight retro` (and the retro `flight propose` prints first) shows each friction note with every filesystem path replaced by `[path]` and every email address by `[email address]`, through the same filter `flight export` uses, so a retro never prints a folder on your Mac (issue #13).
The rest of each note, where it is listed and everything else in the retro stay as they are.
`docs/ARCHITECTURE.md` no longer describes the site as `apps/web` in this repository: it says the site lives in its own repository, `flight-recorder-site`.

## Approach

**The filter** (AC45, AC46).
In `packages/core/src/retro.ts`, `toNote()` passes each note through `removePrivateDetail(note, [])` from `private-detail.ts`: paths and email addresses become markers, and an empty list of project names leaves names as they are (Q1).
Doing it in the facts, not in `renderRetro()`, follows `AGENTS.md`'s rule that what the site needs lives on the facts, and it must run before `markdownText()`, which escapes `@` and `://` and would hide an address or path from the filter.
`markdownText()` then escapes the markers' brackets as it escapes any `[`, which is why AC45 expects `\[path\]` on stdout; the Markdown renders as `[path]`.
`flight propose` prints its retro through the same facts and `renderRetro()`, so it gets the fix with no code of its own.
The filter is reused as it is, so `flight export` and `flight propose`'s check cannot drift from it (ADR 0008); `private-detail.ts` does not change.
`RetroNote.note`'s comment changes from "as the log holds it" to "with paths and email addresses replaced".
This follows the owner's standard that what an app shows passes a filter in code for paths and personal details; it is the lightest fix: one call at the one place notes enter the facts, no new dependency, no manifest or lock file changes.

**What the model receives does not change.**
The `<retro>` data still holds each note as the log holds it, as ADR 0004 records, so the citation check, the data cap and the causes are unaffected (AC26 still holds).

**The docs** (AC47).
The `apps/web` line in `docs/ARCHITECTURE.md`'s Parts becomes a line saying the site lives in its own repository, `flight-recorder-site`, with the same description (Astro Starlight, one Cloudflare Worker, the agent over D1 from the live change), moved into the list of parts; "Private stays private" gains that a retro prints notes through the export's filter.
I have made both edits with this draft. No ADR: the site's repository is the owner's decision already made, and the filter's reuse decides nothing hard to reverse.

**Test seams**:

- `runCli(["retro", "--log", log], deps)` and `runCli(["propose", "--log", log], deps)` from `apps/cli/src/cli.ts`, with `deps.fetch` a replay of hand-written replies, on a small log built through `node:sqlite` as the retro tests do, with the AC45 note placed under a covered change and a second copy under no change.
- `retro(deps)` from `@flight/core`, whose facts' `notes` and `otherNotes` carry the filtered text.
- AC46 reuses `acceptance/fixtures/retro.ts`'s notes and the seeded synthetic log as AC11 and AC17 do.
- AC47 reads `docs/ARCHITECTURE.md`.

## Out of scope

- Filtering what the model receives, the model's causes and what went well, or any text other than friction notes.
- Any change to `private-detail.ts`, `flight export`, `flight propose`'s check or `flight ask`.
- Anything in the `flight-recorder-site` repository.

## Assumptions

- I could not read issue #13 (I may not run `gh`); this spec rests on the request's words, that the retro's friction notes should pass the export's filter so no machine path is printed.
- Only paths and email addresses are replaced, not project names, pending Q1; if you answer "names too", the names are every project's last segment in the log, from the same query the export uses, and AC45's `Tide-Tables` becomes `\[project\]`.
- The model's causes could still quote a path from a note, since it receives notes as they are; I left that alone because the request names notes and changing what is sent would supersede part of ADR 0004 (see Later).
- No earlier criterion is replaced: AC11 says where and how often a note is printed, not that its text is unchanged, and no existing acceptance fixture's note holds a path or address, so no existing test changes.
- Filtering a note twice gives the same text, so the site's retro over the published data set, whose notes are already filtered, prints them as the export wrote them.
- The site's own repository is named `flight-recorder-site`, as you wrote; how it reaches `@flight/core` (ADR 0001 says the Worker imports it unchanged) is left to the site's changes and not stated in `docs/ARCHITECTURE.md`.

## Later

- Filtering friction notes before they go to the model too, so its causes cannot quote a path; a new ADR superseding ADR 0004's "friction notes as they are".
- Running the printed causes and what-went-well text through the same filter.
- A short note in `docs/ARCHITECTURE.md` on how the site gets the core once the site's live change decides it.
