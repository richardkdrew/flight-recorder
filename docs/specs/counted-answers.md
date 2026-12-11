---
title: Counted answers
status: approved
size: full
criteria:
  - id: AC60
    kind: new
    text: "On a made-up log of at least 353 events in at least 8 deliveries, one of them with more than 100 events and at least 11 build attempts, `flight ask` offers the model a tool `delivery_facts`, whose result for the input `{}` holds one entry for every delivery in the log, oldest first, with its id, change and project (the last segment of its path only), and says `truncated` false and `left_out` 0; and an answer citing every id in that result is printed, not withheld."
  - id: AC61
    kind: new
    text: "On a log whose facts are too large for one result, `delivery_facts` with `{}` says `truncated` true and `left_out` n, where n is the number of deliveries in the log less the entries it holds, and its `totals` still cover every delivery; called with the `delivery` of one left out, it returns that delivery's entry with `truncated` false."
  - id: AC62
    kind: new
    text: "Each entry's `build_attempts` holds the count of that delivery's `orc.agent.finished.v1` events with agent `engineering`, and one item for each, oldest first, with its event id, its own `outcome` as the log holds it, and `events`: every failed check, code review verdict, escalation, command that ended `stopped` and owner's decision of that delivery after the run and before its next `engineering` run, or to the end of the delivery when there is none, in the log's order, each with its id and the label the Approach gives it, and nothing else. On the log of AC60, a `failed` run shows `failed` with the stopped command and the code review after it; a run followed by an escalation, `allowed past review` and `sent back` shows all three, in that order; two failed checks, `corrected tests` and a stopped `send-back` that follow a `test` run between two engineering runs are all under the earlier one; and a failed check before the delivery's first engineering run is under none."
  - id: AC63
    kind: new
    text: "Each entry gives the count and the event ids of that delivery's code review rounds sent back (`orc.review.recorded.v1`, kind `code`, verdict `changes_requested`) and of those passed (verdict `pass`), and of the owner's `sent back` decisions; spec reviews and `problems` verdicts are counted in none of them."
  - id: AC64
    kind: new
    text: "Each entry lists every `orc.run.escalated.v1` of that delivery, oldest first, with its event id, kind and count, and the owner's first answer after it (any `orc.owner.decided.v1` but `merged`, or `orc.owner.judged.v1`) with that answer's event id, or null for both when there is none."
  - id: AC65
    kind: new
    text: "Each entry lists that delivery's waits on the owner, longest first, each with its whole minutes, the same as text (`<m> min` or `<h> h <m> min`), its step (the escalation's kind or the command that stopped before the answer), the answer, and the event ids of the stop and the answer; a verdict recorded with no command or escalation between it and the decision before it, such as `problems` beside `sent back`, adds no second wait."
  - id: AC66
    kind: new
    text: "The result's `totals` hold the number of deliveries, build attempts, code review rounds sent back and passed, owner send-backs and escalations over all the deliveries asked for; `most_build_attempts` holds the highest count and the id of every delivery that has it; and `longest_wait` holds the longest wait of them all with its delivery and change."
  - id: AC67
    kind: new
    text: "On the log of AC60, for every change `flight retro` covers, its `build attempts` and `code review rounds` equal the facts' build attempts and code review rounds (sent back plus passed), and every wait in the facts is a row of that change's table with the same two event ids and the same Waited."
  - id: AC68
    kind: new
    text: "In the instructions `flight prepare` sends with each question, the entry under each of the first four suggested questions names `delivery_facts` and none of `find_events`, `read_delivery`, `list_deliveries` and `describe_log`."
  - id: AC69
    kind: new
    text: "The instructions `flight retro` and `flight prepare` send for the retro hold the sentence `State only what the events you cite show: never a failure, a cause or an owner action that they do not record.`"
  - id: AC70
    kind: existing
    text: "`SUGGESTED_QUESTIONS` is still the same five questions in the same order, and a file `flight prepare` writes still has `format` 1 and exactly the keys AC49 to AC52 give for the file, its answers and its retro."
  - id: AC71
    kind: existing
    text: "On the synthetic data set, with the same reply from the model, `flight retro` prints the same Markdown, byte for byte, as before this change."
questions: []
---

# Counted answers

## What

`flight ask`, and so `flight prepare`, gets the counts and the waiting times for every delivery from code, with the event ids to cite, instead of counting events itself.
A log the size of the 353-event export comes back whole, and a log too large says how many deliveries it left out.
The retro is told to state only what the events it cites show.
The site needs no change.

## Approach

**One new read-only tool, `delivery_facts`**, beside the four `flight ask` has.
It is the lightest fix: one call answers the first four suggested questions, with no new command, dependency or state.
It keeps to what the other tools do, as the owner's standards ask:

- it only reads, so no question can change the log;
- a schema checks its input, so a malformed call is refused and runs no query;
- its size is capped, so a large log cannot fill the model's context;
- every id it returns is recorded, so the citation check accepts it.

Its input is `{ delivery?, project? }`, strict, filtering as the other tools do; `{}` covers every delivery.
Its result, whose field names the acceptance tests rely on, here with the export's figures and shortened to 1 of 7 deliveries and 2 of its 11 runs:

```json
{
  "totals": {
    "deliveries": 7, "build_attempts": 33, "code_reviews_sent_back": 18,
    "code_reviews_passed": 15, "owner_sent_back": 10, "escalations": 4
  },
  "most_build_attempts": { "count": 11, "deliveries": ["<delivery id>"] },
  "longest_wait": { "delivery": "<id>", "change": "retro-private-detail", "minutes": 1670, "...": "the rest of a wait" },
  "deliveries": [
    {
      "delivery": "<id>", "change": "prepared-answers", "project": "flight-recorder",
      "build_attempts": {
        "count": 11,
        "runs": [
          {
            "id": "<id>", "outcome": "failed",
            "events": [
              { "id": "<id>", "what": "stopped: send-back" },
              { "id": "<id>", "what": "code review sent back" }
            ]
          },
          {
            "id": "<id>", "outcome": "succeeded",
            "events": [
              { "id": "<id>", "what": "code review sent back" },
              { "id": "<id>", "what": "escalated: review rounds" },
              { "id": "<id>", "what": "stopped: run" },
              { "id": "<id>", "what": "owner: allowed past review" }
            ]
          }
        ]
      },
      "code_reviews": { "sent_back": 5, "passed": 6, "sent_back_ids": ["<id>"], "passed_ids": ["<id>"] },
      "owner_sent_back": { "count": 5, "ids": ["<id>"] },
      "escalations": [{ "id": "<id>", "kind": "review rounds", "count": 3, "answer": "allowed past review", "answer_id": "<id>" }],
      "waits": [
        { "minutes": 193, "waited": "3 h 13 min", "step": "send-back", "stop_id": "<id>", "answer": "accepted", "answer_id": "<id>" }
      ]
    }
  ],
  "left_out": 0,
  "truncated": false
}
```

`most_build_attempts` and `longest_wait` are null when there is no attempt or no wait.

**What happened to each attempt** (AC62).
A run's `outcome` is its own, as the log holds it: in the export, 32 of the 33 engineering runs are `succeeded` and one of prepared-answers' 11 is `failed`.
Its `events` are everything in the same delivery that set it back, stopped it or decided it, after the run and until the next `engineering` run or the end of the delivery, in the log's order, each with its id and one of these labels as `what`:

- `checks failed`: `orc.checks.recorded.v1` with `passed` false (or a `failed` count above 0, as the synthetic data set has it);
- `code review sent back` or `code review passed`: a code review's verdict, `changes_requested` or `pass`;
- `escalated: <kind>`: an escalation;
- `stopped: <command>`: an `orc.command.finished.v1` with outcome `stopped`;
- `owner: <decision>`: any `orc.owner.decided.v1`, such as `owner: allowed`, `owner: allowed past review` or `owner: sent back`.

`events` is empty when there are none.
A `test` run does not end the list.
Events before the first engineering run are under no run, because the new tests are expected to fail then.
All of them are kept, because the last one alone would hide a failed run, or an escalation that a send-back or an acceptance followed.

**The same code as the retro** (AC65, AC67).
The parts of `retro.ts` that read a delivery's events, count its attempts and reviews and work out its stops, answers and waits move to a new core module, which `retro.ts` and `tools.ts` both import, so there is one definition of each.
The retro's behaviour does not change (AC71).
Orc records a verdict (`problems`, `works`) beside the owner's decision, and the retro's table gives each a row with the same wait; the facts keep only the first, so no wait is listed twice.

**Not cut off** (AC60, AC61).
Today's results stop at 100 rows or 32,768 bytes, which is what cut off the read of the largest delivery.
`delivery_facts` has its own cap, 65,536 bytes and no row cap, set in `limits.ts`.
The 353-event export's result is an estimated 18,448 bytes, 28% of that cap, for 7 deliveries, 33 runs and 42 waits.
Over the cap it drops whole deliveries from the end and says so with `truncated` and `left_out`; `totals`, `most_build_attempts` and `longest_wait` always cover every delivery.

**The prompts.**
In `ask.md`, the first four suggested questions' entries call `delivery_facts` once and use its counts, waits and ids as they are; what stopped a change is read from its runs' `outcome` and `events`.
The tool is listed with the others and named for any question about counts or waits.
The fifth, on friction notes, keeps its recipe, since nothing there is counted from events.
In `retro.md`, the sentence of AC69 joins the rules.

No manifest, lock file, CI, lint or type settings change, and no earlier acceptance file or criterion does.
I have updated `docs/ARCHITECTURE.md` with this draft; nothing here is hard to reverse, so there is no new ADR.

**Test seams:**

- `runCli(["ask", question, "--log", log], deps)` from `apps/cli/src/cli.ts`, with a replayed reply that calls `delivery_facts`; the tool's result is the `tool_result` text in the next request (`toolResultTexts` in `acceptance/support.ts`).
- `runCli(["retro", "--log", log], deps)` on the same log, for AC67 and AC71; for AC71 the test holds the Markdown as it is printed now.
- `runCli(["prepare", dataSet, out], deps)`; each request's `system` text, for AC68 and AC69, and the file, for AC70.
  A question's entry runs from the quoted question to the next one or the next heading.

## Out of scope

- Any change to the questions, the prepared file or the site.
- The facts in the prepared file, or a command that prints them.
- The caps of the four existing tools.
- What a live model writes: you check that with one `flight prepare` run on the preview before you accept.

## Assumptions

- What happens between a `test` run and the next `engineering` run is under the engineering run before it, by your rule. In the export that is one stretch of prepared-answers: two failed checks, your `corrected tests` and a stopped `send-back`.
- The owner's verdicts after the fact (`works`, `problems`) are not decisions, so they are not among an attempt's events.
- The 18,448 bytes is an estimate: I wrote out the export's whole result by hand before the four events above joined it, and they add a few hundred bytes. The code does not exist yet, so your `flight prepare` run is the first real measure.
- A wait is what the retro already calls one: from the last escalation or finished command before the owner's answer to that answer; time before a command with no recorded answer, such as `spec-review`, is not counted.
- "First answer" to an escalation uses the retro's rule for an answer, so `merged` is never one.
- Decisions with no delivery, such as `released`, are in no delivery's facts, as in the retro.
- Two escalations before one answer both show that answer.
- v0.5.1 is the tag orc makes when you release; no file in the repository holds the version.
- The tests replay recorded replies, so they cannot show whether the new prompts make a live model answer better, and there is no `make eval` yet to score it; your `flight prepare` run stands in for that.

## Later

- An eval case for each suggested question, scored against these facts.
- The facts in the prepared file, so the site can show the numbers beside the answers.
