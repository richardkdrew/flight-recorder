# 001: A plain error for an output path that cannot be checked

**Status:** Verifying  
**Blockers:** None

## Goal

`flight prepare` and `flight export` end with a plain error, never an uncaught exception, when the output path they are given cannot be checked, such as a path under a folder that cannot be read or a path that runs through a file (#27).
Both check the output path before writing, to refuse writing over the data set or the event log, and today any error from that check other than a missing file is thrown.
Not doing: any other change to how either command writes, reads the log or calls the model.

## Acceptance criteria

| # | Kind | Criterion | Evidence |
|---|---|---|---|
| 1 | New | `flight export <file>`, where `<file>` is under a folder that cannot be read, or runs through a file such as `notes.txt/out.json`, prints one line on stderr that starts `flight: ` and names `<file>`, exits 1, and creates no file | Verified by `acceptance/001-output-path.test.ts`, frozen at 425f3d6 and passing in CI at 53ce34d; merged in #43 |
| 2 | New | `flight prepare <file>`, with `<file>` as in criterion 1, prints one line on stderr that starts `flight: ` and names `<file>`, exits 1, creates no file, and sends no request to the model | Verified by `acceptance/001-output-path.test.ts`, frozen at 425f3d6 and passing in CI at 53ce34d; merged in #43 |
| 3 | Must still hold | `flight export` given the event log or its `-wal`, `-shm` or `-journal` file, and `flight prepare` given its data set, still refuse with the line they print today, exit 1, and leave the file unchanged | Verified by `acceptance/001-output-path.test.ts`, frozen at 425f3d6 and passing in CI at 53ce34d; merged in #43 |

## Tasks

- [x] #27 The same-file check crashes on an output path it cannot stat (criteria 001.1, 001.2, 001.3)

## Key decisions

- This is also the factory's proving run: the first real change through the tester, the freeze, the builder, the other vendor's review and the merge, so it takes the full loop though a fix this small would normally need only a builder and a review.
