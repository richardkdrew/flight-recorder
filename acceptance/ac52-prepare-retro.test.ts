// AC52: `retro` holds what retro() from @flight/core returns for the same events and the same reply, without
// `record`, with every citation as AC51 gives it; for kind not_enough_data, `needs`; the retro's request is sent
// after the last question's.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import * as core from "../packages/core/src/index.ts";
import { anthropicRunner } from "../apps/cli/src/model.ts";
import { openLog } from "../apps/cli/src/sqlite-log.ts";
import { FIVE_QUESTIONS, jsonl, PREPARE_LINES, QUESTION_REPLIES, RETRO_REPLY, type PublishedLine } from "./fixtures/prepare.ts";
import { notEnoughData, type Reply } from "./fixtures/replies.ts";
import { citationsFor, logOf, prepareSetup, prepareTo, readPrepared, requestText, showR } from "./prepare-support.ts";
import { API_KEY, replay } from "./support.ts";

/** What retro() returns for the data set's events and `reply`, as plain JSON. */
async function coreRetro(lines: readonly PublishedLine[], replies: readonly Reply[]): Promise<Record<string, unknown>> {
  const { log } = logOf(lines);
  const opened = openLog(log);
  assert.ok(opened.ok, "the comparison log could not be opened");
  try {
    const result = await core.retro(
      {
        log: opened.value.reader,
        model: anthropicRunner(API_KEY, replay(replies).fetch as typeof fetch),
        prompt: readFileSync(core.RETRO_PROMPT_URL, "utf8"),
        clock: () => 0,
      },
      {},
    );
    assert.ok(result.ok, `the comparison retro() failed: ${JSON.stringify(result)}`);
    return JSON.parse(JSON.stringify(result.value)) as Record<string, unknown>;
  } finally {
    opened.value.close();
  }
}

/** retro()'s value as the file must hold it: without record, each cause's and went-well item's cites as { href, id }. */
function asWritten(lines: readonly PublishedLine[], value: Record<string, unknown>): Record<string, unknown> {
  const { record: _record, ...rest } = value;
  const withLinks = (items: unknown) =>
    (items as { cites: string[] }[]).map((item) => ({ ...item, cites: citationsFor(lines, item.cites) }));
  if (rest.kind === "retro") return { ...rest, causes: withLinks(rest.causes), wentWell: withLinks(rest.wentWell) };
  return rest;
}

test("AC52 retro is what retro() returns for the same events and reply, without record, its citations as AC51 gives them", async () => {
  const { dataSet, out, env } = prepareSetup();
  const run = await prepareTo(dataSet, out, { env });
  assert.equal(run.code, 0, showR(run));
  const prepared = readPrepared(out, run);
  const expected = asWritten(PREPARE_LINES, await coreRetro(PREPARE_LINES, [RETRO_REPLY]));
  assert.equal(expected.kind, "retro", "the comparison retro should be of kind retro");
  assert.deepEqual(prepared.retro, expected);
});

test("AC52 retro has since null, leftOut, changes, otherNotes and kind, causes and wentWell, and no record", async () => {
  const { dataSet, out, env } = prepareSetup();
  const run = await prepareTo(dataSet, out, { env });
  assert.equal(run.code, 0, showR(run));
  const retro = readPrepared(out, run).retro as Record<string, unknown>;
  assert.ok(retro !== null && typeof retro === "object", "retro is not an object");
  assert.deepEqual(Object.keys(retro).sort(), ["causes", "changes", "kind", "leftOut", "otherNotes", "since", "wentWell"]);
  assert.equal(retro.since, null);
  assert.equal(retro.kind, "retro");
  const causes = retro.causes as Record<string, unknown>[];
  assert.equal(causes.length, 1, "the cause over a single change should be dropped, as retro() drops it");
  assert.deepEqual(Object.keys(causes[0]!).sort(), ["changes", "cites", "events", "text"]);
  for (const item of retro.wentWell as Record<string, unknown>[]) assert.deepEqual(Object.keys(item).sort(), ["cites", "text"]);
});

test("AC52 the retro's request is sent after the last question's", async () => {
  const { dataSet, out, env } = prepareSetup();
  const run = await prepareTo(dataSet, out, { env });
  assert.equal(run.code, 0, showR(run));
  const total = QUESTION_REPLIES.flat().length + 1;
  assert.equal(run.requests.length, total, `a full run should send ${total} requests\n${showR(run)}`);
  const last = requestText(run.requests[total - 1]!);
  assert.ok(last.includes("<retro>"), `the last request is not the retro's:\n${last.slice(0, 1000)}`);
  for (const q of FIVE_QUESTIONS) assert.ok(!last.includes(q), "the retro's request holds a question");
  for (let i = 0; i < total - 1; i++) {
    assert.ok(!requestText(run.requests[i]!).includes("<retro>"), `request ${i + 1}, before the last question's end, is the retro's`);
  }
});

/** A not_enough_data reply, for a question or the retro. */
const notEnough = (label: string): Reply => notEnoughData(`PREPARE-NOT-ENOUGH-${label}`);

// Only one accepted delivery: retro() gives not_enough_data without a model call.
const ONE_ACCEPTED = PREPARE_LINES.filter((l) => l.delivery !== null && l.delivery === PREPARE_LINES[0]!.delivery);

test("AC52 with fewer than 2 accepted changes, retro is retro()'s not_enough_data with its needs, and no retro request", async () => {
  const lines = ONE_ACCEPTED;
  const { dataSet, out, env } = prepareSetup(jsonl(lines));
  const replies = FIVE_QUESTIONS.map((_, i) => notEnough(String(i)));
  const run = await prepareTo(dataSet, out, { env, replies });
  assert.equal(run.code, 0, showR(run));
  assert.equal(run.requests.length, FIVE_QUESTIONS.length, `only the five questions' requests should be sent\n${showR(run)}`);
  const prepared = readPrepared(out, run);
  const expected = asWritten(lines, await coreRetro(lines, []));
  assert.equal(expected.kind, "not_enough_data");
  assert.deepEqual(prepared.retro, expected);
  assert.deepEqual(Object.keys(prepared.retro as object).sort(), ["changes", "kind", "leftOut", "needs", "otherNotes", "since"]);
});

test("AC52 a retro reply of not_enough_data is written as retro() gives it, with its needs", async () => {
  const { dataSet, out, env } = prepareSetup();
  const retroReply = notEnough("retro");
  const run = await prepareTo(dataSet, out, { env, replies: [...QUESTION_REPLIES.flat(), retroReply] });
  assert.equal(run.code, 0, showR(run));
  const prepared = readPrepared(out, run);
  const expected = asWritten(PREPARE_LINES, await coreRetro(PREPARE_LINES, [retroReply]));
  assert.equal(expected.kind, "not_enough_data");
  assert.deepEqual(prepared.retro, expected);
});
