# 003: The site's data set comes from the factory's log

**Status:** Verifying  
**Blockers:** None

## Goal

`flight export` writes the published data set from the factory's log, and `flight prepare` answers over it, so the site can show the factory that exists instead of orc's history, which no longer grows.
Once the site's data set comes from the factory's log, orc's catalogue can be removed (ADR 0013).
What the export publishes passes the same filter, and the same list of safe fields, as what the retro prints and sends the model and a proposal receives (ADR 0015).
Not doing: the site's own changes, in `richardkdrew/flight-recorder-site`, which reads only orc's types today and gets an outcome of its own after this one; removing orc's catalogue, its prompts, the synthetic data set, the frozen tests and the README's first steps that rest on them, which waits until the site's outcome settles whether the site keeps orc's history; `flight ask`'s tools, which ADR 0015 leaves as they are; and the 8 friction notes the factory recorded before it filed notes under their project.

## Acceptance criteria

| # | Kind | Criterion | Evidence |
|---|---|---|---|
| 1 | New | With no `--log`, `flight export <file>` reads `$XDG_STATE_HOME/factory/events.db`, or `~/.local/state/factory/events.db` when that is not set, and writes every event of the project `flight-recorder` whose type the factory's catalogue writes, in the log's order, with `project` `flight-recorder` and `change` and `delivery` as the log holds them; no event of another project, of an eval or of a type the catalogue does not write is written, and the usage text and README say which log it reads | Verified by `acceptance/003-export-factory-log.test.ts`, frozen at efe5ca8, passing in CI at 866baac and on main at 16b8de0, merged in #55 |
| 2 | New | In what `flight export` writes from a factory log, every text value in an event's data, at any depth, except the fields the factory's catalogue names as safe, has its paths, email addresses and the name of every other project in the log replaced by `[path]`, `[email address]` and `[project]`, including a text field the catalogue does not know yet; numbers, `true` and `false` and the safe fields are as the log holds them; a friction note's `issue`, an address in the factory's private repository, is left out | Verified by `acceptance/003-export-filter.test.ts`, frozen at efe5ca8, passing in CI at 866baac and on main at 16b8de0, merged in #55 |
| 3 | New | For the same factory event, the data `flight retro` sends the model and the data `flight export` writes hold the same filtered text, except for other projects' names, which only the export replaces: the export calls the retro's filter and reads the catalogue's one list of safe fields, rather than copies of them | Verified by `acceptance/003-export-filter.test.ts`, frozen at efe5ca8, passing in CI at 866baac and on main at 16b8de0, merged in #55; that the export calls the retro's `filterText()` and the catalogue's `safeFields`, not copies, was checked in the code at 866baac, since a test cannot tell a copy apart |
| 4 | New | Naming one more field as safe in the factory's catalogue, adding a type with safe fields, or naming one fewer field as never published, fails the acceptance tests, for the export and for the retro alike, so no text field is published, printed or sent the model unfiltered without a change to the frozen tests | Verified by `acceptance/003-safe-fields.test.ts`, frozen at efe5ca8, passing in CI at 866baac and on main at 16b8de0, merged in #55 |
| 5 | New | On a factory log, each exported event's `pull_request` is the address on `richardkdrew/flight-recorder` of the pull request the log names for its task, from the `pr` of the task's `factory.task.pushed.v2` and `factory.task.merged.v2` events, without running `gh`; it is null for an event with no task, and for a task the log names no pull request for, or more than one | Verified by `acceptance/003-pull-requests.test.ts`, frozen at efe5ca8, passing in CI at 866baac and on main at 16b8de0, merged in #55 |
| 6 | New | `flight prepare` on a data set that `flight export` writes from a factory log answers the suggested questions and runs the retro through the factory's catalogue and prompts, and writes a file of the shape it writes today, whose `prompts` hold the hashes of the factory's ask and retro prompts | Verified by `acceptance/003-prepare-factory.test.ts`, frozen at efe5ca8, passing in CI at 866baac and on main at 16b8de0, merged in #55 |
| 7 | Must still hold | `flight export --log <file>` on orc's log, and `flight prepare` on the site's data set as it is today, run what they run today, the same `gh` command and the same model requests, and, given the same replies, write byte for byte what they write today | Verified by `acceptance/003-unchanged.test.ts` against `acceptance/fixtures/export-before.json`, frozen at efe5ca8, passing in CI at 866baac and on main at 16b8de0, merged in #55, with outcome 002's frozen tests; the site's own data set is not in this repository, so the test uses one exported from a log of orc's |
| 8 | Must still hold | On either log, `flight export` refuses a `<file>` that is the log or one of its files, writes nothing and leaves nothing beside the file when it fails, and never changes the log | Verified by `acceptance/003-export-refuses.test.ts`, frozen at efe5ca8, passing in CI at 866baac and on main at 16b8de0, merged in #55 |
| 9 | Must still hold | `flight ask`, `flight retro` and `flight propose`, on both logs, give what they give today, criteria 9 and 10 of `002-flight-recorder-reads-the-factory-s-own-log` included | Verified by `acceptance/003-unchanged.test.ts`, frozen at efe5ca8, passing in CI at 866baac and on main at 16b8de0, merged in #55, with outcome 002's frozen tests, criteria 9 and 10 included |

## Tasks

- [x] #53 flight export writes the published data set from the factory's log (criteria 003.1, 003.2, 003.3, 003.4, 003.5, 003.7, 003.8, 003.9)
- [x] #54 flight prepare reads a data set through the catalogue it chooses (criteria 003.6, 003.7, 003.9), closed: done in #53, whose frozen tests covered it

## Key decisions

- The export reads the factory's log by default and orc's only through --log, with orc's catalogue kept until a later outcome removes it.
- The export filters through the retro's own filter and the catalogue's one list of safe fields, never a copy, so one guard test covers what is published, printed and sent the model.
- A friction note's issue is left out of the export: filtered, its address would break, and it points at the factory's private repository.
- On the factory's log, an event's pull request comes from the pr the log records for its task, not from gh.
- The site moves to the factory's data set in its own outcome after this one, which also settles whether it keeps orc's history beside the factory's.
- Removing orc's catalogue is not planned until the site's outcome settles whether the site keeps orc's history, since the site's stories come from it.
- The seven tests of 002-default-log.test.ts that pinned orc's log as the export's default are removed: 003.1's tests in 003-export-factory-log.test.ts replace each, and 003.7 covers orc's log through --log.
