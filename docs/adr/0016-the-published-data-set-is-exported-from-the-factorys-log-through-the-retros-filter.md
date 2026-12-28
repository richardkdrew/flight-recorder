# 0016: The published data set is exported from the factory's log, through the retro's filter and the catalogue's safe fields

Status: accepted
Decided by: Richard Drew
Date: 2026-12-28
Supersedes: the parts of 0008 that assume orc's log: which events are exported, which fields are filtered and how an event finds its pull request; and, of 0013, the consequence that `flight export` and `flight prepare` read only orc's history, and the sentence that orc's catalogue is removed once the site's data set is exported from the factory's log

## Context

ADR 0008 exports Flight Recorder's own events from orc's log: orc names a project by its folder's path, its only free text is a friction note's `note`, and its log holds no pull request numbers, so the export finds each change's pull request by its branch with `gh pr list`.
The factory's log is shaped differently.
It names a project by its folder's name, and records each task's pull request in the `pr` of its `factory.task.pushed.v2` and `factory.task.merged.v2` events.
Its free text is wherever a person writes their own words: a friction note's `title`, and the `reason` on decisions and merges, which name files and folders.
ADR 0015 already filters every text value of a factory event but the fields the factory's catalogue names as safe, where the retro reads it.
A friction note's `issue` is the address of an issue in the factory's repository, which is private; filtered with the log's project names, the address would break, since the repository's name is one of them.
The site's stories come from orc's history, so whether the site keeps it beside the factory's is for the site's own outcome to settle, and orc's catalogue cannot be removed before then.

## Decision

`flight export <file>` reads the factory's log by default, and orc's only through `--log`; a log is read through the catalogue `chooseCatalogue()` picks for it (ADR 0013), and orc's log is exported as ADR 0008 has it.
On the factory's log:

- It writes every event of the project `flight-recorder` whose type the factory's catalogue writes, in the log's order, in the published data set's format, with `project` `flight-recorder` and `change` and `delivery` as the log holds them.
  An eval's events, other projects' and the types the catalogue does not write, retired ones included, are never exported.
- Every text value in an event's `data`, at any depth, but the fields the catalogue names as safe, passes through `removePrivateDetail()` with the last segment of every other project in the log, so paths, email addresses and other projects' names become `[path]`, `[email address]` and `[project]`.
  A text field the catalogue does not know yet is filtered too.
- The filter is the retro's own, moved where both can import it, and the safe fields are the catalogue's one list: the export copies neither.
  The retro passes it no project names, as ADR 0009 and 0015 have it, since its deliveries are named by project anyway; that is the only difference between the two.
- The catalogue also names the fields that are never published, which today is only a friction note's `issue`; the export leaves those out of `data`.
- `pull_request` is the address on `richardkdrew/flight-recorder` of the pull request the log names in the `pr` of the event's task's `factory.task.pushed.v2` and `factory.task.merged.v2` events, found from the log alone, without `gh`.
  It is null for an event with no task, and for a task that names no pull request, or more than one.

`flight prepare` reads a data set through the catalogue `chooseCatalogue()` picks for it, with that catalogue's prompts (ADR 0014), and writes a file of the shape ADR 0010 gives, whose `prompts` hold the hashes of the prompts it used.

orc's catalogue stays until a later outcome removes it, and that outcome is planned only once the site's outcome has settled whether the site keeps orc's history.

## Alternatives

- **Pull requests from `gh pr list`, by branch, as on orc's log:** the factory names the pull request in the log, so `gh` would add a network call and a login for an answer the log already holds.
- **A filter of the export's own, or its own list of the factory's free-text fields:** two lists drift apart, and a field added to one is unfiltered in the other.
- **Publishing the `issue` address filtered:** it would read `.../richardkdrew/[project]/issues/12`, a broken link.
- **Naming `issue` as safe and publishing it whole:** a link no visitor can open, into a private repository.
- **Removing orc's catalogue in this change:** about 100 of the 123 frozen acceptance test files rest on orc-shaped fixtures, and the site's live questions still run the core over orc's data set.

## Consequences

- Exporting the factory's log needs no `gh` and no network; exporting orc's log still needs both.
- What is published, printed and sent the model passes one filter with one list of safe fields, so a test that pins the list guards all three.
- Naming a field as safe or unpublished is a change to the factory's catalogue, which the frozen tests catch.
- The published data set from the factory's log has no `cost_usd`, which the factory's log does not record, and no friction note recorded before the factory filed notes under their project.
- The site reads only orc's types today, so it shows nothing new until its own outcome moves it to the factory's data set.

## What enforces it

The acceptance tests of outcome 003's criteria.
