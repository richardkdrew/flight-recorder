// AC68: in the instructions `flight prepare` sends with each question, the entry under each of the first four
// suggested questions names delivery_facts and none of find_events, read_delivery, list_deliveries and describe_log.

import { test } from "node:test";
import assert from "node:assert/strict";

import { FIVE_QUESTIONS, REQUESTS_PER_QUESTION } from "./fixtures/prepare.ts";
import { systemText } from "./counted-support.ts";
import { preparedRun } from "./prepare-support.ts";

/** A question's entry: from the quoted question to the next one or the next heading. */
function entryIn(instructions: string, question: string): string {
  const start = instructions.indexOf(`"${question}"`);
  assert.ok(start >= 0, `the instructions do not quote "${question}"`);
  const after = instructions.slice(start + question.length + 2);
  const ends = [...FIVE_QUESTIONS.map((q) => after.indexOf(`"${q}"`)), after.search(/^#/m)].filter((i) => i >= 0);
  return ends.length > 0 ? after.slice(0, Math.min(...ends)) : after;
}

/** The instructions of every request flight prepare sends for a question. */
async function questionInstructions(): Promise<string[]> {
  const { run } = await preparedRun();
  const count = REQUESTS_PER_QUESTION.reduce((a, b) => a + b, 0);
  assert.equal(run.requests.length, count + 1);
  return [...new Set(run.requests.slice(0, count).map(systemText))];
}

for (const question of FIVE_QUESTIONS.slice(0, 4)) {
  test(`AC68 the entry under "${question}" names delivery_facts and none of the four other tools`, async () => {
    for (const instructions of await questionInstructions()) {
      const entry = entryIn(instructions, question);
      assert.ok(entry.includes("delivery_facts"), `the entry does not name delivery_facts:\n${entry}`);
      for (const tool of ["find_events", "read_delivery", "list_deliveries", "describe_log"]) {
        assert.ok(!entry.includes(tool), `the entry names ${tool}:\n${entry}`);
      }
    }
  });
}
