// AC109: in the instructions `flight prepare` sends with each question, the entry under "What did the factory
// escalate for, and how did the owner answer?" holds the sentence of the spec. The entry runs from the quoted question
// to the next one, as for AC68. Line breaks and code-span backticks around names do not count as part of the text.

import { test } from "node:test";
import assert from "node:assert/strict";

import { FIVE_QUESTIONS, REQUESTS_PER_QUESTION } from "./fixtures/prepare.ts";
import { systemText } from "./counted-support.ts";
import { preparedRun } from "./prepare-support.ts";

const QUESTION = "What did the factory escalate for, and how did the owner answer?";

const SENTENCE =
  "Take each kind's number of escalations, and their total, from escalation_kinds and totals.escalations as they are: an escalation's count is how many attempts, rules, rounds or findings it stopped for, not how many escalations there were.";

/** A question's entry: from the quoted question to the next one or the next heading. */
function entryIn(instructions: string, question: string): string {
  const start = instructions.indexOf(`"${question}"`);
  assert.ok(start >= 0, `the instructions do not quote "${question}"`);
  const after = instructions.slice(start + question.length + 2);
  const ends = [...FIVE_QUESTIONS.map((q) => after.indexOf(`"${q}"`)), after.search(/^#/m)].filter((i) => i >= 0);
  return ends.length > 0 ? after.slice(0, Math.min(...ends)) : after;
}

/** The text as read: no code-span backticks, and every run of whitespace one space. */
const plainText = (text: string): string => text.replaceAll("`", "").replace(/\s+/g, " ");

test(`AC109 the entry under "${QUESTION}" in every question's instructions holds the sentence on escalation_kinds and totals.escalations`, async () => {
  assert.ok(FIVE_QUESTIONS.includes(QUESTION), `fixture: "${QUESTION}" is not one of the suggested questions`);
  const { run } = await preparedRun();
  const count = REQUESTS_PER_QUESTION.reduce((a, b) => a + b, 0);
  assert.equal(run.requests.length, count + 1);
  const instructions = [...new Set(run.requests.slice(0, count).map(systemText))];
  assert.ok(instructions.length > 0, "flight prepare sent no question's instructions");
  for (const text of instructions) {
    const entry = entryIn(text, QUESTION);
    assert.ok(plainText(entry).includes(SENTENCE), `the entry does not hold the sentence:\n${entry}`);
  }
});
