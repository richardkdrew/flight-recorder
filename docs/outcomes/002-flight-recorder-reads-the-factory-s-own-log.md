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
| 2 | New | On a log of factory events, an answer and the retro count each outcome's build attempts from its builder runs, its reviews and their findings, its stops and who allowed them, and the decisions the Owner and the Chief took, each with the ids of the events it counts | Verified by `acceptance/002-factory-facts.test.ts` (frozen at b7ccda1, passing in CI at f7951df, merged in #49) and `acceptance/002-factory-retro.test.ts` (frozen at 12d4916, passing in CI at 76dff84, merged in #50) |
| 3 | New | `flight propose` opens its confirmed proposal on the factory's repository, `richardkdrew/agentic-software-factory-v3` | Verified by `acceptance/002-factory-propose.test.ts`, frozen at 12d4916 and passing in CI at 76dff84; merged in #50 |
| 4 | New | In a log that holds factory events, events the factory's catalogue no longer writes, and orc's events, are left out of every count, so such a log gives the same counts as one without them | Verified by `acceptance/002-factory-only-its-types.test.ts` (frozen at b7ccda1, passing in CI at f7951df, merged in #49) and `acceptance/002-factory-retro.test.ts` (frozen at 12d4916, passing in CI at 76dff84, merged in #50) |
| 5 | Must still hold | `flight export`, `flight prepare` and the published data set are unchanged, and the site shows what it shows today | Verified for this repository by `acceptance/002-orc-unchanged.test.ts` (prepare and export byte for byte, and every prompt in the packed core; frozen at b7ccda1, merged in #49), `acceptance/002-default-log.test.ts` (export's default log; merged in #45) and the earlier frozen export and prepare tests, all passing in CI at 76dff84. The site is in its own repository and was not changed; the prepared file it shows is unchanged |
| 6 | New | On a factory log, a delivery is one project's outcome: two projects' outcomes of the same name, such as `001-x`, are two deliveries in every answer and in the retro | Verified by `acceptance/002-factory-deliveries.test.ts` (frozen at b7ccda1, passing in CI at f7951df, merged in #49) and `acceptance/002-factory-retro.test.ts` (frozen at 12d4916, passing in CI at 76dff84, merged in #50) |
| 7 | New | On a factory log, `flight retro` and `flight propose` cover the last 5 outcomes the Owner made Complete, or those made Complete since `--since`, each with all of its tasks' events | Verified by `acceptance/002-factory-retro.test.ts` and `acceptance/002-factory-propose.test.ts`, frozen at 12d4916 and passing in CI at 76dff84; merged in #50 |
| 8 | Must still hold | On a log that holds only orc's events, such as one `flight seed` writes, `flight ask`, `flight retro` and `flight propose` give what they give today | Verified by `acceptance/002-orc-log-unchanged.test.ts` (frozen at 5b57a32, merged in #45), `acceptance/002-orc-unchanged.test.ts` (frozen at b7ccda1, merged in #49) and `acceptance/002-orc-retro-unchanged.test.ts` and `acceptance/002-factory-propose.test.ts` (frozen at 12d4916, merged in #50), all passing in CI at 76dff84, with the earlier frozen tests |
| 9 | New | On a factory log, every text value in an event's data, except the fields the factory's catalogue names as safe (ids, commits, numbers and fixed values), has its paths and email addresses replaced, including a text field the catalogue does not know yet, as a friction note's are today, in what `flight retro` prints, in what it sends the model and in what a proposal receives | Verified by `acceptance/002-factory-free-text.test.ts`, with a field the catalogue does not know in `acceptance/fixtures/unknown-text.ts`, frozen at 36a98db, passing in CI at 4cc6362, merged in #52 |
| 10 | Must still hold | `flight ask`'s requests and tool results, on both logs, and `flight retro` and `flight propose` on orc's log, are what they are before criterion 9's change | Verified by `acceptance/002-free-text-unchanged.test.ts` against `acceptance/fixtures/free-text-before.json`, frozen at 36a98db, passing in CI at 4cc6362, merged in #52, with the earlier frozen tests |

## Tasks

- [x] #44 With no --log, ask, retro and propose read the factory's log (criteria 002.1, 002.5, 002.8)
- [x] #46 flight ask counts a factory log through the factory's catalogue (criteria 002.2, 002.4, 002.5, 002.6, 002.8)
- [x] #47 flight retro and flight propose on a factory log (criteria 002.2, 002.3, 002.4, 002.5, 002.6, 002.7, 002.8)
- [x] #51 A retro of the factory's log filters every free-text field (criteria 002.9, 002.10)

## Key decisions

- The Chief manages this outcome, from a session the Owner starts with `factory`, as the first it manages: it plans the tasks and sends each to the workers who build, test and review it, doing only small fixes itself.
- By default, only the factory's log is read: orc's history stays in the published data set and is read only through `--log`, and no command reads both logs at once.
- The core keeps orc's catalogue beside the factory's and uses the factory's for any log that holds a factory event, orc's otherwise: flight prepare and the published data set need orc's counts anyway, and the frozen tests, flight seed and the README's first steps keep working.
- On a factory log a delivery is a project and an outcome together, since outcomes are numbered per project and two projects can each have a 001.
- On a factory log the retro covers outcomes the Owner made Complete, since a delivery is an outcome and Complete is the Owner's acceptance.
- orc's catalogue is deprecated: kept only to read history, with no new features, and removed once the site's data set is exported from the factory's log, in a later outcome.
