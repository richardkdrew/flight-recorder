# Notes for agents working on Flight Recorder

Read `docs/ARCHITECTURE.md` and `docs/adr/` first; these are the things they do not say.

## Running things

- Run everything through `make`: it runs on the Node in `.node-version` (26) through fnm, and the `node` on the PATH may be older.
  `dist/flight`, from `make build` (`scripts/build-dist`), needs nothing from the checkout: `dist/lib/` holds a copy of the pinned Node, the CLI and core as source, the data set and the runtime packages (`npm ci --omit=dev`, from npm's cache when it can).
  Anything new the CLI reads at run time through `import.meta.url` must be copied there too, or `dist/flight` breaks while `make dev` still works.
- `make check` never calls a live model. `make record` does: it needs `ANTHROPIC_API_KEY` and spends a little, so run it only when asked.
- The project's checks run on GitHub Actions (`.github/workflows/ci.yml`, and `checks = "ci"` in `orc-project.toml`).
  Its four job names, `make check`, `acceptance/run`, `make build` and `acceptance/smoke`, are the checks orc reads: renaming one fails every change.
  Still run `make check` and `acceptance/run` on the Mac while building; the workflow only runs them again.
- `.worktrees/` holds the git worktrees of changes in progress: it is ignored by git, eslint and Prettier, so `make check` in the main checkout does not see them.
  A new tool that scans the whole repository must ignore it too.
- `README.md` is checked by Prettier (only `docs/` is ignored), and an acceptance test fails it if any line of 40 or more characters is copied word for word from `docs/ARCHITECTURE.md`.
- `.npmrc` sets `save-exact`, `ignore-scripts` and `engine-strict`, so npm commands need no extra flags.

## The core

- `packages/core` must not import `@anthropic-ai/sdk`, not even its types: they import `undici-types`, which brings in `@types/node`, and then `types: []` no longer stops Node's globals.
  The CLI creates the client and passes its tool runner in as a `ModelRunner`; `apps/cli/tests/core-imports.test.ts` fails if the core imports anything but its own files and `zod`.
- The SDK's tool runner is thenable: never `await` it or return it from an async function, which would run the whole loop. Iterate it.
- The core's SQL uses numbered parameters (`?1`) and passes lists as one JSON parameter read with `json_each`, because D1 binds at most 100 parameters and has no named ones.
  Keep new queries that way so they run on D1 unchanged.
- Times in orc's log end in `+00:00`, not `Z`, so compare times with `julianday()`, never as strings.
- Only `apps/cli/src/main.ts` and `apps/cli/src/config.ts` may read `process.env` or the clock (eslint).
  A script entry point such as `apps/cli/tests/record.ts` gets them from `config.ts` (`processEnv`, `now`, `clock`).

## The retro

- `retro()` (`packages/core/src/retro.ts`) returns the change sections' facts on both sides of its `Result`, and `renderRetro()` (`retro-markdown.ts`) prints them either way; the CLI adds only the stderr lines.
  Keep any new field the site will need on the facts, not in the Markdown.
- A decision is read with `CASE WHEN json_valid(data) THEN json_extract(...) END`, not `json_valid(...) AND json_extract(...)`: SQLite does not promise to short-circuit `AND`, and `json_extract` throws on malformed JSON.
- The queries return `julianday(time)` as `jd`, and the code works in whole milliseconds, `Math.round(jd * 86_400_000)`, since flooring a difference of floating days can land a minute short.
  Events at the same time are ordered by `seq`: compare two events with `isAfter()`, never with `ms` alone, or an event recorded just after a friction note at the same time counts as before it and the note lands under the wrong change.
- Text from the log or the model goes into the Markdown through `markdownText()` in `retro-markdown.ts`. Only ids, inside code spans, go through `code()` instead.
  It escapes only what Markdown would act on: inline syntax, a `#`, `+`, `-` or `1.` at the start, and the `://`, `www.` and `@` of bare links. A `-`, `:`, `.` or `'` inside the text stays as it is, because the acceptance tests look for headings and notes exactly as written.
  A went-well item is its text, one space, then its ids, with no colon: the owner saw `working.:` when the text ended in a full stop. A cause keeps `: ` before its ids, since it follows the `(<n> changes, <m> events)` the code adds.
  `|` is escaped only by `cell()`, in the table. If `markdownText()` escaped it too, a cell would get `\\|`, which ends the cell.
- The `<retro>` data cap is measured on `JSON.stringify(data)` before `</` is escaped as `<\/` for the delimiter, which is the size the acceptance tests measure (they parse the JSON back and stringify it again).
- The retro's output cap is `RETRO_OUTPUT_TOKENS` (8,192), not `DEFAULT_LIMITS.outputTokens` (4,096, a question's): the owner's real log of 5 changes was cut off at 4,096. `deps.limits.outputTokens` still overrides it, the timeout stays the shared 120 seconds.
  A reply with `stop_reason` `max_tokens` is a `bad_reply` even if its text parses; the prompt's length limits (5 causes, 3 went-well items, two sentences and 10 ids each) are asked of the model, not enforced by the schema, which still allows 5 of each and any number of ids.
- Free text is filtered once, as the retro's two event queries' rows are read; nothing after it may read an event's data from the log again, or the unfiltered text reaches the Markdown or the model.
  On orc's log `filterNote()` filters only the friction note (ADR 0009). On the factory's `filterText()` (`private-detail.ts`) filters every text value of every event's data, except the fields `SAFE_FIELDS_OF` in `factory-catalogue.ts` names for its type (ADR 0015), and the export calls the same function with every other project's name (ADR 0016), so never copy it; name a new field there only when the factory fixes its values or form, never when someone can write their own words in it.
  `removePrivateDetail()`'s path pattern takes time in the square of the longest run without whitespace (a 200 KB word took 34 seconds), so `removePrivateDetail()` skips the path step for text with no `/` and the address step for text with no `@`, for the retro and the export alike; a long word that holds one is still slow.
- `flight ask`'s code was out of scope for this change, so `ask.ts` still has its own copies of the prompt hash and the reply's text, which the retro takes from `prompt.ts` and `model.ts`.
- `data/synthetic/events.jsonl` now has 81 events: the 78 that `acceptance/fixtures/synthetic-before.ts` lists, and the three `merged` decisions of the older deliveries.

## The proposal

- Every command runs the retro through `retroWithData()` (`retro.ts`): the retro, what it sent the model (`RetroSent`: each id's covered change, the deliveries, the events as sent; null when no call was made), and `firstAttempt`, the record of a `withheld` or `bad_reply` first attempt when it was asked once more with the same request (ADR 0011). `retro()` is a thin wrapper that drops the rest.
  `propose()` (`packages/core/src/propose.ts`) uses `sent` so the proposal is counted exactly as a cause is and sends the events in the same shape, and returns `firstAttempt` as `retroFirstAttempt`; `printRetro()` in `cli.ts` prints that record line first, then the failure line, then the retry's record line.
- The second call is made only when the retro is `ok`, of kind `retro`, with at least one printed cause; otherwise `proposal` is null and the CLI ends exactly as `flight retro` would, adding the "a proposal needs at least one cause" line only when `## Causes that repeat` was printed.
- The checks run in a fixed order: citations first (only ids a printed cause cites), then `findPrivateDetail()` (a covered change's name, any project's last segment in the whole log, a path, an email address).
  `findPrivateDetail()` and its patterns live in `packages/core/src/private-detail.ts`, shared with the export's `removePrivateDetail()`; a change to a pattern changes both, and AC44 guards the proposal's side.
  The projects query (`SELECT DISTINCT project ...`) runs only after the citation check passes, and its names are never sent to the model.
- The issue's body is `renderProposal().body`, the printed section without its heading, so what is printed is what is posted; never build the body separately.
- `CliDeps.answer` and `CliDeps.run` are optional, and when either is absent the CLI asks nothing and runs nothing. `main.ts` passes `answer` only when stdin is a TTY, so piped input can never confirm.
  `terminal.ts` reads the answer with readline in `terminal: false`, so the terminal keeps its own line mode: it echoes what is typed and Ctrl-C reaches the process as SIGINT, which aborts `deps.signal` (exit 130).
- `gh` was not run while building this (the engineering agent may not run it): `--body-file -` reading standard input, `gh issue create` asking nothing when given a title and body, and the URL on its first line of stdout are assumptions to check on the owner's Mac.

## The export

- The export reads a log through the catalogue `chooseCatalogue()` picks (ADR 0016). On the factory's log it publishes `flight-recorder`'s events of the types the catalogue writes, filters them with `filterText()`, leaves out the fields the catalogue's `neverPublished` names, and takes each task's pull request from the log through `pullRequestOf`, so it never calls the pull request callback or runs `gh`. What follows is how it exports orc's log.
- `exportEvents()` (`packages/core/src/export.ts`) takes the pull requests as a callback, not a list, so the log is queried (and every event's `data` parsed) before `gh` runs: an empty log or a row of bad JSON never runs a command (AC40).
- A note's pull request follows the retro's `ownerOf()` rule, done as one sweep: sorted by (time, `seq`), a note takes the delivery of the latest event with a delivery at or before it, among events with the same project value as the log writes it. Two folders that both end in `flight-recorder` are two projects for this, though both are exported.
- `removePrivateDetail()` keeps the note as pieces of text and markers, and each step (paths, addresses, project names) looks only in the text pieces, so a project named `path` or `email` never touches `[path]` or `[email address]`. Project names go in one pass with a single alternation, longest name first, so a shorter name never splits a longer one.
  Its result must pass `findPrivateDetail([note], [], otherProjects)`, which the unit tests and AC37 check, except when a project's name is a marker's word (`path`, `email`, `address`, `project`): the marker itself then holds that word.
- The file is written into a `.flight-export-*` folder made with `mkdtempSync` beside <file>, renamed over it, and the folder removed in `finally`; AC42 fails if anything is left beside the file.
- Because it replaces <file>, the command first refuses (exit 1, before opening the log or running `gh`) a <file> that `isLogFile()` finds is the log or its `-wal`, `-shm` or `-journal` file: by resolved path, or, where both exist, by device and inode, which catches links and another case of the name on macOS's case-insensitive disk. Without it, `flight export ~/.local/state/factory/events.db` would replace the log with JSONL.
- `gh pr list --state all --json number,headRefName` printing a JSON list with those two keys was not run while building (the engineering agent may not run `gh`); check it on the owner's Mac.

## The prepared answers

- `flight prepare` (ADR 0010) reads the data set in `apps/cli/src/data-set.ts` into a `:memory:` database through `eventsTable()` (`seed.ts`, shared with `flight seed`) and wraps it with `wrapLog()` (`sqlite-log.ts`, shared with `openLog()`).
  A line is checked and inserted before the next is read, so the first bad line in file order is the one reported; a repeated id is caught as the insert throwing on the `UNIQUE` id, and any insert error counts as that line not being an event.
- `prepareAnswers()` (`packages/core/src/prepare.ts`) returns the record of each step rather than printing as it goes, so the CLI prints the `flight: model=` lines only once the run ends: a full run is quiet on stderr for its minutes.
  On a failure the order is the earlier steps' record lines, `could not prepare: ...`, the `flight ask` or `flight retro` failure line, then the failed step's record line; AC54 reads the line right after `could not prepare:`. Ctrl-C prints only `stopped: cancelled`: no record lines, no `could not prepare:` line, no detail (`prepareFailed` checks for it first; a unit test in `prepare.test.ts` pins stderr to exactly that line, since AC54 only checks that the line is present).
- The links are worked out after every step, with one query (`ANCHORS_SQL`) over every cited id; an id with no event throws, since the citation checks should make that impossible (AC59).
- `--since` is refused for every command but `retro` and `propose` before the command is chosen, which is how `flight prepare --since` exits 2; `--log` is refused in the `prepare` branch itself.
- `flight prepare` has not been run against the live model while building (the engineering agent may not spend, and has no key); try it on the Mac with `flight prepare ../flight-recorder-site/data/events.jsonl <file>`.
  The site's data set (SHA-256 `8393462a...`) does load: `dist/flight prepare` on it gets as far as the missing-credential line.
- The owner's first real run stopped on the first question with `bad_reply` after 7 calls, and nothing showed the reply.
  Structured outputs (`output_config.format`) fixed the reply's form, but then the first question ran out of its 10 calls twice, where without it the model had replied in 7; the owner had it removed.
  Now the final reply is a call of the `answer` tool (`answerTool` in `reply.ts`), whose `input_schema` is `REPLY_JSON_SCHEMA`: one object with only `kind` required, since a tool's input schema is an object at the top; `Reply` still checks which fields go with which kind. A unit test keeps the two schemas' fields and kinds the same.
  `ask()` takes the first message holding an `answer` call as the final reply and leaves the loop before the SDK's runner runs any of its tools; its `parse` is the identity so the runner never rejects a bad input itself. A final message with no tool call (`end_turn` text) is still parsed as JSON: the frozen acceptance fixtures and the recordings give their replies that way, so keep it.
- The owner's runs with the answer tool answered every question in 2 to 4 calls, but the retro's text reply failed both runs: once it cited two commit hashes, once it held a draft, `Wait, corrected reply`, and a second JSON object.
  So every retro (`flight retro`, `flight propose` and `flight prepare`, since retro-facts and ADR 0011) offers `retroAnswerTool` (`retro.ts`), named `answer`, whose `input_schema` is `RETRO_REPLY_JSON_SCHEMA`, without `tool_choice`, as the questions offer theirs. The proposal's own call still offers no tools and is not retried.
  Do not add `tool_choice`: the live model rejects the request with 400 `tool_choice: type "tool" and "any" are not supported for this model` (owner's run, 2026-12-07). Without it, a reply as text instead of a call is still checked, and the retro's one retry covers a slip. Unit tests in `prepare.test.ts` and `retro.test.ts` pin that no request sends `tool_choice`.
  The first `answer` call in the one message is the reply, checked with `RetroReply`, and a later call or any text is ignored; a message with no call is still parsed as JSON text, which is how the frozen fixtures and the recordings give the retro's reply.
  The retro's record lists the tools its reply called (`tools=answer`), or none for a text reply. A rejected `answer` call is printed as its input's JSON, with `stop_reason: tool_use`, by `flight prepare` only.
- Every `AskFailure` carries `steps`: each model call's tool calls with their inputs, and its text. When a question stops (not on Ctrl-C), the CLI prints them between `--- the model's calls (<n>) ---` and `--- end of the model's calls ---`, then, for `bad_reply`, its `text` between `--- the model's reply (stop_reason: ...) ---` and `--- end of the model's reply ---`, after the failure line and before the record line. A withheld answer's own call is shown only as `the answer, withheld, so not shown`.
  `flight ask` prints them only when `deps.stderrIsTerminal` is true (`main.ts` sets it from `process.stderr.isTTY`; absent counts as false), and otherwise prints only `the model's calls and reply are not shown: stderr is not a terminal`, since what the model wrote can repeat the live log's private notes and a redirected stderr would keep them in a file. `flight prepare` always prints them: its data set is published.
  `flight retro` and `flight propose` print no reply: AC13 fails if a rejected retro reply's text reaches stderr; `flight prepare`'s retro does print it. The failure line must stay the first line after `could not prepare:` (AC54) and the first non-record line of `flight ask` (AC54's comparison run).
- The owner corrected AC54's tests after the spec was approved: a question or the retro that is `withheld` or `bad_reply` is run once more, unchanged, and only the retry's failure is reported. The spec's AC54 text still says no further request; the tests are what count.
  A question's retry is `withOneRetry()` in `prepare.ts` (`ask()` from its first request); the retro's is inside `retroWithData()`, so `prepareAnswers()` must not wrap the retro in `withOneRetry()` too, or it would be tried four times (AC81).
  The failed attempt's record goes into `records`, so its `flight: model=` line is printed with the others, just before the retry's; its calls and reply are not printed, only the retry's. The cap, the timeout, a failed call and Ctrl-C are never retried.
- The owner's second real run reached the 10-call cap on the first question: the model called `describe_log` five times and never found how build attempts are recorded (issue #9).
  `ask.md` now names orc's values, as `retro.md` does, and for each of `SUGGESTED_QUESTIONS`, quoted word for word, the events, fields and calls that answer it; a unit test in `prepare.test.ts` fails if a question or a value goes missing, so change a question in both places.
  A build attempt is an `engineering` agent run, as the retro counts it; orc records no other event for one.
  Counting events by tool call was still cut off on the owner's 353-event export, so the first four questions' recipes now call `delivery_facts` alone (see "The delivery facts"); a frozen test (AC68) fails if one names another tool that reads. Only the friction notes' recipe still reads events.
  The live model has not been run on the new prompt (no key, no spending while building), and there is no `make eval` yet.

## The delivery facts

- `packages/core/src/delivery-events.ts` is the one place a delivery's events are read, counted and timed: the retro (`rowsOf`, `countsOf`) and the `delivery_facts` tool (`delivery-facts.ts`) both use it, so change a count there, never in one of them.
- A verdict beside a decision (`besidePrevious` on `ownerAnswers()`) has no wait in the facts, and when it is also at the decision's exact time `rowsOf()` folds it into the decision's row as `<decision> (<verdict>)`, keeping the decision's stop, id and wait (AC77); beside it at another time it keeps its own row. Do not tell "beside" by comparing stop ids, since the verdict's stop can be a later command than the escalation the decision answered.
  Do not put either on `RetroRow`: the rows are written to the prepared file, whose shape is fixed (AC82).
- Each change in the retro's `<retro>` data carries `facts: deliveryFacts(delivery, events)`, the same entry `delivery_facts` gives (AC75), and it counts toward the 200 KB data cap.
- `delivery_facts` has its own byte cap, `DELIVERY_FACTS_BYTE_CAP`, and no row cap. `most_build_attempts` lists every delivery that ties and is never cut, so a log of about 1,800 deliveries all tied would pass the cap.
- `escalation_kinds`' ids are the one part of the summary that is cut (`summaryThatFits()` in `tools.ts`): when the summary with no entry would pass the cap, it keeps the oldest escalations' ids that fit, in the log's order, a kind that lost some gets `ids_left_out`, and `escalation_ids_left_out`, after `escalation_answers` (which holds no ids and is never cut), gives their number and the `find_events` input that pages through them from the first one left out.
  Both keys appear only then, so the result on a smaller log is unchanged byte for byte (AC110). The hint is in the result, not the tool's description or `ask.md`, since AC97 and AC110 pin the requests.
- Every id the result holds, in an entry or in `longest_wait`, `most_build_attempts` and `escalation_kinds`, must come out of `idsIn()`, or an answer citing it is withheld; `idsIn()` is given the cut summary, so a left-out id is citable only once `find_events` has returned it.

## The core for the site's Worker

- `modelId`, `spending` and `onProgress` (ADR 0012) are optional deps the CLI never passes; AC89 and AC97 fail if the CLI's requests or results change, so keep every new behaviour behind them.
- `ask()` steps the SDK's runner with `next()` by hand instead of `for await`, because `next()` is what sends the next request: `spending.allow()` must come just before it, and `spend()` just after each reply, before the next `allow()`. A refusal calls the runner's `return()` and ends as `budget_spent`, never a partial answer.
- With `spending` given, `assertPriced()` (`spending.ts`) throws before any request for a model `PRICES` does not hold; without `spending` any model runs. `PRICES` holds `claude-haiku-5-5` only (the spec rules out others), so `costUsd(MODEL, ...)` throws.
- A retro's retry asks the ledger again; a refusal there is `budget_spent` with no record, while the first attempt's record stays in `firstAttempt`.
- `scripts/pack-core` refuses an unclean tree, so run it in a checkout with nothing untracked (the acceptance tests make their own temporary repository). It builds with `packages/core/tsconfig.pack.json`, which extends the core's config, so a source file the core's `tsc` accepts is packed as it is; AC95 fails if a built `.js` imports anything but relative `.js` paths and `zod`.

## The credential

- A model command uses `ANTHROPIC_API_KEY` when `config.ts` finds it; otherwise `hasCredential()` in `cli.ts` asks `hasSignIn()` (`model.ts`, the SDK's `loadCredentials()`) and builds the client with `apiKey: null, authToken: null`, so the SDK finds the `ant auth login` sign-in itself. Never pass the token in our own code.
- `loadCredentials()` returns `null`, not an error, when `ANTHROPIC_PROFILE` names a profile with no files, so that case gets the "no sign-in" line; only a file that cannot be read or parsed gets `could not read the Anthropic CLI sign-in`.
- The SDK reads the sign-in from `process.env`, not `deps.env`. `harness.ts` points `ANTHROPIC_CONFIG_DIR` at an empty folder before every unit test (`useConfigDir()`, through `vi.stubEnv`), and `acceptance/support.ts` does the same for each acceptance file, so the owner's own sign-in never reaches a test. A test that wants one uses `signInConfigDir()`.
- Neither the sign-in nor `ant` has been tried on a real account while building (no agent may run `ant`); the owner should run `flight ask` once with the key unset after `ant auth login`.

## Tests

- `hex32()` in `apps/cli/tests/harness.ts` only pads its prefix with zeros, so a label such as `n1` gives an id that is not hex and fails the published format; use labels of hex digits.

- Unit tests live in `apps/cli/tests`, including those of the core's behaviour: the core's tsconfig covers only `src`, and its tests need `node:sqlite` to run the core's queries.
- `apps/cli/tests/recordings/*.json` are the recorded cases. A case with `hand_written: false` is refreshed by `make record`; `recorded_at: null` means it has never been recorded from the live model, and its responses were written by hand in the recorded form.
  A case's `command` is `ask` (the default, with a `question`, on the synthetic data set) or `retro` (with `events`, its own small log, and no question); `make record` re-records a retro case through `retro()` on a new log of its events.
  `retro-claims-only-what-it-cites.json` (issue #12) is checked for what its causes cite, not only how it ends, so a live reply that overstates fails `make check` after `make record`; that is intended.
- `acceptance/ac19-default-timeout.test.ts` waits the real 120 seconds and `acceptance/ac23-gh-timeout.test.ts` and `acceptance/ac40-gh-timeout.test.ts` the real 60 seconds of `gh`'s limit. `acceptance/run` starts every file at once (`--test-concurrency` set to the number of files), so these waits overlap and the run takes about as long as the longest one, not their sum; a new timing test overlaps too without naming it in the script.
- The question's timeout is an `AbortSignal.timeout`, whose timer does not keep Node alive; a fake `fetch` that hangs must hold a timer of its own, as `apps/cli/tests/replay.ts` does.
- The timing tests check a run's time only through `assertTook(run, { atLeast?, under })`: `atLeast` against `seconds` (the clock) and `under` against `awakeSeconds`, a 100 ms heartbeat's time in which each gap counts at most a second, so a sleeping Mac no longer fails them. Both live in `apps/cli/tests/timing.ts` (eslint-checked, with unit tests), which `acceptance/support.ts` re-exports; a new runner that times a run uses its `stopwatch()`.
- A tool result's byte cap is checked against the exact JSON `fitRows` emits, `truncated` included; `describe_log` passes its types and versions to it as one list, so the cap covers the whole result.

## The log

- A read-only `node:sqlite` connection to a WAL log leaves an empty `-wal` file and a `-shm` file beside it. The log's bytes never change, which is what the acceptance tests check; do not try to delete those files, since orc may be using them.
