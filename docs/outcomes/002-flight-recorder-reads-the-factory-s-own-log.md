# 002: Flight Recorder reads the factory's own log

**Status:** In progress  
**Blockers:** None

## Goal

`flight ask`, `flight retro` and `flight propose` answer from the factory's event log, so the Owner can ask about the work the factory does now, and the retro and its proposals are about the factory that exists.
Today they read only orc's log and orc's event types, which no longer grow, and `flight propose` opens its issue on orc's repository.
The factory's log is at `$XDG_STATE_HOME/factory/events.db`, its event types are listed in the factory's `docs/events.md`, and its deliveries are outcomes, each with its tasks.
Not doing: the published data set and the site, which keep showing orc's history; `flight export` and `flight prepare`; reading both logs at once; and the Owner's verdicts and releases, which the factory does not record yet.

## Acceptance criteria

| # | Kind | Criterion | Evidence |
|---|---|---|---|
| 1 | New | With no `--log`, `flight ask`, `flight retro` and `flight propose` read `$XDG_STATE_HOME/factory/events.db`, or `~/.local/state/factory/events.db` when that is not set, and their usage text says so | Verified by `acceptance/002-default-log.test.ts`, frozen at 5b57a32 and passing in CI at b7dfc5d; merged in #45 |
| 2 | New | On a log of factory events, an answer and the retro count each outcome's build attempts from its builder runs, its reviews and their findings, its stops and who allowed them, and the decisions the Owner and the Chief took, each with the ids of the events it counts | Not yet verified |
| 3 | New | `flight propose` opens its confirmed proposal on the factory's repository, `richardkdrew/agentic-software-factory-v3` | Not yet verified |
| 4 | New | In a log that holds factory events, events the factory's catalogue no longer writes, and orc's events, are left out of every count, so such a log gives the same counts as one without them | Not yet verified |
| 5 | Must still hold | `flight export`, `flight prepare` and the published data set are unchanged, and the site shows what it shows today | Not yet verified |
| 6 | New | On a factory log, a delivery is one project's outcome: two projects' outcomes of the same name, such as `001-x`, are two deliveries in every answer and in the retro | Not yet verified |
| 7 | New | On a factory log, `flight retro` and `flight propose` cover the last 5 outcomes the Owner made Complete, or those made Complete since `--since`, each with all of its tasks' events | Not yet verified |
| 8 | Must still hold | On a log that holds only orc's events, such as one `flight seed` writes, `flight ask`, `flight retro` and `flight propose` give what they give today | Not yet verified |

## Tasks

- [x] #44 With no --log, ask, retro and propose read the factory's log (criteria 002.1, 002.5, 002.8)
- [ ] #46 flight ask counts a factory log through the factory's catalogue (criteria 002.2, 002.4, 002.5, 002.6, 002.8)
- [ ] #47 flight retro and flight propose on a factory log, after #46 (criteria 002.2, 002.3, 002.4, 002.5, 002.6, 002.7, 002.8)
- [ ] #46 flight ask counts a factory log through the factory's catalogue (criteria 002.2, 002.4, 002.5, 002.6, 002.8)
- [ ] #47 flight retro and flight propose on a factory log (criteria 002.2, 002.3, 002.4, 002.5, 002.6, 002.7, 002.8)

## Key decisions

- The Chief manages this outcome, from a session the Owner starts with `factory`, as the first it manages: it plans the tasks and sends each to the workers who build, test and review it, doing only small fixes itself.
- By default, only the factory's log is read: orc's history stays in the published data set and is read only through `--log`, and no command reads both logs at once.
- The core keeps orc's catalogue beside the factory's and uses the factory's for any log that holds a factory event, orc's otherwise: flight prepare and the published data set need orc's counts anyway, and the frozen tests, flight seed and the README's first steps keep working.
- On a factory log a delivery is a project and an outcome together, since outcomes are numbered per project and two projects can each have a 001.
- On a factory log the retro covers outcomes the Owner made Complete, since a delivery is an outcome and Complete is the Owner's acceptance.
- orc's catalogue is deprecated: kept only to read history, with no new features, and removed once the site's data set is exported from the factory's log, in a later outcome.
