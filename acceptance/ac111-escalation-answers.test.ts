// AC111: on the log of AC60, and on the log of AC61 whose result is truncated, `delivery_facts` with {} holds
// `escalation_answers` just after `escalation_kinds`: `answered` (how many escalations in the deliveries asked for have
// an answer of the owner's after them), `unanswered` (how many have none) and `answers`, one item for each first
// answer with its `answer` and `escalations` (how many escalations it is the owner's first answer after, as each
// entry's `answer` gives it; a later answer to the same escalation is never counted), most first and a tie by answer
// in alphabetical order. AC60: allowed 5, allowed past review 1, problems 1, sent back 1, 8 answered, 1 unanswered;
// AC61: sent back 160, 160 answered, 0 unanswered; no escalation: 0, 0 and an empty list; with `project`, only that
// project's deliveries.

import { test } from "node:test";
import assert from "node:assert/strict";

import { ALPHA_PATH, BETA_PATH, COUNTED, COUNTED_DELIVERIES, GAMMA_PATH, LARGE, LARGE_DELIVERIES, TIE } from "./fixtures/counted.ts";
import { factsFor, lastSegment } from "./counted-support.ts";
import { answersFrom, answersOf, assertJustAfterKinds, expectedAnswers } from "./escalation-answers-support.ts";

test("AC111 on the log of AC60, escalation_answers is allowed 5, allowed past review 1, problems 1 and sent back 1, with 8 answered and 1 unanswered", async () => {
  const { facts } = await factsFor(COUNTED);
  assert.deepEqual(answersOf(facts), {
    answered: 8,
    unanswered: 1,
    answers: [
      { answer: "allowed", escalations: 5 },
      { answer: "allowed past review", escalations: 1 },
      { answer: "problems", escalations: 1 },
      { answer: "sent back", escalations: 1 },
    ],
  });
  assert.deepEqual(answersOf(facts), expectedAnswers(COUNTED_DELIVERIES));
});

for (const [name, events] of [["AC60", COUNTED], ["AC61", LARGE]] as const) {
  test(`AC111 on the log of ${name}, escalation_answers is the key just after escalation_kinds`, async () => {
    const { text } = await factsFor(events);
    assertJustAfterKinds(text);
  });
}

test("AC111 on the log of AC60, each answer's escalations is how many entries' escalations give it as their answer, and the unanswered are those with none", async () => {
  const { facts } = await factsFor(COUNTED);
  const escalations = facts.deliveries.flatMap((d) => d.escalations);
  assert.equal(facts.truncated, false, "fixture: the result of the log of AC60 is not truncated");
  assert.deepEqual(answersOf(facts), answersFrom(escalations));
});

test("AC111 a later answer to the same escalation is never counted", async () => {
  // In BIG, `sent back` follows `allowed past review` after the review rounds escalation, and the owner sends the
  // change back many times with no escalation before it; in LARGE, `accepted` follows each `sent back`.
  const { facts } = await factsFor(COUNTED);
  const answers = answersOf(facts).answers;
  assert.deepEqual(
    answers.find((a) => a.answer === "sent back"),
    { answer: "sent back", escalations: 1 },
    "sent back is the first answer after one escalation only",
  );
  for (const later of ["accepted", "corrected tests", "approved", "answered", "merged", "works"]) {
    assert.ok(!answers.some((a) => a.answer === later), `${later} is never the first answer after an escalation on the log of AC60`);
  }
  const large = answersOf((await factsFor(LARGE)).facts);
  assert.ok(!large.answers.some((a) => a.answer === "accepted"), "accepted is never the first answer after an escalation on the log of AC61");
});

test("AC111 on the log of AC61, whose result is truncated, escalation_answers is sent back 160, with 160 answered and 0 unanswered", async () => {
  const { facts } = await factsFor(LARGE);
  assert.equal(facts.truncated, true, "the result of the log of AC61 should be truncated");
  assert.deepEqual(answersOf(facts), { answered: 160, unanswered: 0, answers: [{ answer: "sent back", escalations: 160 }] });
  assert.deepEqual(answersOf(facts), expectedAnswers(LARGE_DELIVERIES));
});

test("AC111 with no escalation, escalation_answers is 0 answered, 0 unanswered and an empty list", async () => {
  assert.ok(!TIE.events.some((e) => e.type === "orc.run.escalated.v1"), "fixture: a log with no escalation");
  const { facts, text } = await factsFor(TIE.events);
  assert.deepEqual(answersOf(facts), { answered: 0, unanswered: 0, answers: [] });
  assertJustAfterKinds(text);
});

// Beta: allowed 3 (the ordinary changes' rules escalations) and problems 1 (OLD, after `merged`), none unanswered.
// Alpha: allowed past review 1 and sent back 1 (BIG), a tie, A to Z. Gamma: allowed 2 (QUIET's two escalations before
// one answer) and 1 unanswered.
const BY_PROJECT = [
  [BETA_PATH, { answered: 4, unanswered: 0, answers: [{ answer: "allowed", escalations: 3 }, { answer: "problems", escalations: 1 }] }],
  [ALPHA_PATH, { answered: 2, unanswered: 0, answers: [{ answer: "allowed past review", escalations: 1 }, { answer: "sent back", escalations: 1 }] }],
  [GAMMA_PATH, { answered: 2, unanswered: 1, answers: [{ answer: "allowed", escalations: 2 }] }],
] as const;

for (const [path, expected] of BY_PROJECT) {
  test(`AC111 with project ${lastSegment(path)}, escalation_answers covers only that project's deliveries`, async () => {
    const { facts } = await factsFor(COUNTED, { project: lastSegment(path) });
    assert.deepEqual(answersOf(facts), expected);
    assert.deepEqual(answersOf(facts), expectedAnswers(COUNTED_DELIVERIES.filter((d) => d.project === path)));
  });
}
