// AC66: totals hold the deliveries, build attempts, code reviews sent back and passed, owner send-backs and
// escalations over all the deliveries asked for; most_build_attempts the highest count and the id of every delivery
// that has it; longest_wait the longest wait of them all with its delivery and change.

import { test } from "node:test";
import assert from "node:assert/strict";

import { BETA_PATH, BIG, COUNTED, COUNTED_DELIVERIES, IDLE, LONGEST_WAIT, OLD, OLD_WAITS, TIE } from "./fixtures/counted.ts";
import { expectedRuns, expectedTotals, factsFor, lastSegment, sorted } from "./counted-support.ts";

test("AC66 totals cover every delivery of the log", async () => {
  const { facts } = await factsFor(COUNTED);
  assert.deepEqual(facts.totals, expectedTotals(COUNTED_DELIVERIES));
});

test("AC66 most_build_attempts holds the highest count and the delivery that has it", async () => {
  const { facts } = await factsFor(COUNTED);
  assert.deepEqual(facts.most_build_attempts, { count: 13, deliveries: [BIG.id] });
});

test("AC66 most_build_attempts holds every delivery that has the highest count", async () => {
  const { facts } = await factsFor(TIE.events);
  assert.equal(facts.most_build_attempts?.count, 2);
  assert.deepEqual(sorted(facts.most_build_attempts?.deliveries ?? []), sorted(TIE.most));
});

test("AC66 longest_wait holds the longest wait of all with its delivery and change", async () => {
  const { facts } = await factsFor(COUNTED);
  assert.deepEqual(facts.longest_wait, { delivery: BIG.id, change: BIG.change, ...LONGEST_WAIT });
});

test("AC66 with a project, the entries, totals, most build attempts and longest wait cover only its deliveries", async () => {
  const beta = COUNTED_DELIVERIES.filter((d) => d.project === BETA_PATH);
  assert.ok(beta.length > 1 && beta.length < COUNTED_DELIVERIES.length, "fixture: some deliveries are beta-site's");
  const { facts } = await factsFor(COUNTED, { project: lastSegment(BETA_PATH) });
  assert.deepEqual(facts.deliveries.map((d) => d.delivery), beta.map((d) => d.id));
  assert.deepEqual(facts.totals, expectedTotals(beta));
  const most = Math.max(...beta.map((d) => expectedRuns(d).length));
  assert.equal(facts.most_build_attempts?.count, most);
  assert.deepEqual(
    sorted(facts.most_build_attempts?.deliveries ?? []),
    sorted(beta.filter((d) => expectedRuns(d).length === most).map((d) => d.id)),
  );
  assert.deepEqual(facts.longest_wait, { delivery: OLD.id, change: OLD.change, ...OLD_WAITS[0]! });
});

test("AC66 most_build_attempts and longest_wait are null when there is no attempt and no wait", async () => {
  const { facts } = await factsFor(IDLE);
  assert.equal(facts.totals.deliveries, 1);
  assert.equal(facts.most_build_attempts, null);
  assert.equal(facts.longest_wait, null);
});
