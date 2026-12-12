---
title: The retro counts from code
status: approved
size: full
criteria:
  - id: AC75
    kind: new
    text: "In the request `flight retro` sends on the log of AC60, each entry of `changes` inside `<retro>` has exactly the keys `accepted`, `change`, `delivery`, `events`, `facts` and `project`, and its `facts` equals the entry that `delivery_facts` returns for `{\"delivery\": <that entry's delivery>}` on the same log; the retro's request from `flight propose` on that log, and from `flight prepare` on a published data set, likewise gives each change the `facts` that `delivery_facts` returns for its delivery on the same events."
  - id: AC76
    kind: new
    text: "The instructions `flight retro`, `flight propose` and `flight prepare` send for the retro hold the sentence `Take each number you write, and each \"every\", \"all\" or \"most\", from the facts of the changes it is about, never from counting events yourself.`, and still hold the sentence of AC69."
  - id: AC77
    kind: new
    text: "Each change's section has a table with the columns `Stop | Event | Your answer | Event | Waited` and one row per `orc.owner.decided.v1` (other than decision `merged`) or `orc.owner.judged.v1` of that delivery, in time order, except that a verdict whose time is the same as that of the delivery's latest answer before it, when that answer is a decision and no escalation or command falls between them, has no row of its own: that decision's row shows Your answer as `<decision> (<verdict>)`, such as `sent back (problems)` or `accepted (works)`, with the decision's event id, and the verdict's id is in no row. When an `orc.run.escalated.v1` of the delivery falls after the previous answer and before this one, the Stop is `escalated: <kind> (<count>)` with the latest such event's id; otherwise it is `<command> ended: <outcome>` from the delivery's last `orc.command.finished.v1` before the answer, with its id. Your answer is otherwise the decision or verdict as the log holds it, with its event id, and Waited is the whole minutes from the stop event to the answer, as `<m> min` or `<h> h <m> min`. Replaces AC9."
  - id: AC78
    kind: new
    text: "`flight retro`'s request offers exactly one tool, named `answer`, whose `input_schema` requires `kind`, with the values `retro` and `not_enough_data`, and the request has no `tool_choice`. When the reply's first `answer` call holds a retro that passes the citation check, it is printed as AC12 gives it and `flight retro` exits 0, whatever text or later `answer` call the same message holds; a reply given as JSON text with no call is read as before. Replaces \"offering no tools\" in AC12 and AC26."
  - id: AC79
    kind: new
    text: "When `flight retro`'s reply is withheld or not in the expected form (AC13), it sends exactly one more request, with the same body. When that reply passes, it prints the retro as AC12 gives it and exits 0; when it fails too, it prints the change sections and the stderr line AC13 gives for that second failure, and exits 1; it never sends a third. A timeout, a failed model call, Ctrl-C and data over the 200 KB cap send no further request. stderr holds one `flight: model=` line for each request sent, in the order sent, and the text of neither reply reaches stdout or stderr. Replaces AC13's single request for a withheld reply or one not in the expected form."
  - id: AC80
    kind: new
    text: "`flight propose`'s retro request is the one AC78 gives, retried as AC79 gives; its proposal request still offers no tools, and is sent at most once and only when the retro, after any retry, printed at least one cause. It sends 2 requests in all when the retro's first reply passes, 3 when that reply is withheld and the second passes, and no proposal request when the retro prints no cause. Replaces \"the retro's request offers no tools\" in AC18, and AC21's \"sends no second request\", which now means no proposal request."
  - id: AC81
    kind: existing
    text: "`flight prepare` still sends the retro's request at most twice: when both replies are withheld, it sends nothing after the second, prints `could not prepare: the retro` and exits 1; when the first is withheld and the second passes, it writes the file."
  - id: AC82
    kind: existing
    text: "A file `flight prepare` writes still has `format` 1 and exactly the keys AC49 to AC52 give for the file, its answers and its retro; every row in `retro.changes[].rows` has exactly the keys `answer`, `answerId`, `stop` and `waitedMinutes`, and its `stop` exactly `kind`, `id`, `escalation` and `count` (kind `escalated`), `kind`, `id`, `command` and `outcome` (kind `command`), or `kind` alone (kind `none`)."
  - id: AC83
    kind: existing
    text: "On the log of AC60, `delivery_facts` with `{}` returns the same result, byte for byte, as before this change, and every wait in it is still a row of that change's table in `flight retro`, with the same two event ids and the same Waited."
questions: []
---

# The retro counts from code

## What

The retro's model gets, for each change it covers, the same counted facts `delivery_facts` gives the answers: build attempts and what followed each, code reviews sent back and passed, your send-backs, escalations and waits, each with its event ids, and the prompt tells it to take every number and every "every", "all" or "most" from them (#31, #12).
Each change's table shows your decision and the verdict orc records with it as one row, `sent back (problems)` or `accepted (works)`, with the waits as they are (#10).
`flight retro` and `flight propose` take the retro's reply from the `answer` tool, as `flight prepare` already does, and ask once more when a reply is withheld or not in the expected form, with every check as it is (#28).
The prepared file keeps its format, so the site shows a new one without a change.

## Approach

All three parts are small changes to code that exists: no new command, dependency, query or state.

**The facts in the retro's data** (AC75, AC76).
In `packages/core/src/retro.ts`, each entry of the `<retro>` data's `changes` gains `facts: deliveryFacts(delivery, events)`, the function `delivery_facts` already calls, given the same events: both queries take a delivery's events in the log's order and drop those whose time `julianday()` cannot read.
So the retro's facts and the tool's are one definition and cannot disagree, as `docs/ARCHITECTURE.md`'s "Counted by code" asks.
Every id in an entry's facts is an event of that delivery, which the data already holds, so the citation check, the ids each cause is counted from, and what `flight propose` receives are unchanged.
The facts count toward the 200 KB data cap, since the cap is measured on the whole `<retro>` JSON (AC13).
Totals across the covered changes (`totals`, `most_build_attempts`, `longest_wait`) are left out: the request asked for each change's facts, and "every" and "most" are about changes, which their entries show.

In `packages/core/prompts/retro.md`:

- "The data" names `facts` and what each field holds, in the tool's terms;
- the rules gain the sentence of AC76;
- "Write no counts in the text: the code counts each cause's changes and events from what it cites." becomes "Write no count of a cause's changes or events: the code counts them from what it cites.", so a number taken from the facts, such as how many times a change was sent back, is allowed and the rule against counting stays.

The prompt's hash changes, so the prepared file's `prompts.retro` does too, as it should.

**One row for a decision and its verdict** (AC77).
`ownerAnswers()` in `packages/core/src/delivery-events.ts` already marks a verdict with no command or escalation between it and the answer before it (`besidePrevious`), which is how the facts give it no second wait.
`rowsOf()` folds such a verdict into the row before it when that answer is a decision recorded at the same time, giving it the answer `<decision> (<verdict>)` and keeping the decision's stop, event id and wait.
In the published data set each of the 17 verdicts is the next line after a decision, and every one I checked has that decision's time to the second.
`RetroRow` keeps its four fields, so the rows in the prepared file keep their shape (AC82); `waits()` in `delivery-facts.ts` does not change (AC83).
A verdict at another time, such as a judgement the morning after a `merged`, keeps its row, as AC9 had it.

**The answer tool and one retry for every retro** (AC78 to AC81).
`runRetro()` offers `retroAnswerTool` on every retro, and `RetroOptions.answerTool` goes, since nothing would set it false.
The tool, its schema, taking the first `answer` call as the reply, reading a message with no call as JSON text, never sending `tool_choice`, and every check after that are as `flight prepare`'s retro has them (ADR 0010).
`withOneRetry()`'s rule moves into `retroWithData()`: a retro that is `withheld` or `bad_reply` is run once more with the same request, and it returns the failed attempt's record beside its result.
`retro()` stays the thin wrapper it is.
`flight retro` (`apps/cli/src/cli.ts`) calls `retroWithData()` so it can print that record's line before the retry's; `propose()` gets the retry from the same call and returns the record too; `prepareAnswers()` stops wrapping its retro in `withOneRetry()`, which its questions keep, so the retro is never tried three times (AC81).
On a failure, stderr is the first attempt's record line, the failure line, then the retry's record line.
`flight retro` and `flight propose` still print no reply text (AC13); `flight prepare` still does.
The proposal's own call keeps no tools and no retry.
This reverses ADR 0004's "offering no tools" and ADR 0010's "`flight retro` and `flight propose` still offer none", so ADR 0011 records it, superseding those two parts.

**Following the standards.**
`AGENT-APPS.md` sections 1 and 3: every cited id is still checked against the data sent, and the reply is still parsed with its schema and rejected, never repaired.
Section 6, "retries are few, and only for failures that a retry can fix": one retry, only for a reply the next call can get right; the timeout, a failed call, Ctrl-C and the data cap are not retried.
Section 2, "as few tools as the task needs": the one tool only carries the reply and is never run.
The extra cost is the facts' bytes in each retro's request, about 15 KB, or a few thousand input tokens, and a second call only when the first fails.

**Files.**
No manifest, lock file, CI, lint, type or coverage settings change.
`AGENTS.md`'s notes on the retro's tools and on the verdict's row are now wrong and change with the code.
These earlier acceptance files change, each only for the part its criterion's replacement names:

- `acceptance/ac9-stops.test.ts`, for AC77, which replaces AC9; its plain-change `problems` row stays, since that verdict is a day after its decision;
- `acceptance/ac12-causes.test.ts` and `acceptance/ac26-retro-unchanged.test.ts`, for AC78;
- `acceptance/ac13-withheld.test.ts`, for AC79: a withheld or malformed reply is now served twice, and two requests are sent;
- `acceptance/ac18-proposal.test.ts` and `acceptance/ac21-not-enough-data.test.ts`, for AC80;
- `acceptance/retro-support.ts`, `acceptance/propose-support.ts` and `acceptance/fixtures/replies.ts`, for helpers those tests need, such as the tools a request offers.

I have updated `docs/ARCHITECTURE.md` with this draft and written ADR 0011.

**Test seams:**

- `runCli(["retro", "--log", log], deps)` from `apps/cli/src/cli.ts`, with a replay of hand-written replies (as JSON text, or as an `answer` call through `acceptance/fixtures/replies.ts`); each request's body, its `tools`, its `system` text and its `<retro>` JSON (`retroData()` in `acceptance/retro-support.ts`).
- `runCli(["ask", question, "--log", log], deps)` with a replay calling `delivery_facts` with `{"delivery": <id>}` (`askFacts` in `acceptance/counted-support.ts`), for AC75's comparison and AC83.
- `runCli(["propose", "--log", log], deps)` and `runCli(["prepare", dataSet, out], deps)`, for AC75, AC76, AC80, AC81 and AC82.
- AC77's logs are built in the test, through `node:sqlite`, with a decision and a verdict at the same second, one a minute apart, and one with a command between them.
- AC83 holds the result `delivery_facts` gives on the log of AC60 today, written into the test before the build.

## Out of scope

- #11, which needs a factory change first, and #29.
- Any change to the site, or to the prepared file's format.
- The totals across the covered changes in the retro's data.
- An answer tool, or a retry, for the proposal's own call.
- Checking the model's text against the facts in code: the prompt asks for it, and the citation check stays as it is.
- What a live model writes: you check that with one `flight prepare` run on the preview's build, against the 353-event export, before you accept.

## Assumptions

- "Give flight propose the answer tool" means its retro's request; its proposal request keeps no tools, since the retro's tool takes a retro's reply.
- The merged row reads `<decision> (<verdict>)`, such as `sent back (problems)`, and links the decision's event id; the verdict's id is still in the data the model receives and on the timeline.
- "Recorded at the same moment" is the same time, and no escalation or command between the decision and the verdict, which is how every verdict in the published data set is recorded.
- The facts are the whole entry `delivery_facts` gives, its `delivery`, `change` and `project` included, so it can be compared with the tool's as it is; that repeats about 100 bytes a change.
- The facts add about 15 KB to a retro's data: the counted-answers spec put all 7 deliveries of the export at an estimated 18,448 bytes, and the retro covers 5. I could not measure the export's retro data today, so your `flight prepare` run is the first real measure; if it comes to more than 200 KB, the retro stops with the data cap's line, and the totals or shorter `events` would be the next change.
- AC67's test runs the retro on the log of AC60 and expects it under the cap; the facts make that log's data larger, and the build should check it still fits.
- A retried `flight retro` prints both attempts' record lines, the first before the retry's, as `flight prepare` does.
- The retry is in the core, in `retroWithData()`, so `flight retro`, `flight propose` and `flight prepare` cannot come to retry differently.
- No earlier criterion changes but those AC77 to AC80 name; AC54, as you corrected its tests, still holds, which AC81 guards.

## Later

- The totals across the covered changes in the retro's data, if your run shows "most" claims still going wrong.
- An answer tool for the proposal's call, if its text replies start failing as the retro's did.
- An eval case for the retro scored against the facts, once `make eval` exists.
