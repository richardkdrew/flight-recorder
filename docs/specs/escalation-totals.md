---
title: Escalation totals
status: approved
size: small
criteria:
  - id: AC108
    kind: new
    text: "On the log of AC60, and on the log of AC61 whose result is truncated, `delivery_facts` with `{}` holds `escalation_kinds`: one item for each escalation kind in the deliveries asked for, with its `kind`, `escalations` (how many `orc.run.escalated.v1` events of that kind there are, never the sum of their `count`s) and `ids` (those events' ids, oldest first), most escalations first and a tie by kind in alphabetical order, an empty list when there is none; with `project` it covers only that project's deliveries; and an answer citing every one of those ids is printed, not withheld."
  - id: AC109
    kind: new
    text: "In the instructions `flight prepare` sends with each question, the entry under \"What did the factory escalate for, and how did the owner answer?\" holds the sentence `Take each kind's number of escalations, and their total, from escalation_kinds and totals.escalations as they are: an escalation's count is how many attempts, rules, rounds or findings it stopped for, not how many escalations there were.`"
  - id: AC110
    kind: existing
    text: "On the log of AC60, `delivery_facts` with `{}` returns the same result, byte for byte, as before this change with only `escalation_kinds` added just after `longest_wait`; and on every recorded case, `ask()`, `retro()` and `propose()` send the same requests and return the same results as before this change, except an `ask()` request's `system` text and an `ask()` result's `promptHash`. This replaces AC83's first test and AC97's fixture."
questions: []
---

# Escalation totals

## What

The prepared answer to "What did the factory escalate for, and how did the owner answer?" takes each escalation kind's number from code, with the ids to cite, instead of adding up the deliveries itself.
Today's two `flight prepare` runs said 3 `review rounds` and 3 `frozen tests` escalations where the log has 2 of each; with this change the model reads 2 and 2 from the facts.
The friction notes question is not part of this change (see Later).

## Approach

**One new key in `delivery_facts`' result**, worked out in `summarise()` (`packages/core/src/delivery-facts.ts`) from the entries it already counts, so the escalations are counted in the one place the facts are (AGENTS.md, "The delivery facts").
It is the lightest fix: no new tool, command, dependency or state, and the retro is untouched, since it receives only each change's own entry, never the summary.

```json
"longest_wait": { "...": "as now" },
"escalation_kinds": [
  { "kind": "frozen tests", "escalations": 2, "ids": ["<id>", "<id>"] },
  { "kind": "review rounds", "escalations": 2, "ids": ["<id>", "<id>"] },
  { "kind": "rules", "escalations": 1, "ids": ["<id>"] }
],
"deliveries": [ "...as now" ]
```

- It sits beside `totals`, not inside it: AC61 and AC66 compare `totals` key for key, and they stay as they are.
- Its number is called `escalations`, not `count`, because an escalation's own `count` (3 rounds, 2 findings) is the likeliest source of today's 3s: the published data set's two `review rounds` escalations each have `count` 3.
- Like `totals`, it covers every delivery asked for, even when entries are left out, and `idsIn()` adds its ids, so an answer citing them passes the citation check.
- The order (most first, then kind A to Z) is fixed so the result stays the same byte for byte from run to run.

**The prompt** (`packages/core/prompts/ask.md`).
The escalations entry gains the sentence of AC109 and names `escalation_kinds`; the line on a truncated `delivery_facts` adds `escalation_kinds` to what still covers every delivery.
The tool's description in `tools.ts` stays as it is, so the requests change only in their `system` text.

**Earlier acceptance files it changes**, both by the test agent, for AC110:

- `acceptance/fixtures/counted-facts-before.json`: the old result with `escalation_kinds` added just after `longest_wait`, so AC83's first test still holds the rest byte for byte.
- `acceptance/fixtures/recorded-before.json`: the hashes of the `ask` cases' requests and their results' `promptHash`, from the new `ask.md`; the retro cases' entries stay as they are.

This follows `AGENT-APPS.md`: the tool still only reads, is still capped, and every id it returns is still checked.
No manifest, lock file, CI, lint, type or coverage setting changes; `docs/ARCHITECTURE.md` already says the counts come from code, so it does not change, and nothing here is hard to reverse, so there is no ADR.

**Test seams:**

- `factsFor(log)` and `askFacts(log, env, input)` in `acceptance/counted-support.ts`, which run `runCli(["ask", question, "--log", log], deps)` with a replayed call of `delivery_facts` and read its `tool_result` text, for AC108 and AC110.
- `runCli(["prepare", dataSet, out], deps)` and each request's `system` text, for AC109; the entry runs from the quoted question to the next one, as for AC68.
- `runRecordings()` in `acceptance/recorded-support.ts`, for AC110.

## Out of scope

- The friction notes question.
- Counting the owner's answers by kind: each escalation's `answer` is already in its entry, and there are 6 of them.
- Any change to the retro, the prepared file's shape, the questions or the site.
- What a live model writes: you check that with one `flight prepare` run on the preview before you accept.

## Assumptions

- The friction notes question does not fit a small change, so it is left out. Nothing in it is a count the code works out; what the model works out itself is which change each note falls after, and giving it that from code needs the notes' text in a new result, so a decision on filtering it on the live log (ADR 0009 filters notes only in the retro), and more than the 3 criteria a small change allows.
- Your figure of 6 escalations, 2 of each kind, is from the data set you prepared from today; the copy of `data/events.jsonl` in `flight-recorder-site` on this Mac holds 4 (2 `review rounds`, 1 `rules`, 1 `frozen tests`), so it is an older export. The criteria do not depend on either.
- A kind with no escalation is left out of `escalation_kinds`, rather than listed with 0, so the result holds only what the log shows.
- `AGENT-APPS.md` asks for an eval run on a prompt change; there is no `make eval` yet, so your `flight prepare` run stands in for it, as in counted-answers.

## Later

- The friction notes question, as a change of its own: each note with the change it falls after, worked out by the retro's `ownerOf()` rule and filtered as the retro filters it, so the model no longer matches notes to changes from `list_deliveries`.
- An eval case for the escalations question, scored against `escalation_kinds`.
