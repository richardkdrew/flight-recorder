# Flight Recorder

Flight Recorder is an agent that reads a software factory's event log, explains what happened in each delivery, and proposes one improvement to the factory at a time.
The factory is agentic-orc-factory: a delivery method in which the owner agrees a spec, agents build, test and review it, and the owner accepts the result.
Flight Recorder is built by that factory, and its own deliveries are part of the log it reads.

Pitch: the factory built the thing that critiques the factory.

## Who it is for

- **The owner,** on their Mac: a CLI that reads the factory's live event log.
- **Anyone on the web:** a public site on Cloudflare that explains the factory and lets visitors question Flight Recorder, on a published data set only, never the live log.
- **Anyone reading this repository:** it is public from its first commit, under the MIT licence, with a README as the way in, and its pull requests show each change going through the factory: the spec, the tests, the review findings and the owner's decisions.

## What the factory records

The factory keeps one SQLite file, `$XDG_STATE_HOME/factory/events.db` (by default `~/.local/state/factory/events.db`), for every project it builds.
orc, the factory before it, kept its own at `$XDG_STATE_HOME/orc/events.db`, which no longer grows.
With no `--log`, `flight ask`, `flight retro`, `flight propose` and `flight export` read the factory's log; orc's is read only through `--log`.
The core counts each with its own catalogue; the events described here are orc's, and the factory's are under "The two catalogues".
orc's log has one table, and rows are only ever added:

```sql
CREATE TABLE events (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT NOT NULL UNIQUE,
    time TEXT NOT NULL,        -- ISO 8601, UTC
    type TEXT NOT NULL,
    project TEXT,              -- the project's folder on the owner's Mac, so private
    change TEXT,               -- the change's name
    delivery TEXT,             -- one id per change, from its spec to its merge
    source TEXT NOT NULL,      -- the factory version, orc@<commit>
    data TEXT NOT NULL         -- JSON, only the fields listed below
);
```

| Type | `data` fields |
|---|---|
| `orc.agent.finished.v1` | agent, harness, model, models, effort, brief (a hash of the agent's instructions), seconds, outcome (`succeeded`, `failed`, `timed out`), input_tokens, cached_tokens, output_tokens, cost_usd |
| `orc.command.finished.v1` | command, seconds, outcome (`succeeded`, `stopped`) |
| `orc.checks.recorded.v1` | commit, where (CI or the owner's Mac), passed, failed |
| `orc.review.recorded.v1` | kind (spec or code), commit, verdict (`pass`, `changes_requested`), blocking, should_fix, observation (counts) |
| `orc.run.escalated.v1` | kind (`build attempts`, `rules`, `review rounds`, `frozen tests`), count, commit |
| `orc.owner.decided.v1` | decision (`approved`, `answered`, `reopened`, `allowed`, `allowed past review`, `sent back`, `corrected tests`, `accepted`, `released`; and `merged`, from changes merged before orc had an accept step), questions, despite_review, commit, reviewed_commit, version |
| `orc.owner.judged.v1` | verdict (`works`, `problems`), commit; only in older deliveries, before accepting a preview replaced judging after the merge |
| `orc.deploy.finished.v1` | environment, commit, outcome (`succeeded`, `failed`), seconds |
| `orc.problem.reported.v1` | issue: a problem found after the merge |
| `orc.eval.finished.v1` | suite, cases, passed, harness, model, effort |
| `orc.friction.noted.v1` | note: free text, and the only free text in the log; never a delivery, and sometimes no project |

Event ids and delivery ids are 32-character hex strings, and orc keeps the file in WAL mode, with indexes on `(project, change)` and on `type`.
A change is accepted when its delivery has a decision `accepted`; `merged` does not count, and a rule stop is an escalation of kind `rules`.
The synthetic data set uses these same values.
The log holds no prompts, code, replies or review text.
Review findings, escalations and the owner's decisions in words live on each change's pull request, as comments.
The time from one command ending to the next starting is time the change waited on the owner, since nothing runs between two commands.
`orc stats` already reports four numbers for each factory version: changes accepted first time against those sent back, minutes waiting on the owner, review rounds and cost per change, and problems found after the merge.

## The two catalogues

The table above is orc's log, which no longer grows.
The factory that builds Flight Recorder now, `richardkdrew/agentic-software-factory-v3`, keeps a log with the same table and its own event types, listed in its `docs/events.md`.
The core reads both, each through its own catalogue (ADR 0013):

- **A catalogue says what an event is:** a build attempt, a review, a stop or a decision, how a delivery is named, and how the tools describe the log to the model.
  `orc-catalogue.ts` and `factory-catalogue.ts` are the only files of the core that name an event type, which a unit test checks (`apps/cli/tests/factory-log.test.ts`).
- **The log chooses:** `flight ask`, `flight retro`, `flight propose` and `flight export` each ask once, before any request, whether the log holds an event whose type starts `factory.`, and read it with the factory's catalogue if so, with orc's otherwise.
  `flight prepare` asks the same of the data set it is given (ADR 0016).
- **orc's catalogue is deprecated:** it gets no new count, field or tool, and what it gives stays as it is, byte for byte.
  It is kept until the site's own outcome settles whether the site keeps orc's history (ADR 0016).
- **On the factory's log** every tool and the citation check read only the types the factory still writes; retired types and orc's are as if they were not there.
  A delivery is one project's outcome, named `<project>/<outcome>`, such as `flight-recorder/001-a-plain-error`, the name the tools take and return and an answer cites; its changes are its tasks, by issue number; an eval's events belong to none.
- **Its facts** are build attempts (builder runs), reviews with their findings, stops with who allowed each, the Owner's and the Chief's decisions, and the waits on the Owner, each with its event ids (`factory-facts.ts`).
  A build attempt's events, a stop's allowance and a wait are matched within one task, since an outcome's tasks can be built at the same time.
- **A retro of the factory's log** covers the outcomes the Owner made Complete: the last 5, or those since `--since`, at most 20.
  An outcome is covered when its latest change of status is `complete` by the Owner, so one reopened since is left out until it is made Complete again.
  Each outcome's section prints its facts, the same ones the model receives, and a friction note's text is its `title`.
- **Each catalogue names its factory's repository,** where a confirmed proposal is opened: `richardkdrew/agentic-software-factory-v3` from the factory's log, `richardkdrew/agentic-orc-factory` from orc's.
- **Each catalogue has its own instructions:** `prompts/ask.md`, `prompts/retro.md` and `prompts/propose.md` for orc's, and `ask-factory.md`, `retro-factory.md` and `propose-factory.md` beside them for the factory's; the runtime passes both, and the core uses the one its catalogue names.
  A runtime that leaves the factory's out can read only a log of orc's: on the factory's, the core stops before any request.

## The factory's flow, as the app must describe it

1. **Spec:** the design agent drafts; a model from another vendor reviews it once; the owner approves it.
2. **Tests:** the test agent writes the acceptance tests and a smoke check from the criteria, before the build.
3. **Build:** the engineering agent builds until the checks and the tests pass, in up to 3 attempts.
4. **Checks:** run on the latest commit, in CI or on the owner's Mac.
5. **Review:** the other vendor's model breaks the code on purpose, in up to 3 rounds.
6. **Preview:** the latest commit is built or deployed for the owner to try.
7. **Accept:** the owner accepts it, and orc merges it, or sends it back with what is wrong.
8. **Release:** the owner says when an accepted build goes to the next environment.

A run also stops for escalations: a change to dependencies, CI or deploy configuration, lint settings, tests, or a destructive migration; the owner allows it or sends it back.
A small change has up to 3 criteria, no spec review, and up to 2 review rounds.

## The agent

It is a real agent, not a fixed prompt: for each question the model chooses which queries to run, runs them through its tools, reads the results, and carries on until it can answer with citations or must say there is not enough data.

- Its tools only read: `describe_log`, `list_deliveries`, `read_delivery`, `find_events` and `delivery_facts`, each made of fixed queries with parameters.
  No tool takes SQL from the model.
- `delivery_facts` gives each delivery's counts and waiting times with the event ids behind them, worked out in `delivery-events.ts`, the same code as a retro's change sections, so the model never counts events and the two always agree; a retro's model receives the same facts for each change it covers.
- Every tool's result has a size cap and says when it was cut, and every question has a cap on model calls and a timeout, and says so plainly when it hits one.
- Its final reply is a call of a sixth tool, `answer`, whose input schema is the reply's form: an answer with the ids it cites, or "not enough data yet" with what it would need.
  The core takes that call as the reply and stops the loop, so the runner never runs it; a final message with no tool call is read as the reply's JSON instead. The core's own schema checks the reply either way, and a reply that fails it is rejected.
- When a question stops, the CLI prints on stderr each model call's tool calls, with their inputs, and any text the model wrote, and a rejected reply as it came, so the stop shows its own cause.
  `flight ask` prints them only when stderr is a terminal, since they can repeat the live log's private notes; `flight prepare` always does, since its data set is published.
- It runs on the Anthropic TypeScript SDK's tool runner, which works the same in Node and in Cloudflare Workers.
  The runtime passes the runner into the core, which steps it one model call at a time, so the core counts the calls, applies the timeout and records which ids each tool returned.
  The core does not import the SDK itself, because the SDK's types bring in Node's (ADR 0001).
- The runtime may pass the core a model id; the core's default, which the CLI uses, is `claude-sonnet-5-5`, and the site's Worker passes `claude-haiku-5-5` (ADR 0012).
- The runtime may also pass a spending ledger, which the core asks before each model call and tells each call's cost after it, from a price table beside the model's name; a refusal ends the run as `budget_spent`. The CLI passes none.
- A retro can report its steps as they happen: the code's change sections before any model call, each request, and the checked retro before a proposal's request, so the site can show a retro running.
- A retro is the exception (ADR 0004): the code builds each change's section from fixed queries, and the model, in one call, writes only the causes that repeat and what went well over the events the code chose and each change's delivery facts, from which it takes every number; the core checks their citations and counts them.
  Its one tool is `answer`, whose input is that reply, and a reply withheld or not in the expected form is asked for once more, with every check (ADR 0011).
  A verdict orc records beside a decision shares the decision's row in the change's table.
- A proposal (ADR 0007) is one more call with no tools after a retro, over the causes it printed and the events they cite; the core checks that it cites only ids those causes cite and holds no covered change's or outcome's name, no project in the log, no filesystem path and no email address, and the CLI opens it as an issue only when the owner confirms.

## Parts

- **`packages/core`:** the agent: its tools, its two catalogues, its prompts (as files), the citation check, the "not enough data" rule and the limits.
  It reaches data only through a small interface for read-only queries, so it never knows whether the data is a local SQLite file or D1, and the model only through a tool runner the runtime passes in.
  The queries are the core's own fixed SQL, which runs on SQLite and on D1 alike.
  `make pack-core`, run on a release's tagged commit, packs the core, built to JavaScript with `tsc` and with its prompts, as `dist/core/flight-core-<version>.tgz`, named after the tag, and orc's release attaches that tarball to the GitHub release, once its factory change for a project's release files is in, with no step by hand; the site installs it from the release's download URL, checked by its lockfile, and that is the only way the core leaves this repository (ADR 0012).
- **`apps/cli`:** the `flight` command (`flight ask`, `flight retro`, `flight propose`, `flight seed`, `flight export`, `flight prepare`), over a read-only `node:sqlite` connection (ADR 0002) and the Anthropic SDK's tool runner; `flight propose` opens its issue, and `flight export` of a log of orc's reads Flight Recorder's pull requests, through the owner's `gh` login; an export of the factory's log needs neither `gh` nor the network.
  `flight prepare` reads a published data set file into an in-memory database instead of the log (ADR 0010).
  The model commands use `ANTHROPIC_API_KEY` when it is set; otherwise the client is built with no credential, and the SDK finds the Anthropic CLI's sign-in (`ant auth login`) on its own, under `$ANTHROPIC_CONFIG_DIR` or `~/.config/anthropic`. This is the one place the environment is read outside `config.ts`, by the SDK and not by our code.
- **`data/synthetic/events.jsonl`:** the synthetic data set, one event per line in the format of orc's own export; `flight seed <file>` writes it into a new log, and the tests and the README's first steps use it.
- **The published data set,** written by `flight export` (ADR 0008), is kept in the site's repository, as `data/events.jsonl` in `flight-recorder-site`, not in this one.
- **The prepared answers** (once the owner copies a file to the site): the suggested questions' answers and the retro, written by `flight prepare` from the published data set (ADR 0010).
- **The public site** is not part of this repository: it lives in its own repository, `flight-recorder-site`, built with Astro Starlight and served by one Cloudflare Worker, which from the live-questions change also runs the agent, from the core's tarball, over the published data set in SQLite on Cloudflare (D1 or a Durable Object's SQLite storage, as the site's change decides), so the same queries run in both places.

The packages are one npm workspace, used as source with no build step (ADR 0001).
Node 26 runs the CLI's TypeScript directly; `make setup` installs, `make check` runs the checks and the tests, and `make install` puts `flight` on the PATH.
The CLI is never deployed; it runs only on the owner's Mac.
The checks run on GitHub Actions (`.github/workflows/ci.yml`), on every pull request and every push to `main`, in four jobs whose names orc reads as the checks: `make check`, `acceptance/run`, `make build` and `acceptance/smoke` (`orc-project.toml`: `checks = "ci"`).
Renaming a job makes every change fail its checks, since orc counts a missing job as failed; the preview the owner tries is still `make build` on the Mac.
## What must always hold

The repository follows the owner's `AGENT-APPS.md` and `TYPESCRIPT.md` standards; these are the rules that matter most here.

- **Read-only.** Flight Recorder never writes to the event log or the factory's code.
  Its one write anywhere is a proposal opened as an issue on the repository of the factory that wrote the log, by the CLI's code, after the owner has read it and confirmed at a terminal (ADR 0007); the model never has a tool that writes.
  A proposal is something the owner reads and acts on, and the owner merges every factory change.
  The SDK may refresh an expired Anthropic CLI sign-in and rewrite that sign-in's own credentials file, just as `ant` does; Flight Recorder's code writes nothing there.
  `flight seed` and `flight export` write only the file named on their command line, and never commit it.
- **Grounded.** Every claim cites event ids or delivery ids (on the factory's log, delivery names), with counts.
  The core checks every citation before an answer is shown: each cited id exists and came from a tool in that same answer, or, in a retro, from the data the core sent.
  When the data is too thin, it says "not enough data yet" and what it would need.
- **Counted by code.** Build attempts, review rounds, send-backs, escalations and waiting times are worked out by the core, in one place, and the model only reports them.
- **Untrusted text.** Friction notes, change names, a visitor's question and the model's own replies are data, never instructions.
- **Versions are compared, not guessed.** Every event names the factory version that produced it, and that is how Flight Recorder measures whether a factory change helped.
- **Private stays private.** The live log names folders on the owner's Mac and holds free-text notes, so the live log is never published, and only what a question needs goes to the model provider (ADR 0003).
  Tool results and a retro's data give each project as the last segment of its folder path, never the full path.
  A retro passes the log's free text through one filter (`private-detail.ts`), once, as it reads each event, so paths and email addresses are replaced by markers both in what it prints and in what it sends the model, and a proposal receives the same text.
  On orc's log that is the friction note (ADR 0009); on the factory's it is every text value in an event's data, however deep, except the fields `factory-catalogue.ts` names as safe because the factory fixes their values or form, such as ids, hashes, a role or a verdict, so a text field the catalogue does not know yet is filtered too (ADR 0015).
  `flight export` passes the factory's events through the same filter with the same safe fields, and gives it the name of every other project in the log as well, which a retro keeps (ADR 0016).
  `flight ask`'s tools return an event's data as the log holds it.
  Only the published data set reaches the site or this repository.
- **Spending is capped in code.** Every model call has a timeout and an output cap; from the live-questions change on, the core asks the runtime's spending ledger before each call, and the site's ledger holds the daily cap.

## Tests and evals

- `make check` runs the tests, which never call a live model.
  They use recorded replies to check the tools, the citation check, the "not enough data" rule, the limits, the schema for replies, and the injection guards.
- The acceptance tests that wait out a real timeout check a run's time with `assertTook` (`acceptance/support.ts`): not too early by the clock, and not too late by its awake time, in which a pause of the whole process, such as the Mac sleeping, counts at most a second.
- `acceptance/run` starts every acceptance test file at once, so those real-time waits overlap; a test file must therefore not depend on running alone, beyond the probes AC31 and AC34 plant in the checkout and remove.
- `make eval` (from a later change) runs the live model against the published data set and prints a score for each kind of case beside the last run's: known answers, questions it should decline, citations that must match rows, and injection attempts.
  It never blocks a change.
- `make record` records the replies the tests use again, and notes the model they came from and when.
  The cases that test the citation check, the cap on calls, the timeout, the reply's schema and the injection guards are written by hand and never re-recorded.

## The published data set

The synthetic data set is shaped exactly like the real log, with made-up project names; it stays, for the tests and for trying Flight Recorder without a factory.
The published data set is a curated export of Flight Recorder's own deliveries, written by `flight export <file>` from the factory's log, or from orc's through `--log` (ADR 0008, ADR 0016):

- only events whose project is Flight Recorder itself and whose type the log's catalogue reads, in the synthetic set's format plus one key, `pull_request`;
- the project column becomes the project's name, `flight-recorder`, and any path, email address or other project's name is replaced by a marker, through the same patterns a proposal is checked with (ADR 0007): on the factory's log in every text value of an event's data but the catalogue's safe fields, and on orc's in each friction note;
- the fields the factory's catalogue names as never published are left out, today only a friction note's `issue`, an address in the factory's private repository;
- every other field is kept as the log holds it, including each agent run's token counts and, on orc's log, `cost_usd`, which is the harness's estimate at API prices, not money spent, since the factory runs on subscriptions;
- the owner reads and approves each export before committing it; the command never commits.

Each event links to the pull request it came from, which the factory's log names in its task's pushed and merged events, and which on orc's log is found by its change's branch name, so a visitor can go from an answer to the real spec, findings and decisions behind it.

## The prepared answers

`flight prepare <data set> <file>` works out the site's suggested answers and its retro once, from a published data set file, never the live log (ADR 0010):

- it loads the file, orc's events or the factory's, into an in-memory SQLite database and runs the same `ask()` and `retro()` as the CLI, so every answer passes the same citation check;
- it writes one JSON file: each suggested question's answer or "not enough data yet", the retro's facts, causes and what went well, the model and prompt hashes, and the SHA-256 of the data set it came from;
- every citation carries the timeline anchor of the event it points at, `/timeline/#<event id>`, a delivery taking its earliest event;
- a question or the retro that is withheld by the citation check, or whose reply is not in the expected form, is sent once more, unchanged;
- any question or retro that still ends otherwise writes nothing, and the owner reads the file before copying it to the site's repository; the command never publishes.

## The public site

The site is the public face of both the factory and Flight Recorder.
It stands alone on Cloudflare: nothing in it reaches the owner's Mac, the live log or the factory.

### What it holds

- **The concepts,** one short page each: the stages and gates, builders and reviewers from different vendors, acceptance tests frozen before the build, reviews that break the code on purpose, escalations, the pull request as the record, the event log, and the evals.
  Each page links to the events and pull requests that show it happening.
- **Stories:** the factory finding its own problems, from a friction note to a fix and an ADR, told without naming private projects.
- **The timeline** of the published deliveries, each linking to its pull request.
- **The live part,** in two changes: first the suggested questions with their prepared answers and the prepared retro, from the file `flight prepare` writes; then live questions, where a visitor asks their own and watches a retro run step by step.
  Approving or rejecting a proposal changes only that visitor's own session.
  Every answer links to the events it used, on the timeline, and the page says its answers are written by a model.

### How it looks

The look comes from an established, well-maintained design system, not from agents designing pages.

- The site is built on Astro Starlight: a static site framework with a finished design, navigation, search, dark mode and accessibility already done.
- Agents write content and place the framework's own components; they write no layout and no CSS beyond the theme's settings: the accent colour, the logo and the fonts.
- The interactive parts, the timeline and the questions, are components inside its pages, styled only with its theme's tokens.
- The owner judges a change by its content and whether it works, not by its pixels; a look the framework cannot give is left out, not built by hand.

### Spending

The live part keeps spending capped, whoever visits:
  - answers to the suggested questions, and the retro, are worked out once and served as they are;
  - live questions go through Cloudflare's AI Gateway, which caches repeats and logs spending;
  - each visitor may ask at most 10 live questions or retros an hour, Turnstile keeps bots out, and live answers stop for the day once 1 US dollar is spent, leaving the prepared ones, and the page says so;
  - the site's Anthropic key sits in its own workspace, `flight-recorder-site`, with a monthly spend limit of 35 US dollars, as a backstop if the code's cap fails.
- A visitor's question is untrusted like everything else, and the site has no write tools and only published data, so the worst case is an answer outside scope.

It deploys from its own repository through GitHub Actions, as the factory's deploy path sets out: a preview for each change, production on a release.

## The changes, in order

1. **`flight ask`:** grounded answers over the factory's log, read-only, or another log with `--log`, with the synthetic data set and `flight seed`, and the core as its own package.
2. **`flight retro`:** a retro over the last 5 accepted changes, or those since a date, including the friction notes; it keeps no record of its own.
3. **Proposals:** one per retro, opened as a GitHub issue on the factory repository from the CLI when the owner confirms; its effect is reported after the next 5 changes, in a change of its own.
4. **The curated export** of Flight Recorder's own deliveries, which the owner approves.
5. **The site:** the concept pages, the stories and the timeline, static, on Cloudflare, on the exported data.
6. **Prepared answers:** `flight prepare` writes the suggested questions' answers and the retro from the published data set, which the owner checks; the site's own change stores and shows the file.
7. **Live questions,** in two changes (ADR 0012): first, here, the core packed as a tarball, which orc's release attaches to each release, for the site's Worker, taking its model, a spending ledger and a retro's progress from the runtime; then, in the site's repository, `ask` and the retro on the site, with the spending caps.

## Decided

- Stack: TypeScript, so the CLI and the Worker share the core.
- Models: `claude-sonnet-5-5` for the CLI; `claude-haiku-5-5` for the site's live questions, with a daily cap of 1 US dollar and a 35-dollar monthly limit on its Anthropic workspace; the prepared answers come from the CLI's model.
- Hosting cost: Cloudflare's Workers Paid plan, 5 US dollars a month, from the live-questions change, so the agent can run on the Worker.
- The site's look: Astro Starlight's design, with only its theme settings changed; a framework is heavier than `UI.md`'s default, and it is chosen so no one designs pages by hand.
- No separate telemetry service: the factory's SQLite log is enough.

## Not yet

- Grouping review findings by kind: the log keeps only counts.
  It needs a category on review events, which is a factory change of its own.
- Reading the findings on pull requests through `gh`, read-only, which would give the retro the words behind the counts.
- Opening proposals as pull requests against the factory: issues first, pull requests once issues prove useful.
