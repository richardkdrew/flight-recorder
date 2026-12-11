// AC60: on a made-up log of at least 353 events in at least 8 deliveries, one with more than 100 events and at least
// 11 build attempts, `flight ask` offers the model `delivery_facts`, whose result for `{}` holds one entry for every
// delivery, oldest first, with its id, change and project name, and says truncated false and left_out 0; an answer
// citing every id in it is printed.

import { test } from "node:test";
import assert from "node:assert/strict";

import { BIG, COUNTED, COUNTED_DELIVERIES } from "./fixtures/counted.ts";
import { answer, notEnoughData, toolUse } from "./fixtures/replies.ts";
import { expectedRuns, factsFor, idsIn, lastSegment, QUESTION, toolNames } from "./counted-support.ts";
import { retroSetup } from "./retro-support.ts";
import { flight, lines, show } from "./support.ts";

test("AC60 the made-up log has at least 353 events in at least 8 deliveries, and flight ask offers the model delivery_facts on it", async () => {
  assert.ok(COUNTED.length >= 353, `fixture: ${COUNTED.length} events`);
  assert.ok(COUNTED_DELIVERIES.length >= 8, `fixture: ${COUNTED_DELIVERIES.length} deliveries`);
  assert.ok(BIG.events.length > 100, `fixture: the largest delivery has ${BIG.events.length} events`);
  assert.ok(expectedRuns(BIG).length >= 11, `fixture: the largest delivery has ${expectedRuns(BIG).length} build attempts`);
  const { log, env } = retroSetup(COUNTED);
  const run = await flight(["ask", QUESTION, "--log", log], { env, replies: [notEnoughData("anything")] });
  assert.equal(run.code, 0, show(run));
  assert.ok(toolNames(run.requests[0]!).includes("delivery_facts"), `the tools offered are ${toolNames(run.requests[0]!).join(", ")}`);
});

test("AC60 delivery_facts with {} holds one entry for every delivery, oldest first, with its id, change and project's last segment", async () => {
  const { facts, text } = await factsFor(COUNTED);
  assert.deepEqual(
    facts.deliveries.map((d) => ({ delivery: d.delivery, change: d.change, project: d.project })),
    COUNTED_DELIVERIES.map((d) => ({ delivery: d.id, change: d.change, project: lastSegment(d.project) })),
  );
  assert.ok(!text.includes("/Users/"), "the result holds a project's path");
});

test("AC60 delivery_facts with {} says truncated false and left_out 0", async () => {
  const { facts } = await factsFor(COUNTED);
  assert.equal(facts.truncated, false);
  assert.equal(facts.left_out, 0);
});

test("AC60 an answer citing every id in delivery_facts' result is printed, not withheld", async () => {
  const { facts, log, env } = await factsFor(COUNTED);
  const ids = idsIn(facts);
  const expected = [BIG.id, ...expectedRuns(BIG).flatMap((r) => [r.id, ...r.events.map((e) => e.id)])];
  for (const id of expected) assert.ok(ids.includes(id), `the result does not hold ${id}`);
  const text = "AC60-SHOWN: big-change took the most build attempts.";
  const run = await flight(["ask", QUESTION, "--log", log], { env, replies: [toolUse("delivery_facts", {}), answer(text, ids)] });
  assert.equal(run.code, 0, show(run));
  assert.ok(run.stdout.includes(text), `the answer is not printed\n${show(run)}`);
  assert.ok(lines(run.stdout).includes(`cited: ${ids.join(", ")}`), `the cited line is not printed\n${show(run)}`);
});
