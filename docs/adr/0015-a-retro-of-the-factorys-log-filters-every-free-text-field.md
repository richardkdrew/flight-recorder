# 0015: A retro of the factory's log filters every free-text field as it reads it

Status: accepted
Decided by: Richard Drew
Date: 2026-12-28
Supersedes: the part of 0009 that limits the filter to friction notes, as the log's only free text

## Context

ADR 0009 has the retro pass each friction note through `removePrivateDetail()` once, as it reads the note, because friction notes were orc's only free text.
The factory's catalogue has more: a friction note's `title` and `issue`, and the `reason` on every `factory.decision.made.v2` and `factory.task.merged.v2`, which are the Owner's and the Chief's own words.
Those reasons name files and folders, so a retro of the factory's log sends them to the model, prints them and hands them to a proposal as the log holds them.

## Decision

- On the factory's log, the retro passes every text value in an event's `data` through `removePrivateDetail(text, [])` once, where it reads the event from the log, before anything else uses it, as ADR 0009 does for a friction note, except the fields known to be safe.
- The factory's catalogue names the safe fields, and nothing else: ids, commits and tree hashes, numbers, `true` and `false`, and the fields that hold only fixed values, such as `role`, `outcome`, `verdict`, `decision`, `by`, `status`, a stop's `reason` and `kinds`, and `harness`.
  Every other text value is filtered, at any depth, so a text field the factory adds later is filtered without anyone listing it.
  Today that filters a friction note's `title` and `issue`, and the `reason` on decisions and merges.
- What the retro prints, the `<retro>` data it sends the model and the events a proposal receives all hold the filtered text, as ADR 0009 has it.
- `flight ask` is unchanged: its tools still return events as the log holds them.
- orc's catalogue is unchanged: a retro of orc's log still filters only the friction note, as ADR 0009 has it.

## Alternatives

- **Filter `flight ask`'s tools too:** it would change what every question sends and returns, on both logs; the Owner chose to leave `flight ask` as it is.
- **Filter only the reasons:** a field the factory adds later would reach the model unfiltered until someone noticed.
- **Name the free-text fields and filter those:** the same gap, one step removed: a new free-text field is unfiltered until it is listed.

## Consequences

- A new text field in the factory's catalogue is filtered from the start; making it unfiltered means naming it as safe, which is a change someone reviews.
- A field named safe that comes to hold free text would pass unfiltered, so a field is named safe only when the catalogue fixes its values or its form.
- `flight ask` can still send a reason's paths or addresses to the model provider.
- The export of the factory's log (issue #48) can take its list of free-text fields from the same catalogue.

## What enforces it

The acceptance tests of outcome 002's criteria 9 and 10.
