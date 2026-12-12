// AC81 (existing): `flight prepare` still sends the retro's request at most twice: when both replies are withheld,
// it sends nothing after the second, prints `could not prepare: the retro` and exits 1; when the first is withheld
// and the second passes, it writes the file.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";

import { MISSING_ID } from "./fixtures/events.ts";
import { IDS, QUESTION_REPLIES, RETRO_REPLY } from "./fixtures/prepare.ts";
import { retroAnswer, retroReply } from "./fixtures/replies.ts";
import { prepareSetup, prepareTo, readPrepared, requestText, showR } from "./prepare-support.ts";
import type { Request } from "./support.ts";

const QUESTIONS = QUESTION_REPLIES.flat();
const WELL = { text: "AC81-WELL: ask-flight was accepted first time", cites: [IDS.r3] };
const WITHHELD_CALL = retroAnswer([{ text: "AC81-WITHHELD-CALL", cites: [IDS.p2, MISSING_ID] }], [WELL]);
const WITHHELD_TEXT = retroReply([{ text: "AC81-WITHHELD-TEXT", cites: [IDS.q4, MISSING_ID] }], [WELL]);

const retroRequests = (requests: readonly Request[]): number => requests.filter((r) => requestText(r).includes("<retro>")).length;

test("AC81 when both of the retro's replies are withheld, flight prepare sends nothing after the second, prints could not prepare: the retro, exit 1", async () => {
  const { dataSet, out, env } = prepareSetup();
  // A passing reply is queued third, so a third retro request would get it.
  const run = await prepareTo(dataSet, out, { env, replies: [...QUESTIONS, WITHHELD_CALL, WITHHELD_TEXT, RETRO_REPLY] });
  assert.equal(run.code, 1, showR(run));
  assert.equal(run.requests.length, QUESTIONS.length + 2, `the questions' requests and the retro's twice should be sent, and nothing after\n${showR(run)}`);
  assert.equal(retroRequests(run.requests), 2, `the retro's request should be sent twice\n${showR(run)}`);
  assert.ok(run.stderr.split("\n").includes("could not prepare: the retro"), `stderr has no line "could not prepare: the retro"\n${showR(run)}`);
  assert.ok(!existsSync(out), "a file was written");
});

test("AC81 when the retro's first reply is withheld and the second passes, flight prepare writes the file", async () => {
  const { dataSet, out, env } = prepareSetup();
  const run = await prepareTo(dataSet, out, { env, replies: [...QUESTIONS, WITHHELD_CALL, RETRO_REPLY, RETRO_REPLY] });
  assert.equal(run.code, 0, showR(run));
  assert.equal(run.requests.length, QUESTIONS.length + 2, showR(run));
  assert.equal(retroRequests(run.requests), 2, `the retro's request should be sent twice\n${showR(run)}`);
  const retro = JSON.stringify(readPrepared(out, run).retro);
  assert.ok(retro.includes("PREPARE-CAUSE: builds waited on the owner."), `the retry's retro should be written\n${retro}`);
  assert.ok(!retro.includes("AC81-WITHHELD"), `the withheld reply was written\n${retro}`);
});
