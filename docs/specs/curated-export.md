---
title: The curated export
status: approved
size: full
criteria:
  - id: AC35
    kind: new
    text: "`flight export <file>` (taking `--log <file>` as `flight retro` does) writes to <file> one line for each event in the log whose project's last path segment is `flight-recorder`, and for no other event, in the log's order (`seq`); each line is one JSON object with no spaces between tokens and its keys in sorted order at every level, as in `data/synthetic/events.jsonl`, with exactly the keys `change`, `data`, `delivery`, `id`, `project`, `pull_request`, `source`, `time` and `type`; `change`, `delivery`, `id`, `source`, `time` and `type` equal the log's, `data` equals the log's (but for a friction note's `note`, AC37), so an agent event keeps its `input_tokens`, `cached_tokens`, `output_tokens` and `cost_usd`, and the file ends with a newline."
  - id: AC36
    kind: new
    text: "Every line of the export has `\"project\":\"flight-recorder\"`, and the file holds no project's full folder path from the log and no `/Users/`, `/home/` or `/private/` anywhere, even when the log's friction notes of `flight-recorder` hold them."
  - id: AC37
    kind: new
    text: "In each exported friction note, every filesystem path (as AC20 defines one) is replaced by `[path]`, every email address (as AC20 defines one) by `[email address]`, and the last path segment of every project in the log other than `flight-recorder`, as a whole word in any case, by `[project]`; the rest of the note is unchanged. The note `stuck on /Users/x/Projects/tide-tables/src/a.ts (and ~/notes.md), mail a.b@example.com; Tide-Tables again, and/or flight-recorder`, in a log that also holds the project `/Users/x/Projects/tide-tables`, is exported as `stuck on [path] (and [path]), mail [email address]; [project] again, and/or flight-recorder`."
  - id: AC38
    kind: new
    text: "`flight export` runs exactly one command, `gh` with the arguments `pr list --repo richardkdrew/flight-recorder --state all --limit 1000 --json number,headRefName`, and sets each event's `pull_request` to `https://github.com/richardkdrew/flight-recorder/pull/<number>` of the one pull request whose head branch, after its first `/`, is exactly the change's name: for an event with a delivery, its delivery's change; for an event with no delivery, the change of the delivery in the same project whose latest event at or before it (by time, then `seq`) is the latest. It is `null` when there is no such delivery, or no pull request or more than one matches."
  - id: AC39
    kind: new
    text: "When it writes the file, `flight export` prints on stdout `wrote <n> events from <d> deliveries of flight-recorder to <file>`, then `removed private detail from <k> of <f> friction notes`, then, only when any event's `pull_request` is null, `no pull request for <m> events`, then `nothing is committed: read it, then commit it yourself`, and exits 0."
  - id: AC40
    kind: new
    text: "When `gh` is not found, exits non-zero, prints anything other than a JSON list of objects each with a whole-number `number` and a string `headRefName`, or runs for more than 60 seconds, `flight export` says `stopped: could not read the pull requests: ` and why on stderr and exits 1; when the log holds no event of `flight-recorder` it runs no command, says `nothing to export: the log holds no event of flight-recorder` on stderr and exits 1. In both cases a file already at <file> keeps its bytes, and when none was there none is created."
  - id: AC41
    kind: new
    text: "When <file> already exists, `flight export` replaces it, and two runs on the same log with the same `gh` output write byte-identical files."
  - id: AC42
    kind: new
    text: "`flight export` sends no request to the model and works with `ANTHROPIC_API_KEY` unset; the log's bytes are identical after it runs, and it creates no file other than <file> (and the `-wal` and `-shm` files SQLite leaves beside the log)."
  - id: AC43
    kind: existing
    text: "`data/synthetic/events.jsonl` is byte for byte as it was before this change, and `flight seed <file>` still writes exactly its 81 events."
  - id: AC44
    kind: existing
    text: "`flight propose` still withholds a proposal whose problem holds `/Users/x`, `~/a`, `./a` or `a@b.co`, or the last path segment of a project in the log, with the same stderr lines as before, and still prints one whose change holds `and/or`."
questions:
  - id: Q1
    question: "May `flight export` find each change's pull request by running `gh pr list` on `richardkdrew/flight-recorder` through your `gh` login, a read over the network each time you export?"
    recommendation: "Yes: every change has a pull request on a branch named `<kind>/<change>` from its first push, so the branch name links them exactly, it reuses the `gh` that `flight propose` already needs, and it adds no dependency; the offline alternative, reading `(#n)` from main's squash commits, cannot link changes that were sent back or never merged."
    answer: "Yes."
  - id: Q2
    question: "May each line carry one key that `data/synthetic/events.jsonl` does not, `pull_request` (the pull request's address, or null), so the link lives on the event itself?"
    recommendation: "Yes: the site can go from any event to its pull request with no second file to keep in step, and every other key keeps the synthetic format exactly; the alternative is a separate file mapping changes to pull requests, which the site would have to join."
    answer: "Yes."
---

# The curated export

## What

A new command, `flight export <file>`, writes Flight Recorder's own events from the factory's log to a file in the format of `data/synthetic/events.jsonl`: only events of the `flight-recorder` project, the project as its name and never its path, private detail in friction notes replaced by markers using propose's filter, and each event linked to its pull request.
It only writes the file and prints what it did; you read the file and commit it yourself, as `data/published/events.jsonl` for the site.
The synthetic data set, `flight seed` and the README's "Try it without a factory" steps stay as they are.

## Approach

**Shape.**
One new CLI command over the read-only log (ADR 0002), with the selection and the filter in the core and the `gh` call and the file write in the CLI, as `flight propose` splits them.
It is the lightest shape that meets the request: no model call, no new dependency, no state, and nothing commits; the file you name is the one write.
ADR 0008 records the decisions: what is published, the filter, and the pull request links.
It follows your standard that anything an app publishes first passes a filter in code for paths and personal details; the filter is Flight Recorder's own, the one `flight propose` uses, rather than the factory's, as you asked, and `docs/ARCHITECTURE.md`'s "goes through the factory's own filter" is changed to say so.
It handles its command line and failures as your standards ask and as the other commands already do: arguments parsed strictly with `parseArgs`, so an unknown flag is refused; failures said on stderr with exit 1; usage errors with exit 2; and `gh`'s output, which comes from outside the program, checked against a Zod schema before anything uses it.

**Which events** (AC35, AC36).
One fixed query in the core: `SELECT seq, id, time, julianday(time) AS jd, type, project, change, delivery, source, data FROM events WHERE <projectMatches(1)> ORDER BY seq`, with `?1` the constant `PUBLISHED_PROJECT = "flight-recorder"`, so it runs on D1 unchanged.
The factory records each event's project as the full folder of the project's main checkout, with any links resolved, and never as the folder of a worktree, so every event of Flight Recorder has a project ending `/flight-recorder`, whichever worktree the change was built in.
Every type is exported, from every delivery, accepted or not; `project` becomes `projectName()`, `flight-recorder`.
`data` is parsed from the log's JSON text and written back whole, with its keys sorted; nothing in it is dropped, so an agent event keeps its token counts and `cost_usd`, which the site can show as long as it says what `cost_usd` is: the harness's estimate of the run at API prices, not money spent, since the factory runs on subscriptions (ADR 0008). a row whose `data` is not valid JSON stops the export with `stopped: the event <id> has data that is not JSON`, exit 1, nothing written.
Each line is `JSON.stringify` of the event with keys sorted at every level, which is how the synthetic file is written; non-ASCII text stays as it is.

**The filter** (AC37, AC44).
`PATH`, `EMAIL`, `holdsWord` and `findPrivateDetail` move unchanged from `propose.ts` to a new `packages/core/src/private-detail.ts`, which gains `removePrivateDetail(text, projectNames)`; `propose.ts` imports them from there, and `index.ts` still exports `findPrivateDetail` and now `removePrivateDetail`.
`removePrivateDetail` replaces, in this order:

1. each path with `[path]`: for a path that starts with `/`, `~/` or `./`, from that start; for `/Users/`, `/private/` or `/home/` elsewhere, from just after the last whitespace, `(`, `[`, `"`, `'` or backtick before it (or the note's start); in both cases up to the next whitespace, `)`, `]`, `"`, `'` or backtick (or the note's end), leaving out any `.`, `,`, `;` or `:` that ends it;
2. each email address, as `EMAIL` matches it, with `[email address]`;
3. each project segment, as a whole word in any case, with `[project]`.

The project segments are every project in the whole log (propose's `PROJECTS_SQL`) by `projectName()`, except `flight-recorder`, whose name is published anyway.
Change names are not removed: Flight Recorder's own change names are in the `change` column, which is published.
Only friction notes are filtered, since `note` is the only free text in the log; a note that is not a string is left as it is.
The tests check that for every exported note `findPrivateDetail([note], [], projects)` finds nothing, so what is published passes the very check `flight propose` applies.

**Pull request links** (AC38; Q1, Q2).
The CLI runs `gh pr list --repo richardkdrew/flight-recorder --state all --limit 1000 --json number,headRefName` once, with no shell, through the existing `CommandRunner`, with `GH_TIMEOUT_SECONDS` (60), and parses its stdout with Zod as a list of `{ number: positive integer, headRefName: string }`.
The factory names each change's branch `<kind>/<change>`, such as `feat/curated-export`, and opens the change's pull request when that branch is first pushed, so the core maps each change to the one pull request whose head branch, after its first `/`, equals the change's name; none, or more than one (a branch reused by a later delivery), gives `null`.
An event with no delivery, a friction note above all, takes the pull request of the change it falls under by the retro's rule (`ownerOf()` in `retro.ts`): the delivery of the same project whose latest event at or before it, by time and then `seq`, is the latest; here over every delivery of the project, not only accepted ones.
The address is built from the number, `https://github.com/richardkdrew/flight-recorder/pull/<number>`, never taken from `gh`'s output; the repository is a constant, `FLIGHT_RECORDER_REPO`, with no flag to change it.
The query runs first, so an empty log never runs `gh` (AC40).

**Writing the file** (AC39, AC40, AC41).
The CLI writes the lines to a temporary file in <file>'s folder and renames it over <file>, so a failure never leaves a half-written file and an earlier export is replaced in one step; `git diff` then shows you what changed since the export you last approved.
A write that fails says `flight: could not write <file>: <message>` and exits 1.
It never runs `git`: committing is yours.
Ctrl-C while `gh` runs prints `stopped: cancelled`, writes nothing and exits 130, as `flight propose` does.

**Code**: `exportEvents(log, pullRequests)` in a new `packages/core/src/export.ts`, returning `Result<{ lines, events, deliveries, notes, notesChanged, unlinked }, { kind: "empty" } | { kind: "bad_data"; id }>`; `removePrivateDetail` as above; `runCli` gains `export`, which takes one file and `--log`, rejects `--since` as today, and needs no `ANTHROPIC_API_KEY`; `USAGE` gains `flight export <file> [--log <file>]` and one line saying what it does.
No manifest or lock file changes, and `scripts/build-dist` needs nothing new: the command reads no file through `import.meta.url`.
`docs/ARCHITECTURE.md` names `flight export`, the file it writes and the published data set's format; I have updated it with this draft.

**Test seams**:

- `runCli(["export", out, "--log", log], deps)` from `apps/cli/src/cli.ts`, with `deps.run` a fake that records each call and returns `gh`'s stdout (or `not_found`, a non-zero exit, output not in the expected form, or a promise that settles only when its signal aborts), `deps.env` without `ANTHROPIC_API_KEY`, and `deps.fetch` a fake that fails the test if called.
- `exportEvents(log, pullRequests)` and `removePrivateDetail(text, projectNames)` from `@flight/core`, with `findPrivateDetail` to check every exported note.
- The acceptance tests build their own logs through `node:sqlite` with the schema in `docs/ARCHITECTURE.md`, as earlier tests do: `flight-recorder` events under a full folder path, events of another project under a path ending `tide-tables`, a note with no project, deliveries with and without a matching pull request, two pull requests with the same head branch, and notes before any delivery and between two.
- AC43 reads `data/synthetic/events.jsonl` and compares it with the file at `main`'s commit, or with a hash the test holds; AC44 reuses the `flight propose` fixtures in `acceptance/fixtures/propose.ts`.

## Out of scope

- Committing the export, or writing it anywhere you did not name.
- Any change to `data/synthetic/events.jsonl`, `flight seed`, the README's "Try it without a factory" steps, or the tests that use the synthetic data.
- `flight seed` reading the published file, and the site reading it: the site change does that.
- Exporting any project other than Flight Recorder, a `--project` or `--since` flag, and `--json` output.
- Filtering any field other than a friction note's `note`, or removing other projects' change names from notes.
- Reading anything from the pull requests beyond their numbers and branch names.

## Assumptions

- The published project name is `flight-recorder`, the last segment of its folder as `projectName()` gives it and as the tools show every project, in the same shape as the synthetic names; not `Flight Recorder`.
- Every event of the project is exported, from every delivery and including changes sent back or still in progress, since the request says "only events whose project is Flight Recorder"; you see an unfinished change in the file and can wait to export.
- A friction note with no project is not exported, since its project is not Flight Recorder.
- "Removed" means replaced by a marker (`[path]`, `[email address]`, `[project]`), so the note still reads and you can see where something was taken out; dropping the whole note would lose the friction the site's stories rest on.
- A folder elsewhere on your Mac that also ends in `flight-recorder` would be exported too; I assume there is none.
- Private detail without a shape, such as a person's name, or another project's change name in a note, is not removed; your reading of the file before you commit it is the last check, as for proposals.
- The export replaces an existing file rather than refusing it, as `flight seed` does, because you review each new export as a `git diff` against the one you last approved.
- A change with no pull request or more than one gets `null` rather than stopping the export, and the summary counts them, so one abandoned change cannot block publishing the rest.
- `--limit 1000` covers every pull request the repository will have for a long time; if it ever had more, the oldest would go unlinked.
- The default file is yours to choose; the spec suggests `data/published/events.jsonl`, which the site change will read.
- I could not run `gh` here: that `gh pr list --state all --json number,headRefName` prints a JSON list with those two keys, open, closed and merged alike, is an assumption the engineer checks on setup, as `flight propose`'s were.
- No earlier criterion is replaced: moving the filter's code leaves `flight propose`'s behaviour as it is (AC44 guards it), and `flight retro`, `flight ask` and `flight seed` do not change.
- The new ADR is numbered 0008, after 0007; 0005 and 0006 were never merged and are not reused.
- `cost_usd` and the token counts are published as the log holds them, as you decided; the export does not relabel or round them, and saying on the site that `cost_usd` is an estimate at API prices is the site change's job.
- ADR 0008 is still proposed and its decision has not changed, so I edited it in place rather than superseding it: it now says what `cost_usd` is, and states its reasons in its own words instead of citing standards this repository cannot see.

## Later

- `flight seed --from <file>`, to load the published data set into a log and try `flight ask` on it before committing.
- A line in the README for the factory's owner on how to refresh the published data set.
- An allow-list of public project names, shared with the proposal's check.
- A check in `make check` that `data/published/events.jsonl`, once committed, holds no path, email address or other project's name.
