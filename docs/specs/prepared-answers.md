---
title: Prepared answers
status: approved
size: full
criteria:
  - id: AC49
    kind: new
    text: "`flight prepare <data set> <file>`, with `ANTHROPIC_API_KEY` set, a valid published data set and replies that end every question in an answer or `not enough data yet`, writes to <file> one JSON object, indented by two spaces with its keys in sorted order at every level and ending in a newline, with exactly the keys `answers`, `dataSet`, `format`, `model`, `prompts` and `retro`: `format` is `1`; `dataSet` is `{\"events\": <the number of events in the data set, one to a line>, \"sha256\": <the SHA-256 of the data set file's bytes, in lowercase hex>}`; `model` is `claude-sonnet-5-5`; `prompts` is `{\"ask\": <the SHA-256 of packages/core/prompts/ask.md>, \"retro\": <the SHA-256 of packages/core/prompts/retro.md>}`."
  - id: AC50
    kind: new
    text: "`answers` holds one entry for each question of `SUGGESTED_QUESTIONS`, in its order, each with `question` equal to it; the requests for each question are sent in that order, and each holds that question inside `<question>`. A reply that passes `flight ask`'s citation check is written as `{\"cites\": [...], \"kind\": \"answer\", \"question\": ..., \"text\": ...}`, with `text` the reply's text and the cited ids in the order `flight ask` would print them on its `cited:` line; a `not_enough_data` reply is written as `{\"kind\": \"not_enough_data\", \"needs\": ..., \"question\": ...}`."
  - id: AC51
    kind: new
    text: "Every citation in the file, in `answers` and in the retro's causes and what went well, is an object with exactly the keys `href` and `id`: for an event id of the data set, `href` is `/timeline/#<that id>`; for a delivery id, `href` is `/timeline/#<the id of that delivery's earliest event>`, by time and then by line order in the data set."
  - id: AC52
    kind: new
    text: "`retro` holds what `retro()` from `@flight/core` returns for the same events and the same reply, without `record`: `since` (null), `leftOut`, `changes`, `otherNotes` and `kind`, and, for kind `retro`, `causes` (each with `text`, `changes`, `events` and `cites`) and `wentWell` (each with `text` and `cites`), with every citation as AC51 gives it, or, for kind `not_enough_data`, `needs`; the retro's request is sent after the last question's."
  - id: AC53
    kind: new
    text: "When it writes the file, `flight prepare` prints on stdout `prepared <q> answers and the retro from <n> events of <data set> into <file>`, then `nothing is published: read it, then copy it to the site's repository yourself`, and exits 0."
  - id: AC54
    kind: new
    text: "When a question ends in anything but an answer that passes the citation check or `not enough data yet` (withheld, the cap of model calls, the timeout, a reply not in the expected form, a failed model call), or the retro ends in a failure, `flight prepare` sends no further request, prints on stderr `could not prepare: \"<question>\"` (or `could not prepare: the retro`) and on the next line the line `flight ask` (or `flight retro`) prints for that failure, and exits 1; on Ctrl-C it prints `stopped: cancelled` and exits 130. In every case a file already at <file> keeps its bytes, and when none was there none is created."
  - id: AC55
    kind: new
    text: "`flight prepare` sends no request to the model, exits 1, leaves a file at <file> with its bytes and creates none, when: no file is at <data set> (`flight: no data set at <data set>`); a line of it, counting every line from 1, is blank or only whitespace (anywhere, other than the empty text after a final newline), or is not a JSON object with exactly the keys `change`, `data`, `delivery`, `id`, `project`, `pull_request`, `source`, `time` and `type` in the published format with `project` `flight-recorder`, or repeats an earlier line's `id` (`stopped: <data set> line <n> is not an event of the published data set`); it holds no event (`nothing to prepare: <data set> holds no events`); `ANTHROPIC_API_KEY` is unset (`flight: ANTHROPIC_API_KEY is not set`); or <file> is <data set> itself, by resolved path or as the same file on disk. Given `--log` or `--since`, or not exactly two files, it exits 2 with the usage."
  - id: AC56
    kind: new
    text: "After `flight prepare` runs, the data set's bytes are unchanged and it has created no file other than <file> in <data set>'s folder or in <file>'s folder; when <file> already exists, it is replaced."
  - id: AC57
    kind: existing
    text: "`flight seed <file>` still writes a log holding exactly the 81 events of `data/synthetic/events.jsonl`, with the columns and the two indexes in `docs/ARCHITECTURE.md`, and still exits 1 and leaves the file's bytes unchanged when <file> already exists."
  - id: AC58
    kind: existing
    text: "A file that `flight export` writes is accepted by `flight prepare` as it is: on a log of `flight-recorder` events, with `gh` faked, the file `flight export` writes, given to `flight prepare`, gives a prepared file whose `dataSet.events` is the number of events `flight export` said it wrote."
  - id: AC59
    kind: new
    text: "In a file `flight prepare` writes, the `id` of every citation, in `answers` and in the retro's causes and what went well, equals the `id` or the `delivery` of a line of the <data set> it was given, and the event id in every `href` equals the `id` of a line of that <data set>."
questions:
  - id: Q1
    question: "Which questions should the site suggest? They are written into the code as `SUGGESTED_QUESTIONS`, and each one costs a few model calls every time you prepare."
    recommendation: "These five, which the published data can answer with citations and which show the factory's gates at work: `Which change took the most build attempts, and what stopped it?`, `Which change waited longest on the owner, and at which step?`, `How often did code review send a change back, and which changes?`, `What did the factory escalate for, and how did the owner answer?`, `Which friction notes repeat across changes?`."
    answer: "The five you recommend."
---

# Prepared answers

## What

A new command, `flight prepare <data set> <file>`, answers the site's five suggested questions and runs the retro once, over the export file you give it, the published data set that `flight export` writes, and writes them as one JSON file: each answer with the event ids it cites, and each citation with its link on the site's timeline, `/timeline/#<event id>`.
The answers are worked out from that file, never the live log, so every event an answer cites is in the file and so on the site's timeline.
It runs the same agent and the same citation check as `flight ask` and `flight retro`, so an answer whose citations fail is never written; if any question or the retro fails, nothing is written and you run it again.
You read the file, then copy it into `flight-recorder-site`, whose own change stores and shows it; nothing here publishes anything.

## Approach

**Shape** (ADR 0010).
One new CLI command, with the work in the core and the file reading and writing in the CLI, as `flight export` splits them.
It is the lightest shape that meets the request: no new dependency, no new state, no model on the site, and the core is not shared with the site yet, as you decided; the file you name is the one write.
The answers to the suggested questions are worked out ahead of time, so a visitor's page calls no model.
It reads only a data set prepared and approved for publishing, never the live log, as anything public must; and you approve its output as well.
Its command line is parsed strictly, as the other commands' are (`parseArgs` with `strict: true`): failures go to stderr with exit 1, usage errors exit 2 and Ctrl-C exits 130; and the data set, which comes from outside the program, is checked against a Zod schema before anything uses it.

**Reading the data set** (AC55, AC56, AC58).
A new `apps/cli/src/data-set.ts` reads <data set> and splits it on `\n`, dropping only the empty text after a final newline; every other line, numbered from 1, must be an event, so a blank or whitespace-only line anywhere fails as `stopped: <data set> line <n> is not an event of the published data set`; a file of no bytes holds no event.
It checks each line against `PublishedEvent`: the synthetic set's `DataSetEvent` schema from `seed.ts`, plus `pull_request` (null or a string starting `https://github.com/richardkdrew/flight-recorder/pull/`), with `project` the literal `flight-recorder`, as a strict object.
It hashes the file's bytes with `node:crypto` and loads the events, in file order, into a `node:sqlite` database at `:memory:`, with `seed.ts`'s schema and insert, which move into one shared function so `flight seed` and this cannot drift (AC57); then it sets `PRAGMA query_only = ON` and wraps the database in a `LogReader`, the wrapper that `openLog()` in `sqlite-log.ts` already builds, moved into a function both use.
`pull_request` is dropped on loading: the log has no such column, and the tools do not return it.
A repeated id fails the table's `UNIQUE` constraint and is reported as that line not being an event of the data set.
Nothing is written to disk but <file>, so the published data set is never changed and no SQLite file is left beside it.

**Preparing** (AC50, AC51, AC52, AC59).
A new `packages/core/src/prepare.ts` exports `SUGGESTED_QUESTIONS`, the five questions of Q1 in that order, and `prepareAnswers(deps, dataSet)`, where `deps` is `ask()`'s plus the retro prompt: `{ log, model, askPrompt, retroPrompt, clock, signal?, limits? }`, and `dataSet` is `{ events, sha256 }`.
It runs `ask()` for each question in turn, then `retro()` with no `since`, unchanged, each with its own limits (10 model calls and 120 seconds a question; the retro's one call), so it stops at the first failure and sends nothing after it.
The only log the agent and the retro read is the one loaded from the given file, and `ask()`'s and `retro()`'s citation checks accept only ids that log returned, so every cited id is an event id or a delivery id of that file (AC59).
Then it turns every cited id into `{ id, href }`: an event id of the log as itself, a delivery id as the delivery's earliest event by `julianday(time)` and then `seq`, found with one fixed query that takes the ids as one JSON parameter through `json_each`, as `AGENTS.md` asks, so it would run on D1 unchanged.
It returns `Result<{ prepared, records }, PrepareFailure>`, where `prepared` is the file's object, `records` the `AskRecord`s and `RetroRecord` for the stderr lines, and `PrepareFailure` is `{ kind: "question"; question; failure: AskFailure }` or `{ kind: "retro"; failure: RetroFailure }`.
`retro` in the file is the `RetroOutcome` as it is, minus `record`, so the fields the site needs stay on the facts, as `AGENTS.md` asks, and the site can show the code's sections first and the model's causes after.
The model is `MODEL`, `claude-sonnet-5-5`, as for every other command (ADR 0003); the data sent to it is only the published data set, which is public, so ADR 0003's terms cover it with nothing new.

**Writing the file** (AC49, AC53, AC54).
The CLI serialises `prepared` with its keys sorted at every level, through the sorting `export.ts` already does (`sortKeys`, which moves to a small shared module), and `JSON.stringify(value, null, 2)`, so you can read the file and a later run shows as a readable `git diff`.
It writes the file through `replaceFile()`, as `flight export` does (a temporary folder beside <file>, renamed over it), so a failure never leaves half a file, and it refuses a <file> that is the data set itself, with an `isLogFile()`-style check on the one path.
After each question and the retro it prints `recordLine()` on stderr, as `flight ask` and `flight retro` do, so one line records what that call did (without cost, as today).
Each failure prints the line `failureLine()` or `retroFailureLine()` already gives, after the `could not prepare:` line.

**Code**: `runCli` gains `prepare`, taking exactly two files and no flags; `USAGE` gains `flight prepare <data set> <file>` and one line saying it answers the suggested questions and runs the retro over a published data set and writes them to <file>, never publishing it.
`index.ts` exports `prepareAnswers`, `SUGGESTED_QUESTIONS` and the new types.
No manifest or lock file changes, and `scripts/build-dist` needs nothing new: the command reads its prompts through `ASK_PROMPT_URL` and `RETRO_PROMPT_URL`, which `dist/` already holds, and the data set through the path you give.
`docs/ARCHITECTURE.md` names `flight prepare`, the prepared answers, where the published data set is kept, and the split of the live part into two changes; ADR 0010 records the file and its format; I have written both with this draft.

**Test seams**:

- `runCli(["prepare", dataSet, out], deps)` from `apps/cli/src/cli.ts`, with `deps.env` holding `ANTHROPIC_API_KEY` (or not), `deps.fetch` the replay `fetch` from `apps/cli/tests/replay.ts` serving hand-written replies in order (one ask case per question of `SUGGESTED_QUESTIONS`, then the retro's), keeping each request body, and `deps.signal` for Ctrl-C.
- `SUGGESTED_QUESTIONS` and `prepareAnswers(deps, dataSet)` from `@flight/core`; `retro()` from `@flight/core` on a `node:sqlite` log of the same events and the same reply, for AC52.
- The acceptance tests write their own small data sets in the published format: `flight-recorder` events of 2 or more accepted deliveries, with replies citing an event id and a delivery id, and bad files (a missing key, an extra key, another project, a repeated id, a blank line between events, a whitespace-only last line, an empty file).
- AC59 reads every citation of the written file and checks its `id` and its `href` against the lines of the data set the test gave.
- AC58 runs `runCli(["export", out, "--log", log], deps)` with `deps.run` faking `gh`, as `acceptance/export-support.ts` does, then `prepare` on its output.
- AC57 reuses `acceptance/ac1-seed.test.ts`'s checks on a fresh file.

## Out of scope

- Anything in `flight-recorder-site`: storing the file, the timeline's anchors, showing the answers and the retro, and saying on the page that they are written by a model.
- Live questions, the daily spending cap, rate limits, Turnstile and AI Gateway, and how the site's Worker gets the core.
- A proposal on the site, and preparing one.
- Reading the live log, `--log`, `--since`, and preparing from the synthetic data set (it is not in the published format).
- Any change to `ask()`, `retro()`, the prompts, the citation check, `flight export` or its format.
- Checking the model's answer text for private detail: the data it reads is already published.

## Assumptions

- The command is called `flight prepare` and takes the data set's path first and the output's second, with no defaults; with the site's current data set, `data/events.jsonl` in `flight-recorder-site` (SHA-256 `8393462aedd42d9de7a7d1b10742476df58c58725a92278940b9294eca6f650b`), you would run `flight prepare ../flight-recorder-site/data/events.jsonl <file>`, and the file's `dataSet.sha256` would be that hash; the site's change names the file it reads.
- The data set is given as a path rather than read from a fixed place through `import.meta.url`, because it is kept in the site's repository, not this one, and `dist/` would otherwise have to carry it.
- The answers come from `claude-sonnet-5-5`, the CLI's model, not `claude-haiku-5-5`, the site's future live model: they are worked out once, so the better model costs only a few cents more, and the file names its model.
- One question's failure stops the whole run and writes nothing, rather than writing the others, so the site never loses a suggested question without your noticing; rerunning costs the questions again, a few cents.
- `not enough data yet` is a valid prepared answer and is written, since it is honest and the site can show it; you can change the question if you would rather not show it.
- The retro covers the last 5 accepted changes of the data set, as `flight retro` does with no `--since`; with fewer than 2 it is written as `not_enough_data` without a model call, as `retro()` already does.
- A delivery id links to the delivery's earliest event, because the timeline gives anchors to events only; the citation keeps the delivery's `id`, so the site can still show it.
- `href` is a path on the site, `/timeline/#<event id>`, not a full address, so the file works on a preview and in production alike.
- The file holds no time of preparation: the commit in the site's repository records when, and `dataSet.sha256` records from what.
- The file's keys are the core's own names (`dataSet`, `leftOut`, `wentWell`, `otherNotes`), written as the core returns them, rather than renamed to another style.
- No earlier criterion is replaced: `flight ask`, `flight retro`, `flight propose` and `flight export` behave as before; the moves of `seed.ts`'s schema, `openLog()`'s wrapper and `sortKeys` change no behaviour, and AC43 and AC57 guard the synthetic data set and `flight seed`.
- AC59 holds by construction, since the citation checks accept only ids the loaded file returned; it is a criterion so a later change to the preparing cannot break it unnoticed.
- The ADR is numbered 0010, after 0009.

## Later

- `flight prepare` printing the answers and the retro as `flight ask` and `flight retro` print them, so you can read them in the terminal rather than in the JSON.
- Preparing a proposal from the prepared retro, for the site's "approve or reject" step.
- An eval case for each suggested question in `make eval`, so a change to the model or a prompt shows whether the prepared answers would get worse.
- A check, in the site's repository, that the stored file's `dataSet.sha256` matches the stored data set.
- Rerunning only the questions that failed, if a full rerun ever costs enough to matter.
