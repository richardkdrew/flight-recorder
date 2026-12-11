// AC61: on a log whose facts are too large for one result, delivery_facts with {} says truncated true and left_out n,
// the deliveries in the log less the entries it holds, and its totals still cover every delivery; called with the
// delivery of one left out, it returns that delivery's entry with truncated false.

import { test } from "node:test";
import assert from "node:assert/strict";

import { LARGE, LARGE_DELIVERIES } from "./fixtures/counted.ts";
import { answer, toolUse } from "./fixtures/replies.ts";
import { askFacts, expectedRuns, expectedTotals, expectedWaits, factsFor, idsIn, QUESTION } from "./counted-support.ts";
import { flight, show } from "./support.ts";

/** The cap the spec's Approach sets for one result of delivery_facts. */
const CAP = 65_536;
const LAST = LARGE_DELIVERIES.at(-1)!;

test("AC61 a result too large says truncated true and left_out the deliveries it does not hold, dropped from the end", async () => {
  const { facts, text } = await factsFor(LARGE);
  assert.equal(facts.truncated, true);
  const kept = facts.deliveries.length;
  assert.ok(kept > 0 && kept < LARGE_DELIVERIES.length, `the result holds ${kept} of ${LARGE_DELIVERIES.length} deliveries`);
  assert.equal(facts.left_out, LARGE_DELIVERIES.length - kept);
  assert.deepEqual(
    facts.deliveries.map((d) => d.delivery),
    LARGE_DELIVERIES.slice(0, kept).map((d) => d.id),
    "the entries kept are not the oldest deliveries, in order",
  );
  const bytes = Buffer.byteLength(text, "utf8");
  assert.ok(bytes <= CAP, `the result is ${bytes} bytes, over ${CAP}`);
});

test("AC61 a truncated result's totals, most build attempts and longest wait still cover every delivery", async () => {
  const { facts } = await factsFor(LARGE);
  assert.equal(facts.truncated, true);
  assert.deepEqual(facts.totals, expectedTotals(LARGE_DELIVERIES));
  // The last delivery, which is left out, has the most attempts and the longest wait.
  assert.ok(!facts.deliveries.some((d) => d.delivery === LAST.id), "the last delivery should be left out");
  assert.deepEqual(facts.most_build_attempts, { count: expectedRuns(LAST).length, deliveries: [LAST.id] });
  assert.deepEqual(facts.longest_wait, { delivery: LAST.id, change: LAST.change, ...expectedWaits(LAST)[0]! });
});

test("AC61 an answer citing every id in a truncated result is printed, not withheld", async () => {
  const { facts, log, env } = await factsFor(LARGE);
  assert.equal(facts.truncated, true);
  const ids = idsIn(facts);
  const text = "AC61-SHOWN: the last change took the most build attempts.";
  const run = await flight(["ask", QUESTION, "--log", log], { env, replies: [toolUse("delivery_facts", {}), answer(text, ids)] });
  assert.equal(run.code, 0, show(run));
  assert.ok(run.stdout.includes(text), show(run));
});

test("AC61 delivery_facts with the delivery of one left out returns that delivery's entry with truncated false", async () => {
  const { facts, log, env } = await factsFor(LARGE);
  assert.equal(facts.truncated, true);
  const kept = facts.deliveries.length;
  for (const left of [LARGE_DELIVERIES[kept]!, LAST]) {
    const { facts: one } = await askFacts(log, env, { delivery: left.id });
    assert.equal(one.truncated, false);
    assert.equal(one.left_out, 0);
    assert.deepEqual(one.deliveries.map((d) => [d.delivery, d.change]), [[left.id, left.change]]);
    assert.deepEqual(one.deliveries[0]!.build_attempts.runs.map((r) => r.id), expectedRuns(left).map((r) => r.id));
  }
});
