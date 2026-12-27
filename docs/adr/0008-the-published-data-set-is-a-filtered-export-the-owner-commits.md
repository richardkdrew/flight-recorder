# 0008: The published data set is a filtered export of Flight Recorder's own events, linked to its pull requests, that the owner commits

Status: accepted
Decided by: Richard Drew
Date: 2026-12-01

## Context

The site and this repository may hold only a published data set, never the live log (`docs/ARCHITECTURE.md`, "Private stays private"), and anything Flight Recorder publishes must first pass a filter in code for paths and personal details.
Until now that data set has been synthetic.
The owner wants Flight Recorder's own deliveries published instead: only its events, the project by name rather than path, private detail in friction notes removed by the filter `flight propose` uses, and each event linked to the pull request it came from, so a visitor can go from an event to the spec, findings and decisions behind it.
The log names each project by its full folder path on the owner's Mac, and friction notes are free text that can hold paths, addresses and other projects' names.
The log holds no pull request numbers; the factory names each change's branch `<kind>/<change>` and opens its pull request at the branch's first push.
Each agent event holds token counts and `cost_usd`; `cost_usd` is the harness's estimate of the run at API prices, not money spent, since the factory runs on subscriptions.
Once the site reads the published format, changing it means changing the site too.

## Decision

`flight export <file>` writes the published data set; it never commits, and the owner reads the file and commits it.

- It holds every event whose project's last path segment is `flight-recorder`, and no other, in the log's order, in the format of `data/synthetic/events.jsonl` with one more key, `pull_request`.
- `project` is `flight-recorder`, never a path.
- `data` is published whole, but for the friction note's filter: an agent event keeps its `input_tokens`, `cached_tokens`, `output_tokens` and `cost_usd` as the log holds them.
- In each friction note, paths, email addresses and the last segment of every other project in the log are replaced by `[path]`, `[email address]` and `[project]`, using the same patterns as the proposal's check (ADR 0007), which now live in `packages/core/src/private-detail.ts` and serve both.
- `pull_request` is the address of the pull request on `richardkdrew/flight-recorder` whose head branch, after its first `/`, is the event's change, found with one `gh pr list` through the owner's login; an event with no delivery takes the change it falls under by the retro's rule; it is null when none or more than one matches.
- The synthetic data set stays, for the tests and for trying Flight Recorder without a factory.

## Alternatives

- **The factory's own path filter, as `docs/ARCHITECTURE.md` first said:** the owner chose the filter `flight propose` uses; it lives in Flight Recorder, so the export needs nothing from the factory's code.
- **Dropping a friction note that holds private detail:** the notes are what the site's stories rest on, and a marker keeps the rest of the note readable.
- **Pull request numbers from main's squash commits, `(#n)`:** offline, but it cannot link a change sent back or never merged, and needs the checkout.
- **A separate file mapping changes to pull requests:** a second file to keep in step, which the site would have to join.
- **The export committing the file itself:** the owner reads and approves each export before it is committed.
- **Publishing every project with made-up names:** the owner's other projects are private, and only Flight Recorder's own pull requests are public to link to.

## Consequences

- Publishing is a command the owner runs and a commit the owner makes; nothing reaches the repository or the site unread.
- `flight export` needs `gh` installed and logged in, and the network, though it only reads a public repository.
- Private detail without a shape, such as a person's name, is not removed in code; the owner's reading is the last check.
- The two uses of the filter cannot drift apart, since they share one module; a change to it changes both.
- A change whose branch name was reused gets no link until a later decision says how to tell its pull requests apart.
- Anything that shows `cost_usd` from the published data set, the site above all, must call it an estimate at API prices, not what the factory cost to run.

## What enforces it

The acceptance tests of `docs/specs/curated-export.md`: AC35 and AC36 for what is exported, `data` kept whole and the project's name, AC37 for the filter with a case of each kind, AC38 for the links, AC40 and AC42 that a failure writes nothing and that the log is only read, and AC44 that the proposal's check still behaves as ADR 0007 says.
The owner, at review of each export's `git diff`.
