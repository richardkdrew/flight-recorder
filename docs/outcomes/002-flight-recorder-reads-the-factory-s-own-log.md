# 002: Flight Recorder reads the factory's own log

**Status:** Proposed  
**Blockers:** None

## Goal

`flight ask`, `flight retro` and `flight propose` answer from the factory's event log, so the Owner can ask about the work the factory does now, and the retro and its proposals are about the factory that exists.
Today they read only orc's log and orc's event types, which no longer grow, and `flight propose` opens its issue on orc's repository.
The factory's log is at `$XDG_STATE_HOME/factory/events.db`, its event types are listed in the factory's `docs/events.md`, and its deliveries are outcomes, each with its tasks.
Not doing: the published data set and the site, which keep showing orc's history; `flight export` and `flight prepare`; reading both logs at once; and the Owner's verdicts and releases, which the factory does not record yet.

## Acceptance criteria

| # | Kind | Criterion | Evidence |
|---|---|---|---|
| 1 | New | With no `--log`, `flight ask`, `flight retro` and `flight propose` read `$XDG_STATE_HOME/factory/events.db`, or `~/.local/state/factory/events.db` when that is not set, and their usage text says so | Not yet verified |
| 2 | New | On a log of factory events, an answer and the retro count each outcome's build attempts from its builder runs, its reviews and their findings, its stops and who allowed them, and the decisions the Owner and the Chief took, each with the ids of the events it counts | Not yet verified |
| 3 | New | `flight propose` opens its confirmed proposal on the factory's repository, `richardkdrew/agentic-software-factory-v3` | Not yet verified |
| 4 | New | Events the factory's catalogue no longer writes, and orc's events, are left out of every count, so a log that holds them gives the same counts as one without | Not yet verified |
| 5 | Must still hold | `flight export`, `flight prepare` and the published data set are unchanged, and the site shows what it shows today | Not yet verified |

## Tasks

- [ ] Task (issue, pull requests)

## Key decisions

- The Chief manages this outcome, from a session the Owner starts with `factory`, as the first it manages: it plans the tasks and sends each to the workers who build, test and review it, doing only small fixes itself.
- Only the factory's log is read: orc's history stays in the published data set, and reading two logs with two catalogues would double what the counts must know for history that no longer grows.
