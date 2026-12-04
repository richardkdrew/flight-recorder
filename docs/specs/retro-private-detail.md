---
title: Private detail in the retro's friction notes
status: approved
size: full
criteria:
  - id: AC45
    kind: new
    text: "In a log whose friction note under a covered change is `stuck on /Users/x/Projects/tide-tables/src/a.ts (and ~/notes.md), wrote /private/tmp/x/out.jsonl, mail a.b@example.com; Tide-Tables again, and/or flight-recorder`, both `flight retro` and `flight propose` print that note's list item as `- stuck on \\[path\\] (and \\[path\\]), wrote \\[path\\], mail \\[email address\\]; Tide-Tables again, and/or flight-recorder (`<id>`)`, and their stdout holds no `/Users/`, no `/private/`, no `~/` and no `@`; the same holds for a copy of the note printed under `## Other friction notes`."
  - id: AC46
    kind: new
    text: "On AC45's log, with a retro reply whose printed cause cites that note, every request `flight retro` and `flight propose` send to the model (for `flight propose`, both its retro request and its proposal request) holds the note's text as `stuck on [path] (and [path]), wrote [path], mail [email address]; Tide-Tables again, and/or flight-recorder`, and holds no `/Users/`, no `/private/`, no `~/` and no `a.b@example.com`."
  - id: AC47
    kind: existing
    text: "A friction note with no filesystem path and no email address (as AC20 defines them) is printed by `flight retro` exactly as before this change, once, under the same heading, and the request sent to the model holds its text unchanged; after `flight seed <file>`, `flight retro --log <file>` still lists the note `2b00fbfddd465d1e8b9d3f19445dc37e` under `## tide-alerts (tide-tables)` with its text unchanged."
  - id: AC48
    kind: new
    text: "`docs/ARCHITECTURE.md` no longer contains `apps/web`, and its `## Parts` section says the public site lives in its own repository, `flight-recorder-site`."
questions:
  - id: Q1
    question: "The export's filter also replaces other projects' names with `[project]`. Should the retro's notes lose project names too, or only paths and email addresses?"
    recommendation: "Only paths and email addresses: every section of the retro is already headed with its project's name, so `[project]` in a note would hide nothing and make the note harder to read; the request's aim, no machine path printed, is met either way."
    answer: "Only paths and email addresses, as recommended. Add a temp-folder path such as /private/tmp/x/out.jsonl to AC45's note, expected as [path] and absent from stdout. Filter each note once, where it is read from the log, so the model also receives the filtered note, with a criterion that the request sent to the model holds no /Users/, /private/, ~/ or email address from a note, for both retro and propose. The change closes issue #13."
---

# Private detail in the retro's friction notes

## What

`flight retro`, and the retro `flight propose` prints first, read each friction note through the same filter `flight export` uses, so every filesystem path becomes `[path]` and every email address `[email address]`, both in what is printed and in what is sent to the model; a proposal receives the same filtered text.
No folder on your Mac, home or temporary, is printed or sent from a note; the rest of each note, where it is listed and everything else in the retro stay as they are.
`docs/ARCHITECTURE.md` no longer describes the site as `apps/web` in this repository: it says the site lives in its own repository, `flight-recorder-site`.
This change closes issue #13.

## Approach

**The filter, once, where a note is read** (AC45, AC46, AC47).
In `packages/core/src/retro.ts`, each row the notes query returns goes through `toLogEvent()` and then one new step that passes the note through `removePrivateDetail(note, [])` from `private-detail.ts`: in both `data.note` and the raw data the model receives, and, for an event whose data is not a JSON object, in that raw text as a whole, since it is what the model receives in the note's place.
An empty list of project names leaves names as they are (Q1).
Everything after that step sees only the filtered note: `toNote()` for the facts that `renderRetro()` prints, `friction_notes` in the `<retro>` data, and `RetroSent.events`, from which `flight propose` takes the events its proposal request cites; so `flight propose` gets the fix in both its requests and its output with no code of its own.
The filter runs before `markdownText()`, which escapes `@` and `~`, so it sees the note as written; `markdownText()` then escapes the markers' brackets as it escapes any `[`, which is why AC45 expects `\[path\]` on stdout, while the JSON the model receives holds `[path]` (AC46).
`RetroNote.note`'s comment changes from "as the log holds it" to "with paths and email addresses replaced".
This supersedes the part of ADR 0004 that sends friction notes as they are; ADR 0009 records it, and `docs/ARCHITECTURE.md`'s "Private stays private" says so.
It follows the owner's standard that what an app shows, and what it sends a provider, passes a filter in code for paths and personal details; it is the lightest fix: one call at the one place notes enter the retro, no new dependency, no manifest or lock file changes.
The filter is reused as it is, so `flight export` and `flight propose`'s check cannot drift from it (ADR 0008); `private-detail.ts` does not change.

**What stays the same.**
The citation check rests on ids, never on a note's text, so it and the counts are unaffected (AC26 still holds); a filtered note is a little shorter, so the data cap is met at least as easily.
The prompts do not change: `[path]` and `[email address]` read as plain words in a note.

**The docs** (AC48).
The `apps/web` line in `docs/ARCHITECTURE.md`'s Parts becomes a line saying the site lives in its own repository, `flight-recorder-site`, with the same description (Astro Starlight, one Cloudflare Worker, the agent over D1 from the live change); "Private stays private" now says notes are filtered as they are read, for what is printed and what is sent.
Both edits are made with this draft, with ADR 0009.

**Test seams**:

- `runCli(["retro", "--log", log], deps)` and `runCli(["propose", "--log", log], deps)` from `apps/cli/src/cli.ts`, with `deps.fetch` a replay of hand-written replies that also keeps each request body it receives, on a small log built through `node:sqlite` as the retro tests do: 2 covered changes of `/Users/x/Projects/tide-tables`, the AC45 note under one of them and a second copy under no change, and no other event holding `/Users/`, `/private/`, `~/` or `@` in its data.
- The retro reply cites the note in a cause that spans both changes, so the proposal request holds it (AC46); the proposal reply is a hand-written one that passes the checks.
- `retro(deps)` from `@flight/core`, whose facts' `notes` and `otherNotes` carry the filtered text.
- AC47 reuses `acceptance/fixtures/retro.ts`'s notes and the seeded synthetic log as AC11 and AC17 do.
- AC48 reads `docs/ARCHITECTURE.md`.

## Out of scope

- Filtering the model's causes and what went well after the reply, or any text other than friction notes.
- Any change to `private-detail.ts`, `flight export`, `flight propose`'s check, the prompts, or `flight ask` (whose tools still return notes as they are, under ADR 0003).
- Anything in the `flight-recorder-site` repository.

## Assumptions

- Issue #13 asks for a home-folder path and a temp-folder path to be covered, as you wrote; AC45's note holds `/Users/x/...` and `/private/tmp/x/out.jsonl`.
- Size is full, not small: the change has 4 criteria and supersedes part of ADR 0004, so you read it before it is approved.
- `flight ask` is left as it is: its tools return notes as the log holds them, and the request names the retro; the same filter there would be a change of its own (see Later).
- AC46 checks for the note's own address, `a.b@example.com`, rather than any `@`, because the prompts and every event's `source` hold `orc@<commit>`.
- No earlier criterion is replaced: AC11 says where and how often a note is printed, not that its text is unchanged; AC8 and AC26 still hold; and no existing acceptance fixture's retro note holds a path or address, so no existing test changes.
- Filtering a note twice gives the same text, so the site's retro over the published data set, whose notes are already filtered, prints and sends them as the export wrote them.
- The site's own repository is named `flight-recorder-site`, as you wrote; how it reaches `@flight/core` (ADR 0001 says the Worker imports it unchanged) is left to the site's changes and not stated in `docs/ARCHITECTURE.md`.

## Later

- The same filter on notes in `flight ask`'s tool results, superseding ADR 0003's "friction notes are sent as they are".
- A line in the retro prompt saying `[path]` and `[email address]` are markers the code put in.
- A short note in `docs/ARCHITECTURE.md` on how the site gets the core once the site's live change decides it.
