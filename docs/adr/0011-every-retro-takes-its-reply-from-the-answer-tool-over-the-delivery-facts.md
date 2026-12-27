# 0011: Every retro takes its reply from the `answer` tool, over each change's delivery facts, and is asked once more when its reply fails

Status: accepted
Decided by: Richard Drew
Date: 2026-12-12
Supersedes: the part of 0004 that says the retro's request offers no tools, and the part of 0010 that says `flight retro` and `flight propose` still offer none

## Context

Every retro run so far has broken the prompt's rules against counting and against "every", "all" or "most": one said a change was sent back four times when it was five, and another said every change ended with a passing code review when one did not (issues #31 and #12).
The model received each change's events and counted them itself.
`delivery_facts` already gives each delivery's counts and waits with their event ids, from the code that builds the retro's change sections, and the answers stopped miscounting once they used it.
`flight prepare`'s retro takes its reply from an `answer` tool and is run once more when the reply is withheld or not in the expected form (ADR 0010), after text replies held a draft and a second JSON object; `flight retro` and `flight propose` still read text and fail on the first slip (issue #28).

## Decision

- The retro's data gives each covered change a `facts` entry: what `deliveryFacts()` gives `delivery_facts` for that delivery, from the same events.
  The prompt tells the model to take each number, and each "every", "all" or "most", from those facts.
- Every retro, in `flight retro`, `flight propose` and `flight prepare`, offers one tool, `answer`, whose input is the retro's reply, without `tool_choice`; its first call is the reply, and a message with no call is still read as JSON text.
- A retro whose reply is withheld or not in the expected form is run once more, with the same request and every check, in the core, so the three commands cannot differ; the timeout, a failed call, Ctrl-C and the data cap are not retried.
- The proposal's own call is unchanged: no tools, no retry.

## Alternatives

- **Check the model's numbers and "every" claims against the facts in code:** it would need to parse free text for numbers and quantifiers, which is guesswork; the facts in the data, and the citations the code already checks, are the lighter fix.
- **Send totals across the covered changes as well:** not asked for, and "every" and "most" are about changes, which each change's entry shows.
- **Keep text replies for `flight retro` and `flight propose`:** the same slip that failed `flight prepare`'s runs would keep failing them.
- **Force the tool with `tool_choice`:** the live model rejects it (owner's run, 2026-12-07).

## Consequences

- The retro and the answers count from one definition, so the retro's model need not count.
- Each retro's request is larger by its changes' facts, about 15 KB for the export's 5 covered changes, and the facts count toward the 200 KB data cap.
- A retro whose first reply fails costs a second call; `flight retro` prints both calls' record lines.
- The model can still write a wrong number or claim in its text: the prompt asks it not to, and only the citations are checked.

## What enforces it

The acceptance tests of `docs/specs/retro-facts.md`: AC75 that each change's `facts` equals `delivery_facts`' entry, AC76 the prompt's sentence, AC78 the one tool and no `tool_choice`, AC79 and AC80 the one retry, and AC81 that `flight prepare` still tries the retro at most twice.
The owner, at review of each prepared retro.
