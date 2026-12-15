---
title: Escalation answer totals
status: approved
size: small
criteria:
  - id: AC111
    kind: new
    text: "On the log of AC60, and on the log of AC61 whose result is truncated, `delivery_facts` with `{}` holds `escalation_answers` just after `escalation_kinds`: `answered` (how many escalations in the deliveries asked for have an answer of the owner's after them), `unanswered` (how many have none) and `answers`, one item for each first answer with its `answer` and `escalations` (how many escalations it is the owner's first answer after, as each entry's `answer` gives it; a later answer to the same escalation is never counted), most first and a tie by answer in alphabetical order. On the log of AC60 that is `allowed` 5, `allowed past review` 1, `problems` 1 and `sent back` 1, with 8 answered and 1 unanswered; on the log of AC61, `sent back` 160, with 160 answered and 0 unanswered; with no escalation, 0, 0 and an empty list; and with `project` it covers only that project's deliveries."
  - id: AC112
    kind: new
    text: "In the instructions `flight prepare` sends with each question, the entry under \"What did the factory escalate for, and how did the owner answer?\" holds the sentence `Take how many escalations the owner gave each answer, and how many they answered in all, from escalation_answers as it is: only the owner's first answer after an escalation counts, and a later answer to the same escalation is not another answer to it.`"
  - id: AC113
    kind: existing
    text: "On the log of AC60, `delivery_facts` with `{}` returns the same result, byte for byte, as before this change with only `escalation_answers` added just after `escalation_kinds`. This replaces AC83's first test and AC110's first test, which read the same fixture, and AC97, whose only check beyond AC110's second test is the exact `ask()` system text that AC112's sentence changes."
questions: []
---

# Escalation answer totals

## What

The prepared answer to "What did the factory escalate for, and how did the owner answer?" takes how many times the owner gave each answer from code, instead of adding them up itself.
Today its summary says "allowed past review" 3 times and "corrected tests" twice, where its own list and the log show 4 and 1: it counts a later answer to the same escalation, such as the "corrected tests" after "allowed past review" in prepared-answers, as an answer of its own.
With this change `delivery_facts` gives the number for each first answer and their total, and the prompt tells the model to report them as they are.

## Approach

**One new key in `delivery_facts`' result**, worked out in `summarise()` (`packages/core/src/delivery-facts.ts`) from the entries' `escalations`, whose `answer` is already the owner's first answer after each one (`isAnswer()`, so a verdict counts and `merged` never does).
This is the same pattern as `escalation_kinds` in escalation-totals, and the lightest fix: no new tool, command, dependency or state, and the retro is untouched, since it never receives the summary.

```json
"escalation_kinds": [ "...as now" ],
"escalation_answers": {
  "answered": 8,
  "unanswered": 1,
  "answers": [
    { "answer": "allowed", "escalations": 5 },
    { "answer": "allowed past review", "escalations": 1 },
    { "answer": "problems", "escalations": 1 },
    { "answer": "sent back", "escalations": 1 }
  ]
},
"deliveries": [ "...as now" ]
```

- It is counted per escalation, like the entries the model lists, so the `escalations` in `answers` add up to `answered`, and `answered` plus `unanswered` is `totals.escalations`.
- It sits beside `totals`, not inside it, because AC61 and AC66 compare `totals` key for key.
- It holds no ids, so it is never cut and `idsIn()` and `summaryThatFits()` (`tools.ts`) need no change: each entry already gives an escalation's `answer_id`, and `escalation_kinds` gives every escalation's id. It is at most one item per answer value, so a few hundred bytes.
  When escalation ids are left out, `escalation_ids_left_out` now follows `escalation_answers` rather than `escalation_kinds`.
- The order (most first, then answer by code point, as `escalation_kinds` sorts kinds) keeps the result the same byte for byte from run to run.

**The prompt** (`packages/core/prompts/ask.md`).
The escalations entry says what `escalation_answers` gives and gains the sentence of AC112; the sentence of AC109 stays.
The line on a truncated `delivery_facts` adds `escalation_answers` to what still covers every delivery.
The tool's description in `tools.ts` stays as it is, so the recorded cases still differ only in an `ask()` request's `system` text and its `promptHash`, which AC110's second test already allows; none of them calls `delivery_facts`.

**Earlier acceptance files it changes**, by the test agent, for AC113:

- `acceptance/fixtures/counted-facts-before.json`: the current result with `escalation_answers` added just after `escalation_kinds`, so AC83's and AC110's first tests still hold the rest byte for byte.
- `acceptance/ac83-facts-unchanged.test.ts` and `acceptance/ac110-facts-and-recordings-unchanged.test.ts`: only their first tests' names and comments, if the test agent updates them to say what the fixture now holds.
- `acceptance/ac97-recorded-cases-unchanged.test.ts` and `acceptance/fixtures/recorded-before.json`: deleted, since AC113 replaces AC97. AC110's second test already checks that every recorded case sends the same requests and returns the same results as before, apart from an `ask()` request's `system` text and an `ask()` result's `promptHash`; AC97 adds only a check of the exact `ask()` system text, which fails whenever the instructions in `ask.md` change, as AC112's sentence does. The test agent checks that nothing else reads `recorded-before.json`.
- `acceptance/recorded-support.ts`: only the comment at its top, which names `acceptance/fixtures/recorded-before.json` and now names AC110's fixture, `acceptance/fixtures/recorded-before-escalation-totals.json`, instead.

This follows `AGENT-APPS.md`: the tool still only reads, is still capped, and every id it returns is still checked.
No manifest, lock file, CI, lint, type or coverage setting changes; `docs/ARCHITECTURE.md` already says the counts come from code, so it does not change, and nothing here is hard to reverse, so there is no ADR.

**Test seams:**

- `factsFor(events, input?)` in `acceptance/counted-support.ts`, which writes the events to a log, runs `flight ask` on it with a replayed call of `delivery_facts` and returns its `tool_result` as `text` and parsed as `facts`, for AC111 and AC113; the events are `COUNTED`, `LARGE` and `TIE.events` in `acceptance/fixtures/counted.ts`.
- `preparedRun()` in `acceptance/prepare-support.ts` and `systemText()` in `acceptance/counted-support.ts`, for AC112; the entry runs from the quoted question to the next one, with code-span backticks and line breaks not counted, as for AC109.

## Out of scope

- Ids in `escalation_answers`, and any change to how the summary is cut under the byte cap.
- The owner's answers to anything but an escalation, and answers broken down by escalation kind.
- Any change to the retro, the prepared file's shape, the questions or the site.
- What a live model writes: you check that with one `flight prepare` run on the preview before you accept.

## Assumptions

- Answers are counted per escalation, matching each entry's `answer`: when two escalations come before one answer, as in AC60's quiet change (a `rules` and a `frozen tests` escalation, then one `allowed`), that answer counts twice, so the totals agree with the list the model gives and with `totals.escalations`. Counting each answer event once would give `allowed` 4 there; say so if you want that instead.
- A verdict after an escalation, such as `problems` after an old change's `merged`, is that escalation's first answer, since the facts already treat it as one; `merged` never is.
- `unanswered` is given as well as `answered`, so the model never subtracts to say how many escalations still wait on you.
- Your figures (3 and 2 against 4 and 1) are from your `flight prepare` run on the published data set; the criteria rest on the AC60 and AC61 fixtures, not on that data set.
- AGENTS.md's note that `escalation_ids_left_out` comes after `escalation_kinds` becomes one key out of date; the engineering agent can correct it, since this spec may not edit AGENTS.md.
- `AGENT-APPS.md` asks for an eval run on a prompt change; there is no `make eval` yet, so your `flight prepare` run stands in for it, as in escalation-totals.

## Later

- An eval case for the escalations question, scored against `escalation_kinds` and `escalation_answers`.
- Answers broken down by escalation kind, if a run shows the model miscounting those too.
