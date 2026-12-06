// AC49: `flight prepare <data set> <file>`, with a key, a valid published data set and replies that end every
// question in an answer or `not enough data yet`, writes one JSON object, indented by two spaces with its keys
// sorted at every level and ending in a newline, with exactly the keys answers, dataSet, format, model, prompts
// and retro; format 1, dataSet's events and sha256, model claude-sonnet-5-5, and the two prompts' hashes.

import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";

import { PREPARE_LINES, sortKeys } from "./fixtures/prepare.ts";
import { preparedRun, preparedText } from "./prepare-support.ts";
import { ROOT, sha256 } from "./support.ts";

test("AC49 flight prepare writes one JSON object, two-space indented, keys sorted at every level, ending in a newline", async () => {
  const { run, out } = await preparedRun();
  const text = preparedText(out, run);
  assert.ok(text.endsWith("\n"), "the file does not end with a newline");
  assert.ok(!text.endsWith("\n\n"), "the file ends with more than one newline");
  const value = JSON.parse(text) as unknown;
  assert.equal(text, `${JSON.stringify(sortKeys(value), null, 2)}\n`, "the file is not its object with sorted keys, indented by two spaces");
});

test("AC49 the file has exactly the keys answers, dataSet, format, model, prompts and retro", async () => {
  const { prepared } = await preparedRun();
  assert.deepEqual(Object.keys(prepared).sort(), ["answers", "dataSet", "format", "model", "prompts", "retro"]);
});

test("AC49 format is 1 and model is claude-sonnet-5-5", async () => {
  const { prepared } = await preparedRun();
  assert.equal(prepared.format, 1);
  assert.equal(prepared.model, "claude-sonnet-5-5");
});

test("AC49 dataSet is the data set's number of events and the SHA-256 of its bytes in lowercase hex", async () => {
  const { prepared, dataSet } = await preparedRun();
  assert.deepEqual(prepared.dataSet, { events: PREPARE_LINES.length, sha256: sha256(dataSet) });
  assert.match(String((prepared.dataSet as { sha256?: unknown }).sha256), /^[0-9a-f]{64}$/);
});

test("AC49 prompts holds the SHA-256 of packages/core/prompts/ask.md and of retro.md", async () => {
  const { prepared } = await preparedRun();
  assert.deepEqual(prepared.prompts, {
    ask: sha256(join(ROOT, "packages", "core", "prompts", "ask.md")),
    retro: sha256(join(ROOT, "packages", "core", "prompts", "retro.md")),
  });
});
