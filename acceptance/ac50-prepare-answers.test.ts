// AC50: `answers` holds one entry for each question of SUGGESTED_QUESTIONS, in its order; the requests for each
// question are sent in that order, each holding that question inside <question>. An answer is written as
// { cites, kind: "answer", question, text }, with the cited ids in the order `flight ask` prints them; a
// not_enough_data reply as { kind: "not_enough_data", needs, question }.

import { test } from "node:test";
import assert from "node:assert/strict";

import * as core from "../packages/core/src/index.ts";
import { EXPECTED, FIVE_QUESTIONS, REQUESTS_PER_QUESTION } from "./fixtures/prepare.ts";
import { delimited, preparedRun, requestText, showR } from "./prepare-support.ts";

const suggested = (): readonly string[] => {
  const value = (core as Record<string, unknown>).SUGGESTED_QUESTIONS;
  assert.ok(Array.isArray(value), "@flight/core exports no SUGGESTED_QUESTIONS list");
  return value as string[];
};

test("AC50 SUGGESTED_QUESTIONS is the five questions the owner chose, in order", () => {
  assert.deepEqual([...suggested()], [...FIVE_QUESTIONS]);
});

test("AC50 answers holds one entry for each suggested question, in its order, each with question equal to it", async () => {
  const { prepared } = await preparedRun();
  assert.ok(Array.isArray(prepared.answers), "answers is not a list");
  const questions = (prepared.answers as { question?: unknown }[]).map((a) => a.question);
  assert.deepEqual(questions, [...suggested()]);
});

test("AC50 each question's requests are sent in order, and each holds that question inside <question>", async () => {
  const { run } = await preparedRun();
  const questions = suggested();
  let at = 0;
  questions.forEach((question, i) => {
    for (let k = 0; k < REQUESTS_PER_QUESTION[i]!; k++, at++) {
      const request = run.requests[at];
      assert.ok(request, `request ${at + 1} (question ${i + 1}) was never sent\n${showR(run)}`);
      const text = requestText(request);
      assert.ok(text.includes(delimited(question)), `request ${at + 1} does not hold question ${i + 1} inside <question>:\n${text.slice(0, 1500)}`);
      questions.forEach((other, j) => {
        if (j !== i) assert.ok(!text.includes(other), `request ${at + 1}, for question ${i + 1}, holds question ${j + 1}`);
      });
    }
  });
});

test("AC50 an answer that passes the citation check is written with exactly cites, kind, question and text", async () => {
  const { prepared } = await preparedRun();
  const answers = prepared.answers as Record<string, unknown>[];
  EXPECTED.forEach((expected, i) => {
    if (expected.kind !== "answer") return;
    const entry = answers[i]!;
    assert.deepEqual(Object.keys(entry).sort(), ["cites", "kind", "question", "text"], `answers[${i}] keys`);
    assert.equal(entry.kind, "answer", `answers[${i}].kind`);
    assert.equal(entry.question, FIVE_QUESTIONS[i], `answers[${i}].question`);
    assert.equal(entry.text, expected.text, `answers[${i}].text`);
  });
});

test("AC50 an answer's cites are its ids in the reply's order without duplicates, as flight ask prints them", async () => {
  const { prepared } = await preparedRun();
  const answers = prepared.answers as { cites?: unknown }[];
  EXPECTED.forEach((expected, i) => {
    if (expected.kind !== "answer") return;
    const cites = answers[i]!.cites;
    assert.ok(Array.isArray(cites), `answers[${i}].cites is not a list`);
    assert.deepEqual(
      cites.map((c) => (c as { id?: unknown }).id),
      [...expected.cites],
      `answers[${i}] should cite ${expected.cites.join(", ")} in that order`,
    );
  });
});

test("AC50 a not_enough_data reply is written with exactly kind, needs and question", async () => {
  const { prepared } = await preparedRun();
  const answers = prepared.answers as Record<string, unknown>[];
  const i = EXPECTED.findIndex((e) => e.kind === "not_enough_data");
  const expected = EXPECTED[i]!;
  assert.equal(expected.kind, "not_enough_data");
  assert.deepEqual(answers[i], { kind: "not_enough_data", needs: expected.needs, question: FIVE_QUESTIONS[i] });
});
