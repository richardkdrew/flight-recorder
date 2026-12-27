# 0013: The core reads the factory's log through a second catalogue, chosen by the log

Status: accepted
Decided by: Richard Drew
Date: 2026-12-27

## Context

Flight Recorder was built to read orc's log, `$XDG_STATE_HOME/orc/events.db`, and every count in the core knows orc's event types: an `engineering` agent run is a build attempt, an `orc.run.escalated.v1` is a stop, an `orc.owner.decided.v1` of `accepted` ends a delivery.
orc's log no longer grows.
The factory that builds Flight Recorder now writes its own log, `$XDG_STATE_HOME/factory/events.db`, with its own catalogue of event types, listed in the factory's `docs/events.md`.
In it a delivery is an outcome, named such as `001-a-plain-error`, with its tasks as changes; outcomes are numbered per project, so two projects can each have a `001`.
Its stops are named by `factory.task.stopped.v1`, the decisions of the Owner and the Chief by `factory.decision.made.v2`, and the Owner accepts an outcome by making it Complete.
`flight prepare` and the site still read the published data set, which is orc's history, so the core must go on counting orc's events (outcome 002, criterion 5).
61 frozen acceptance tests, the synthetic data set, `flight seed` and the README's first steps run `flight ask`, `flight retro` and `flight propose` over orc's events.

## Decision

- The core holds two catalogues, orc's and the factory's.
  Each is the one place that says, for its log, which events are build attempts, reviews, stops, decisions and acceptances, how a delivery is named, and which repository a proposal is opened on.
  `delivery-events.ts` stays the one place counts are made; it asks the catalogue in force, and nothing else in the core names an event type.
- orc's catalogue is deprecated: it is kept only to read orc's history, such as the published data set and the logs `flight seed` writes, and gets no new features; a new count, field or tool is built for the factory's catalogue alone.
  It is removed once the site's data set is exported from the factory's log, which is a later outcome.
- The log chooses the catalogue: a log that holds any event whose type starts `factory.` is read with the factory's, any other log with orc's.
  The core decides once per command, with one fixed query, before any tool runs or any request is sent.
- The factory's catalogue counts only the types `docs/events.md` lists as written.
  The types it lists as no longer written, and orc's types, count for nothing, so a factory log that holds them gives the same counts as one without.
- On a factory log a delivery is a project and an outcome together, named `<project>/<outcome>`, the project as the last segment of its value, such as `flight-recorder/001-a-plain-error`.
  That name is what the tools return, what the retro prints, and what an answer may cite.
  An eval's events, whose project starts `eval:`, belong to no delivery.
- On a factory log the retro covers the outcomes the Owner made Complete: the latest `factory.outcome.status_changed.v1` of `complete` by `owner` for each delivery.
- With no `--log`, the CLI reads the factory's log.
  A proposal is opened on the repository the catalogue names: `richardkdrew/agentic-software-factory-v3` for a factory log, `richardkdrew/agentic-orc-factory` for orc's.

## Alternatives

- **Only the factory's catalogue, for every command but `flight prepare`:** about 60 frozen acceptance tests rewritten or deleted, and a factory-shaped synthetic data set and README, for history no one asks the CLI about; the core would still keep orc's catalogue for `flight prepare`.
- **A `--catalogue` option:** the Owner would have to say what the log already shows, and a wrong choice gives empty counts instead of an error.
- **A catalogue per event, so one log can mix both:** no log mixes them, since orc and the factory write separate files, and a mixed delivery would need rules for counting across two catalogues.
- **Delivery named by the outcome alone:** two projects' `001` outcomes would merge into one delivery.
- **The retro over merged tasks:** data sooner, but a task is not a delivery, and the Chief merging a task is not the Owner's acceptance.

## Consequences

- A new event type in the factory's catalogue is read only once this catalogue learns it; until then it counts for nothing, as a retired type does.
- The model's prompts name each catalogue's values, so `ask.md` and `retro.md` say which apply to which log.
- A factory delivery's name is not a 32-character hex id, so the tools' delivery inputs and the citation check accept both forms.
- The published data set, `flight export` and `flight prepare` are unchanged; they read orc's history with orc's catalogue.
- A log with no events at all is read with orc's catalogue, which finds nothing in it, as today.
- Until orc's catalogue is removed, a feature that only the factory's catalogue has does not reach `flight prepare`, the site or a log `flight seed` writes.
- Removing it retires the frozen tests, the synthetic data set and the README's first steps that run on orc's events, so that later outcome replaces them with factory-shaped ones.

## What enforces it

The acceptance tests of outcome 002, `docs/outcomes/002-flight-recorder-reads-the-factory-s-own-log.md`, and the frozen tests of earlier changes, which still run on orc's events.
