---
title: Robust timing tests
status: draft
size: full
criteria:
  - id: AC84
    kind: new
    text: "A run that stops at its limit passes its time check even when the test process is paused during the run for longer than the check's upper bound, as a sleeping or busy Mac pauses it: `flight ask` with a 2-second timeout and a model that never replies, with the test process blocked for 35 seconds starting one second into the run, exits 1, prints `stopped: no answer within 2 seconds` on stderr, has `seconds` over 35, and `assertTook(run, { atLeast: 1.8, under: 30 })` does not throw."
  - id: AC85
    kind: new
    text: "The time check fails a run that stops too early: for `flight ask` with a 1-second timeout and a model that never replies, `assertTook(run, { atLeast: 1.8, under: 30 })` throws an `AssertionError` whose message holds `stopped after ` and the run's `seconds` to one decimal place."
  - id: AC86
    kind: new
    text: "The time check fails a run that stops later than its upper bound, as one using the wrong, longer limit would: for `flight ask` with an 8-second timeout and a model that never replies, `assertTook(run, { under: 5.5 })` throws an `AssertionError` whose message holds `stopped after `."
  - id: AC87
    kind: existing
    text: "Each of the eight timing tests checks its run's time only through `assertTook`, with the bounds it had before: `{ atLeast: 115, under: 160 }` in `acceptance/ac5-default-timeout.test.ts`, `acceptance/ac13-default-timeout.test.ts` and `acceptance/ac19-default-timeout.test.ts`; `{ atLeast: 58, under: 100 }` in `acceptance/ac23-gh-timeout.test.ts` and `acceptance/ac40-gh-timeout.test.ts`; and in `acceptance/ac5-limits.test.ts`, `acceptance/ac13-withheld.test.ts` and `acceptance/ac19-withheld.test.ts`, `{ atLeast: 1.8, under: 30 }` for the 2-second timeout test and `{ under: 5.5 }` for the reply that would arrive after 6 seconds. None of the eight files reads a run's `seconds` itself."
  - id: AC88
    kind: existing
    text: "Apart from its import lines and the lines that check a run's time, each of the eight timing test files is line for line as it is at commit `b8c1bb7`: the same tests, names, per-test `timeout` options, runs, and every other assertion (exit code, stderr lines, printed sections, commands run, a file's bytes)."
questions: []
---

# Robust timing tests

## What

The eight acceptance tests that time a run (issue #29) stop failing on a busy or briefly sleeping Mac.
They still fail when the timeout is wrong: a run that stops too early, stops late because it used a longer limit, or never stops.
Each still checks its criterion (AC5, AC13, AC19, AC23, AC40) as its spec words it, with the same bounds as now.

## Approach

**Why they fail now.**
Every runner times `runCli` with `performance.now()` and the tests compare that with an upper bound (`< 160` for 120 seconds).
The code's own timer (`AbortSignal.timeout`) and the test's clock run in the same Node process, so when the Mac sleeps or the process gets no CPU, both are held up together: the timer fires as soon as the process runs again, correctly, but the clock has counted the pause, hence 199, 516 and 1008 seconds.

**The fix: count a pause of the whole process as at most one second, for the upper bound only.**

- A pause can only make a run look longer, never shorter, so the lower bound (`atLeast`) stays on `seconds`, the clock, as now. A run that stops too early still fails, sleep or not.
- The upper bound (`under`) moves to a new `awakeSeconds`: the run's time by `performance.now()`, measured by a heartbeat, an `unref()`ed 100 ms `setInterval` started with the run, where each gap between beats (and from the last beat to the end) counts at most 1 second.
  A sleep or a starved process shows up as one long gap and counts 1 second; ordinary jitter (gaps under a second) counts in full, so on a working machine `awakeSeconds` is the run's real time.
  Since a timer can be late only while the heartbeat is too, a correct run's `awakeSeconds` stays within about a second of its limit however long the pause, and a run on the wrong, longer limit still goes over the bound on any machine that is not paused for most of the run.
- The heartbeat is `unref()`ed so it never keeps the process alive, so a run that would let Node exit early still does, as now.
- A run that never stops is still failed by the test's own `timeout` option, unchanged (AC88). Node runs expired timers in order and drains promises between them, so after a sleep the code's timer fires, and the run ends, before the test's later timeout fires.

**What changes, file by file.**

- `acceptance/support.ts`: a `stopwatch()` that starts the heartbeat and returns `stop(): { seconds, awakeSeconds }`; `Run` gains `awakeSeconds`; `flight()` uses the stopwatch (stopped in `finally`); and a new `assertTook(run: { seconds: number; awakeSeconds: number }, bounds: { atLeast?: number; under: number })`, which throws an `AssertionError` unless `seconds >= atLeast` (when given) and `awakeSeconds < under`. Its message reads `it stopped after <seconds> seconds by the clock (<awakeSeconds> awake), not at least <atLeast> and under <under>`, both to one decimal place.
- `acceptance/propose-support.ts`: `flightWith()` uses the stopwatch, so `ProposeRun` carries `awakeSeconds` through `Run`.
- `acceptance/export-support.ts`: `flightExport()` uses the stopwatch, and `ExportRun` gains `awakeSeconds`.
- The eight timing tests, `acceptance/ac5-default-timeout.test.ts`, `acceptance/ac5-limits.test.ts`, `acceptance/ac13-default-timeout.test.ts`, `acceptance/ac13-withheld.test.ts`, `acceptance/ac19-default-timeout.test.ts`, `acceptance/ac19-withheld.test.ts`, `acceptance/ac23-gh-timeout.test.ts` and `acceptance/ac40-gh-timeout.test.ts`: each `run.seconds` comparison becomes one `assertTook(run, { ... })` line with the same numbers (AC87), and `assertTook` is added to the file's import from `./support.ts`. Nothing else in them changes (AC88).
- New acceptance tests for AC84 to AC88, such as `acceptance/ac84-ac86-time-check.test.ts` and `acceptance/ac87-ac88-timing-tests-unchanged.test.ts`.
- `AGENTS.md`: the note that `ac5-default-timeout` fails after the Mac sleeps no longer holds; replace it with one line on `assertTook` and `awakeSeconds`.
- `docs/ARCHITECTURE.md`: one line under "Tests and evals" (done in this spec).

No production code, dependency, manifest, lock file, CI or lint setting changes; `acceptance/run` stays as it is.

**Standards.**
`TYPESCRIPT.md` section 9 asks tests to control time through an injected clock and never sleep. These tests exist to check the real timeout end to end, as the earlier specs chose, so they keep real time; this change makes that real-time check tolerate pauses rather than replace it with a fake timer, which would need the core and the CLI to take a timer factory, a production change the request does not ask for (see Later).
Waiting for a condition with a timeout is what the tests already do; nothing here adds a sleep, except AC84's deliberate block of the process, which is the condition under test.

**Test seams.**

- `assertTook(run, { atLeast?, under })` from `acceptance/support.ts`: throws `AssertionError` or returns.
- `run.seconds` and `run.awakeSeconds` on what `flight()`, `retro()`, `propose()` and `exportTo()` return.
- `flight(["ask", "<question>", "--log", log], { env, replies: [HANG], limits: { timeoutSeconds: n } })` with `setup()` and `HANG`, as `acceptance/ac5-limits.test.ts` uses them.
- AC84 blocks the test process with `Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 35_000)` from a `setTimeout` of 1,000 ms started just before the run; Node allows `Atomics.wait` on the main thread. Its test needs a `timeout` option of at least 90,000 ms.
- AC87 and AC88 read the eight files as text. AC88 compares them with their text at `b8c1bb7`, copied into the test (with the import and time-check lines left out), since CI's shallow checkout has no history to read; a line that checks a run's time is one that reads `.seconds` or `.awakeSeconds` or calls `assertTook`.

## Out of scope

- The timeout code itself (`AbortSignal.timeout` in `ask.ts`, `retro.ts`, `propose.ts`, and `GH_TIMEOUT_SECONDS` in `cli.ts`): the request says it is right.
- The other acceptance tests, including `acceptance/prepare-support.ts`'s own timing, which no test compares with a bound.
- Making the acceptance run shorter than its two minutes.
- Unit tests in `apps/cli/tests`.

## Assumptions

- The cause is a pause of the whole test process, in which the code's timer and the test's clock stop together; this matches `AGENTS.md`'s note that `caffeinate -i` does not stop the Mac's maintenance sleep. I could not reproduce the 199, 516 or 1008 seconds, since I may not run programs.
- The bounds stay exactly as they are (115/160, 58/100, 1.8/30, 5.5), only measured differently, so each criterion is checked as worded; widening them alone would not have helped, since a sleep can be any length.
- The 100 ms heartbeat and the 1-second cap per gap are mine: a gap under a second counts in full, so a slow but running machine's time is not discounted; any longer gap is the process not running at all.
- A machine paused for most of a run can let a run on a somewhat longer limit pass the upper bound; that is the price of not failing a sleeping Mac, and on a working machine (and in CI) a wrong limit still fails.
- The per-test `timeout` options stay as they are, so a run that never stops still fails within 200, 150 or 60 seconds; Node's timer order means a sleep does not trip them before the run's own timer ends the run.
- `size: full`, not small: the change edits eight frozen acceptance files and their support files, so you should read it before it is approved.

## Later

- Inject a timer factory into the core and the CLI, so the timeout tests run in milliseconds against a fake clock (as `TYPESCRIPT.md` section 9 prefers) and the acceptance run drops from about two minutes; a production change, so a change of its own.
- Use the same `assertTook` for `flight prepare`'s runs if a test ever bounds their time.
