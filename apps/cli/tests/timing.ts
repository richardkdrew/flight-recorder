// How the acceptance tests time a run of `flight`, and check that time (docs/specs/robust-timing-tests.md).
// acceptance/support.ts re-exports both; this file sits outside acceptance/ so the change that builds it may edit it.

/** A run's time: `seconds` by the clock, and `awakeSeconds`, in which each pause of the process counts at most 1 second. */
export interface Timing {
  seconds: number;
  awakeSeconds: number;
}

/** Starts timing a run; `stop()` may be called more than once and returns the same time each time. */
export function stopwatch(): { stop(): Timing } {
  return {
    stop(): Timing {
      return { seconds: 0, awakeSeconds: 0 };
    },
  };
}

/** Throws an AssertionError unless `seconds >= atLeast` (when given) and `awakeSeconds < under`. */
export function assertTook(
  _run: Timing,
  _bounds: { atLeast?: number; under: number },
): void {
  throw new Error("assertTook: not implemented");
}
