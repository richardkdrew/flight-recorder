// AC64: each entry lists every escalation of the delivery, oldest first, with its id, kind and count, and the owner's
// first answer after it (any decision but `merged`, or a verdict) with that answer's id, or null for both.

import { test } from "node:test";
import assert from "node:assert/strict";

import { COUNTED, COUNTED_DELIVERIES, OLD, OLD_ESCALATIONS, QUIET, QUIET_ESCALATIONS } from "./fixtures/counted.ts";
import { entryOf, expectedEscalations, factsFor } from "./counted-support.ts";

test("AC64 two escalations before one answer both show it, and one with no answer shows null for both", async () => {
  const { facts } = await factsFor(COUNTED);
  assert.deepEqual(entryOf(facts, QUIET.id).escalations, QUIET_ESCALATIONS);
});

test("AC64 merged is not an answer: an escalation then merged then problems is answered problems", async () => {
  const { facts } = await factsFor(COUNTED);
  assert.deepEqual(entryOf(facts, OLD.id).escalations, OLD_ESCALATIONS);
});

test("AC64 every delivery's escalations are listed, oldest first, with their kind, count and first answer", async () => {
  const { facts } = await factsFor(COUNTED);
  for (const d of COUNTED_DELIVERIES) assert.deepEqual(entryOf(facts, d.id).escalations, expectedEscalations(d), `${d.change}'s escalations`);
});
