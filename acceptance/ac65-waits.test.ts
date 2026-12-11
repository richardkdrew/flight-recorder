// AC65: each entry lists the delivery's waits on the owner, longest first, each with its whole minutes, the same as
// text, its step, the answer and the ids of the stop and the answer; a verdict recorded with no command or
// escalation between it and the decision before it adds no second wait.

import { test } from "node:test";
import assert from "node:assert/strict";

import { BIG, COUNTED, COUNTED_DELIVERIES, OLD, OLD_WAITS, QUIET, QUIET_WAITS, SENT_BACK_WITH_PROBLEMS } from "./fixtures/counted.ts";
import { entryOf, expectedWaits, factsFor } from "./counted-support.ts";

test("AC65 waits are listed longest first with their minutes, text, step, answer and ids, under an hour and over", async () => {
  const { facts } = await factsFor(COUNTED);
  assert.deepEqual(entryOf(facts, QUIET.id).waits, QUIET_WAITS);
  assert.deepEqual(entryOf(facts, OLD.id).waits, OLD_WAITS);
});

test("AC65 problems recorded beside sent back adds no second wait", async () => {
  const { facts } = await factsFor(COUNTED);
  const waits = entryOf(facts, BIG.id).waits;
  assert.deepEqual(
    waits.filter((w) => w.stop_id === SENT_BACK_WITH_PROBLEMS.command),
    [
      {
        minutes: 308,
        waited: "5 h 8 min",
        step: "allow",
        stop_id: SENT_BACK_WITH_PROBLEMS.command,
        answer: "sent back",
        answer_id: SENT_BACK_WITH_PROBLEMS.sentBack,
      },
    ],
  );
  assert.ok(!waits.some((w) => w.answer_id === SENT_BACK_WITH_PROBLEMS.problems), "the verdict problems has a wait of its own");
});

test("AC65 every delivery's waits are listed, longest first", async () => {
  const { facts } = await factsFor(COUNTED);
  for (const d of COUNTED_DELIVERIES) assert.deepEqual(entryOf(facts, d.id).waits, expectedWaits(d), `${d.change}'s waits`);
});
