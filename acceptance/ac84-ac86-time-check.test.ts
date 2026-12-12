// AC84-AC86: the time check, assertTook (support.ts), tolerates a pause of the whole test process, as a sleeping or
// busy Mac pauses it, and still fails a run that stops too early or later than its upper bound.
// In its own file so its 35-second block of the process holds up no other test.

import { test } from "node:test";
import assert, { AssertionError } from "node:assert/strict";

import { HANG } from "./fixtures/replies.ts";
import { assertTook, flight, setup, show, type Run } from "./support.ts";

const QUESTION = "Which delivery took longest?";

function askWithTimeout(timeoutSeconds: number): Promise<Run> {
  const { log, env } = setup();
  return flight(["ask", QUESTION, "--log", log], { env, replies: [HANG], limits: { timeoutSeconds } });
}

/** What `fn` threw, failing if it threw nothing. */
function thrownBy(fn: () => void): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  assert.fail("assertTook did not throw");
}

test("AC84 a run that stops at its limit passes the time check though the process was paused for 35 seconds during it", { timeout: 120_000 }, async () => {
  // Blocks the whole process, timers included, for 35 seconds, one second into the run.
  const pause = setTimeout(() => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 35_000), 1_000);
  let run: Run;
  try {
    run = await askWithTimeout(2);
  } finally {
    clearTimeout(pause);
  }
  assert.equal(run.code, 1, show(run));
  assert.ok(run.stderr.includes("stopped: no answer within 2 seconds"), `stderr should say "stopped: no answer within 2 seconds"\n${show(run)}`);
  assert.ok(run.seconds > 35, `the run took ${run.seconds.toFixed(1)} seconds by the clock, so the process was not paused for 35 seconds during it`);
  assert.doesNotThrow(() => assertTook(run, { atLeast: 1.8, under: 30 }));
});

test("AC85 the time check fails a run that stops too early: 'stopped after ' and its seconds", { timeout: 60_000 }, async () => {
  const run = await askWithTimeout(1);
  assert.equal(run.code, 1, show(run));
  const error = thrownBy(() => assertTook(run, { atLeast: 1.8, under: 30 }));
  assert.ok(error instanceof AssertionError, `assertTook threw ${String(error)}, not an AssertionError`);
  assert.ok(error.message.includes("stopped after "), `the message should hold "stopped after ": ${error.message}`);
  const seconds = run.seconds.toFixed(1);
  assert.ok(error.message.includes(seconds), `the message should hold the run's ${seconds} seconds: ${error.message}`);
});

test("AC86 the time check fails a run that stops later than its upper bound, as one on a longer limit would", { timeout: 60_000 }, async () => {
  const run = await askWithTimeout(8);
  assert.equal(run.code, 1, show(run));
  const error = thrownBy(() => assertTook(run, { under: 5.5 }));
  assert.ok(error instanceof AssertionError, `assertTook threw ${String(error)}, not an AssertionError`);
  assert.ok(error.message.includes("stopped after "), `the message should hold "stopped after ": ${error.message}`);
});
