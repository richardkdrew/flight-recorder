// AC62: each entry's build_attempts holds the count of the delivery's engineering runs and one item for each, oldest
// first, with its id, its own outcome, and the events of that delivery that set it back, stopped it or decided it
// until the next engineering run, in the log's order, each with its id and its label, and nothing else.

import { test } from "node:test";
import assert from "node:assert/strict";

import { BEFORE_FIRST_RUN, BIG, BIG_RUNS, COUNTED, COUNTED_DELIVERIES, OLD, OLD_RUN, SENT_BACK_WITH_PROBLEMS, TEST_RUN } from "./fixtures/counted.ts";
import { entryOf, expectedRuns, factsFor, runOf } from "./counted-support.ts";

const bigEntry = async () => entryOf((await factsFor(COUNTED)).facts, BIG.id);

test("AC62 a failed run shows failed, with the stopped command and the code review after it", async () => {
  assert.deepEqual(runOf(await bigEntry(), BIG_RUNS.failed.id), BIG_RUNS.failed);
});

test("AC62 a run followed by an escalation, allowed past review and sent back shows all three, in that order", async () => {
  assert.deepEqual(runOf(await bigEntry(), BIG_RUNS.escalated.id), BIG_RUNS.escalated);
});

test("AC62 two failed checks, corrected tests and a stopped send-back after a test run are all under the engineering run before it", async () => {
  const entry = await bigEntry();
  assert.deepEqual(runOf(entry, BIG_RUNS.testRunBetween.id), BIG_RUNS.testRunBetween);
  assert.ok(!entry.build_attempts.runs.some((r) => r.id === TEST_RUN), "the test run is listed as a build attempt");
});

test("AC62 a failed check, a stopped command and a decision before the first engineering run are under none", async () => {
  const entry = await bigEntry();
  const listed = entry.build_attempts.runs.flatMap((r) => r.events.map((e) => e.id));
  for (const [what, id] of Object.entries(BEFORE_FIRST_RUN)) assert.ok(!listed.includes(id), `${what}, before the first run, is listed`);
  assert.deepEqual(runOf(entry, BIG_RUNS.first.id), BIG_RUNS.first);
});

test("AC62 a run that timed out with nothing after it has no events, and a failed check given as a count is listed", async () => {
  const entry = await bigEntry();
  assert.deepEqual(runOf(entry, BIG_RUNS.nothing.id), BIG_RUNS.nothing);
  assert.deepEqual(runOf(entry, BIG_RUNS.attemptsRanOut.id), BIG_RUNS.attemptsRanOut);
});

test("AC62 the last run's events go to the end of the delivery; merged is the owner's decision and problems is not listed", async () => {
  const { facts } = await factsFor(COUNTED);
  assert.deepEqual(entryOf(facts, OLD.id).build_attempts, { count: 1, runs: [OLD_RUN] });
  const big = entryOf(facts, BIG.id).build_attempts.runs.flatMap((r) => r.events.map((e) => e.id));
  assert.ok(!big.includes(SENT_BACK_WITH_PROBLEMS.problems), "the verdict problems is listed");
});

test("AC62 every delivery's build attempts are its engineering runs, oldest first, with exactly the events listed", async () => {
  const { facts } = await factsFor(COUNTED);
  for (const d of COUNTED_DELIVERIES) {
    const runs = expectedRuns(d);
    assert.deepEqual(entryOf(facts, d.id).build_attempts, { count: runs.length, runs }, `${d.change}'s build attempts`);
  }
});
