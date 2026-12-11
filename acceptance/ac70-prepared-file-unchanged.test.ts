// AC70 (existing): SUGGESTED_QUESTIONS is still the same five questions in the same order, and a file `flight prepare`
// writes still has format 1 and exactly the keys AC49 to AC52 give for the file, its answers and its retro.

import { test } from "node:test";
import assert from "node:assert/strict";

import * as core from "../packages/core/src/index.ts";
import { EXPECTED, FIVE_QUESTIONS, QUESTION_REPLIES } from "./fixtures/prepare.ts";
import { notEnoughData } from "./fixtures/replies.ts";
import { preparedRun, prepareSetup, prepareTo, readPrepared, showR } from "./prepare-support.ts";

const keys = (value: unknown): string[] => Object.keys(value as object).sort();

test("AC70 SUGGESTED_QUESTIONS is still the same five questions in the same order", () => {
  assert.deepEqual([...((core as Record<string, unknown>).SUGGESTED_QUESTIONS as string[])], [...FIVE_QUESTIONS]);
});

test("AC70 the prepared file still has format 1 and the same keys, as have its dataSet and prompts", async () => {
  const { prepared } = await preparedRun();
  assert.equal(prepared.format, 1);
  assert.deepEqual(keys(prepared), ["answers", "dataSet", "format", "model", "prompts", "retro"]);
  assert.deepEqual(keys(prepared.dataSet), ["events", "sha256"]);
  assert.deepEqual(keys(prepared.prompts), ["ask", "retro"]);
});

test("AC70 the prepared file's answers still have the same keys, of both kinds", async () => {
  const { prepared } = await preparedRun();
  const answers = prepared.answers as { kind?: unknown; cites?: unknown[] }[];
  assert.deepEqual(answers.map((a) => a.kind), EXPECTED.map((e) => e.kind));
  for (const a of answers) {
    assert.deepEqual(keys(a), a.kind === "answer" ? ["cites", "kind", "question", "text"] : ["kind", "needs", "question"]);
    for (const c of a.cites ?? []) assert.deepEqual(keys(c), ["href", "id"]);
  }
});

test("AC70 the prepared file's retro still has the same keys, of both kinds", async () => {
  const { prepared } = await preparedRun();
  const retro = prepared.retro as { causes: { cites: unknown[] }[]; wentWell: { cites: unknown[] }[] };
  assert.deepEqual(keys(retro), ["causes", "changes", "kind", "leftOut", "otherNotes", "since", "wentWell"]);
  for (const cause of retro.causes) assert.deepEqual(keys(cause), ["changes", "cites", "events", "text"]);
  for (const item of retro.wentWell) assert.deepEqual(keys(item), ["cites", "text"]);
  for (const c of [...retro.causes, ...retro.wentWell].flatMap((i) => i.cites)) assert.deepEqual(keys(c), ["href", "id"]);

  const { dataSet, out, env } = prepareSetup();
  const run = await prepareTo(dataSet, out, { env, replies: [...QUESTION_REPLIES.flat(), notEnoughData("more changes")] });
  assert.equal(run.code, 0, showR(run));
  assert.deepEqual(keys(readPrepared(out, run).retro), ["changes", "kind", "leftOut", "needs", "otherNotes", "since"]);
});
