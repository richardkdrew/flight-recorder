// How the acceptance tests time a run of `flight`, and check that time (docs/specs/robust-timing-tests.md).
// acceptance/support.ts re-exports both; this file sits outside acceptance/ so the change that builds it may edit it.
//
// A sleeping or starved Mac pauses the whole test process: the code's timeout timer and the test's clock stop
// together, and the timer fires as soon as the process runs again, but the clock has counted the pause. So the
// upper bound is checked against `awakeSeconds`, timed by a heartbeat in which each gap between beats counts at
// most a second, and only the lower bound against `seconds`, since a pause can only make a run look longer.

import { AssertionError } from "node:assert/strict";

import { clock as monotonicClock } from "../src/config.ts";

/** A run's time: `seconds` by the clock, and `awakeSeconds`, in which each pause of the process counts at most 1 second. */
export interface Timing {
  seconds: number;
  awakeSeconds: number;
}

/** How often the heartbeat beats, in milliseconds. */
export const BEAT_MS = 100;

/** The most a gap between beats counts, in milliseconds; a longer gap is the process not running at all. */
export const MAX_GAP_MS = 1_000;

/** What a stopwatch reads and how it beats: the real clock and an `unref()`ed interval unless a test fakes them. */
export interface StopwatchDeps {
  /** Milliseconds on a monotonic clock. */
  clock: () => number;
  /** Calls `beat` every `ms` until the returned function is called. */
  every: (ms: number, beat: () => void) => () => void;
}

/** An interval that never keeps the process alive, so a run that would let Node exit early still does. */
function unrefInterval(ms: number, beat: () => void): () => void {
  const timer = setInterval(beat, ms);
  timer.unref();
  return () => {
    clearInterval(timer);
  };
}

const REAL: StopwatchDeps = { clock: monotonicClock, every: unrefInterval };

/** Starts timing a run; `stop()` may be called more than once and returns the same time each time. */
export function stopwatch(deps: StopwatchDeps = REAL): { stop(): Timing } {
  const start = deps.clock();
  let last = start;
  let awakeMs = 0;
  const beat = (): number => {
    const now = deps.clock();
    awakeMs += Math.min(Math.max(now - last, 0), MAX_GAP_MS);
    last = now;
    return now;
  };
  const cancel = deps.every(BEAT_MS, beat);
  let timing: Timing | undefined;
  return {
    stop(): Timing {
      if (timing === undefined) {
        cancel();
        const end = beat();
        timing = {
          seconds: (end - start) / 1000,
          awakeSeconds: awakeMs / 1000,
        };
      }
      return timing;
    },
  };
}

/** Throws an AssertionError unless `seconds >= atLeast` (when given) and `awakeSeconds < under`. */
export function assertTook(
  run: Timing,
  bounds: { atLeast?: number; under: number },
): void {
  const { atLeast, under } = bounds;
  if (
    (atLeast === undefined || run.seconds >= atLeast) &&
    run.awakeSeconds < under
  )
    return;
  const expected =
    atLeast === undefined
      ? `under ${String(under)}`
      : `at least ${String(atLeast)} and under ${String(under)}`;
  throw new AssertionError({
    message: `it stopped after ${run.seconds.toFixed(1)} seconds by the clock (${run.awakeSeconds.toFixed(1)} awake), not ${expected}`,
  });
}
