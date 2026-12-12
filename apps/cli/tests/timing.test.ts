// How the acceptance tests time a run: the stopwatch on a fake clock and heartbeat, and the time check.

import { AssertionError } from "node:assert/strict";
import { describe, expect, test } from "vitest";

import {
  assertTook,
  BEAT_MS,
  stopwatch,
  type StopwatchDeps,
} from "./timing.ts";

/** A clock the test moves by hand, and a heartbeat the test fires by hand. */
function fakeTime() {
  let now = 5_000;
  let beat: (() => void) | undefined;
  let interval: number | undefined;
  let cancelled = 0;
  const deps: StopwatchDeps = {
    clock: () => now,
    every: (ms, fn) => {
      interval = ms;
      beat = fn;
      return () => {
        cancelled += 1;
        beat = undefined;
      };
    },
  };
  return {
    deps,
    /** Moves the clock on by `ms` and beats, as the interval would. */
    beatAfter(ms: number): void {
      now += ms;
      beat?.();
    },
    /** Moves the clock on by `ms` without a beat. */
    advance(ms: number): void {
      now += ms;
    },
    interval: () => interval,
    cancelled: () => cancelled,
  };
}

describe("stopwatch", () => {
  test("beats every 100 ms", () => {
    const time = fakeTime();
    stopwatch(time.deps);
    expect(time.interval()).toBe(BEAT_MS);
  });

  test("a run with no pause is awake for all of its time", () => {
    const time = fakeTime();
    const watch = stopwatch(time.deps);
    for (let i = 0; i < 20; i++) time.beatAfter(100);
    time.advance(50);
    expect(watch.stop()).toEqual({ seconds: 2.05, awakeSeconds: 2.05 });
  });

  test("gaps under a second, as a slow machine's are, count in full", () => {
    const time = fakeTime();
    const watch = stopwatch(time.deps);
    time.beatAfter(900);
    time.beatAfter(999);
    time.advance(1_000);
    const timing = watch.stop();
    expect(timing.seconds).toBeCloseTo(2.899);
    expect(timing.awakeSeconds).toBeCloseTo(2.899);
  });

  test("a pause of the process counts one second", () => {
    const time = fakeTime();
    const watch = stopwatch(time.deps);
    for (let i = 0; i < 10; i++) time.beatAfter(100);
    time.beatAfter(35_000);
    for (let i = 0; i < 10; i++) time.beatAfter(100);
    const timing = watch.stop();
    expect(timing.seconds).toBeCloseTo(37);
    expect(timing.awakeSeconds).toBeCloseTo(3);
  });

  test("a pause from the last beat to the end counts one second too", () => {
    const time = fakeTime();
    const watch = stopwatch(time.deps);
    time.beatAfter(100);
    time.advance(500_000);
    const timing = watch.stop();
    expect(timing.seconds).toBeCloseTo(500.1);
    expect(timing.awakeSeconds).toBeCloseTo(1.1);
  });

  test("stop() ends the heartbeat once and returns the same time each time", () => {
    const time = fakeTime();
    const watch = stopwatch(time.deps);
    time.beatAfter(300);
    const first = watch.stop();
    time.beatAfter(10_000);
    expect(watch.stop()).toEqual(first);
    expect(time.cancelled()).toBe(1);
    expect(first).toEqual({ seconds: 0.3, awakeSeconds: 0.3 });
  });
});

describe("assertTook", () => {
  test("passes a run within its bounds", () => {
    expect(() => {
      assertTook(
        { seconds: 2.1, awakeSeconds: 2.1 },
        { atLeast: 1.8, under: 30 },
      );
    }).not.toThrow();
    expect(() => {
      assertTook({ seconds: 5.4, awakeSeconds: 5.4 }, { under: 5.5 });
    }).not.toThrow();
  });

  test("the lower bound is on the clock, so it holds exactly at atLeast", () => {
    expect(() => {
      assertTook(
        { seconds: 1.8, awakeSeconds: 1.8 },
        { atLeast: 1.8, under: 30 },
      );
    }).not.toThrow();
  });

  test("the upper bound is on the awake time, so a paused run passes", () => {
    expect(() => {
      assertTook(
        { seconds: 400, awakeSeconds: 122 },
        { atLeast: 115, under: 160 },
      );
    }).not.toThrow();
  });

  test("fails a run that stopped too early, with its seconds to one decimal place", () => {
    const check = () => {
      assertTook(
        { seconds: 1.04, awakeSeconds: 1.03 },
        { atLeast: 1.8, under: 30 },
      );
    };
    expect(check).toThrow(AssertionError);
    expect(check).toThrow(
      "it stopped after 1.0 seconds by the clock (1.0 awake), not at least 1.8 and under 30",
    );
  });

  test("fails a run whose awake time reaches its upper bound", () => {
    const check = () => {
      assertTook({ seconds: 8.02, awakeSeconds: 8.02 }, { under: 5.5 });
    };
    expect(check).toThrow(AssertionError);
    expect(check).toThrow(
      "it stopped after 8.0 seconds by the clock (8.0 awake), not under 5.5",
    );
    expect(() => {
      assertTook({ seconds: 5.5, awakeSeconds: 5.5 }, { under: 5.5 });
    }).toThrow(AssertionError);
  });
});
