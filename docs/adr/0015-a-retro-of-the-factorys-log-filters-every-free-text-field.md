# 0015: A retro of the factory's log filters every free-text field as it reads it

Status: proposed
Date: 2026-12-28
Supersedes: the part of 0009 that limits the filter to friction notes, as the log's only free text

## Context

ADR 0009 has the retro pass each friction note through `removePrivateDetail()` once, as it reads the note, because friction notes were orc's only free text.
The factory's catalogue has more: a friction note's `title` and `issue`, and the `reason` on every `factory.decision.made.v2` and `factory.task.merged.v2`, which are the Owner's and the Chief's own words.
Those reasons name files and folders, so a retro of the factory's log sends them to the model, prints them and hands them to a proposal as the log holds them.

## Decision

- On the factory's log, the retro passes every free-text field of the factory's catalogue through `removePrivateDetail(text, [])` once, where it reads the event from the log, before anything else uses it, as ADR 0009 does for a friction note.
  Today those are the friction note's `title` and `issue`, and the `reason` on decisions and merges; `factory.task.stopped.v1`'s `reason` is one of a fixed set of values and is filtered too, so a change to that field cannot slip through.
- The factory's catalogue names its free-text fields, so the filter and the catalogue cannot drift apart.
- What the retro prints, the `<retro>` data it sends the model and the events a proposal receives all hold the filtered text, as ADR 0009 has it.
- `flight ask` is unchanged: its tools still return events as the log holds them.
- orc's catalogue is unchanged: a retro of orc's log still filters only the friction note, as ADR 0009 has it.

## Alternatives

- **Filter `flight ask`'s tools too:** it would change what every question sends and returns, on both logs; the Owner chose to leave `flight ask` as it is.
- **Filter only the reasons:** a field the factory adds later would reach the model unfiltered until someone noticed.

## Consequences

- A new free-text field in the factory's catalogue is filtered once the catalogue names it; issue #48 asks for a test that fails when the catalogue gains a text field the filter does not cover.
- `flight ask` can still send a reason's paths or addresses to the model provider.
- The export of the factory's log (issue #48) can take its list of free-text fields from the same catalogue.

## What enforces it

The acceptance tests of outcome 002's criteria 9 and 10.
