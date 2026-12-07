// AC56: after `flight prepare` runs, the data set's bytes are unchanged and it has created no file other than
// <file> in <data set>'s folder or in <file>'s folder; when <file> already exists, it is replaced.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { jsonl, PREPARE_LINES } from "./fixtures/prepare.ts";
import { rawText } from "./fixtures/replies.ts";
import { entriesUnder, prepareSetup, prepareTo, preparedText, showR } from "./prepare-support.ts";
import { sha256 } from "./support.ts";

test("AC56 the data set's bytes are unchanged after flight prepare runs", async () => {
  const { dataSet, out, env } = prepareSetup();
  const before = sha256(dataSet);
  const run = await prepareTo(dataSet, out, { env });
  assert.equal(run.code, 0, showR(run));
  assert.equal(sha256(dataSet), before, "the data set's bytes changed");
});

test("AC56 flight prepare creates nothing in the data set's folder and nothing but <file> in <file>'s folder", async () => {
  const { dir, dataSet, out, env } = prepareSetup();
  const dataBefore = entriesUnder(dirname(dataSet));
  const outBefore = entriesUnder(dirname(out));
  const run = await prepareTo(dataSet, out, { env });
  assert.equal(run.code, 0, showR(run));
  assert.deepEqual(entriesUnder(dirname(dataSet)), dataBefore, "it created something in the data set's folder");
  assert.deepEqual(entriesUnder(dirname(out)), [...outBefore, "answers.json"].sort(), "it created something other than <file> in <file>'s folder");
  assert.deepEqual(entriesUnder(join(dir, "site")), ["data", join("data", "events.jsonl")], "it created something beside the data set");
});

test("AC56 with <file> in the data set's own folder, flight prepare creates nothing there but <file>", async () => {
  const { dataSet, env } = prepareSetup();
  const out = join(dirname(dataSet), "prepared.json");
  const before = entriesUnder(dirname(dataSet));
  const hash = sha256(dataSet);
  const run = await prepareTo(dataSet, out, { env });
  assert.equal(run.code, 0, showR(run));
  assert.deepEqual(entriesUnder(dirname(dataSet)), [...before, "prepared.json"].sort());
  assert.equal(sha256(dataSet), hash, "the data set's bytes changed");
});

test("AC56 a run that fails leaves the data set's bytes and both folders as they were", async () => {
  const { dataSet, out, env } = prepareSetup();
  const hash = sha256(dataSet);
  const dataBefore = entriesUnder(dirname(dataSet));
  const outBefore = entriesUnder(dirname(out));
  const run = await prepareTo(dataSet, out, { env, replies: [rawText("not JSON")] });
  assert.equal(run.code, 1, showR(run));
  assert.equal(sha256(dataSet), hash);
  assert.deepEqual(entriesUnder(dirname(dataSet)), dataBefore);
  assert.deepEqual(entriesUnder(dirname(out)), outBefore);
});

test("AC56 when <file> already exists, flight prepare replaces it with what it writes to a new file", async () => {
  const { dir, dataSet, out, env } = prepareSetup(jsonl(PREPARE_LINES));
  const fresh = join(dir, "prepared", "fresh.json");
  const first = await prepareTo(dataSet, fresh, { env });
  assert.equal(first.code, 0, showR(first));
  const expected = readFileSync(fresh);

  // An earlier file, longer than the new one, so a write that does not replace it leaves its tail behind.
  writeFileSync(out, `${'{"an": "earlier prepared file"}\n'.repeat(4000)}`);
  assert.ok(readFileSync(out).length > expected.length);
  const run = await prepareTo(dataSet, out, { env });
  assert.equal(run.code, 0, showR(run));
  preparedText(out, run);
  assert.deepEqual(readFileSync(out), expected, "the file at <file> is not exactly what flight prepare writes to a new file");
});
