// AC76: the instructions `flight retro`, `flight propose` and `flight prepare` send for the retro hold the sentence
// below, word for word, and still hold the sentence of AC69.

import { test } from "node:test";
import assert from "node:assert/strict";

import { notEnoughData } from "./fixtures/replies.ts";
import { DETAIL_EVENTS } from "./fixtures/retro.ts";
import { systemText } from "./counted-support.ts";
import { preparedRun, requestText } from "./prepare-support.ts";
import { propose, showP } from "./propose-support.ts";
import { retro, retroSetup } from "./retro-support.ts";
import { show, type Request } from "./support.ts";

const SENTENCE =
  'Take each number you write, and each "every", "all" or "most", from the facts of the changes it is about, never from counting events yourself.';
const AC69_SENTENCE = "State only what the events you cite show: never a failure, a cause or an owner action that they do not record.";

function assertBothSentences(request: Request, command: string): void {
  const instructions = systemText(request);
  assert.ok(instructions.includes(SENTENCE), `the instructions ${command} sends for the retro do not hold the sentence:\n${SENTENCE}`);
  assert.ok(instructions.includes(AC69_SENTENCE), `the instructions ${command} sends for the retro no longer hold AC69's sentence`);
}

test("AC76 the instructions flight retro sends hold the sentence, and still AC69's", async () => {
  const { log, env } = retroSetup(DETAIL_EVENTS);
  const run = await retro(["--log", log], { env, replies: [notEnoughData("anything")] });
  assert.ok(run.requests.length >= 1, show(run));
  assertBothSentences(run.requests[0]!, "flight retro");
});

test("AC76 the instructions flight propose sends for the retro hold the sentence, and still AC69's", async () => {
  const { log, env } = retroSetup(DETAIL_EVENTS);
  const run = await propose(["--log", log], { env, replies: [notEnoughData("anything")], answer: "n" });
  assert.ok(run.requests.length >= 1, showP(run));
  assert.ok(requestText(run.requests[0]!).includes("<retro>"), "flight propose's first request should be the retro's");
  assertBothSentences(run.requests[0]!, "flight propose");
});

test("AC76 the instructions flight prepare sends for the retro hold the sentence, and still AC69's", async () => {
  const { run } = await preparedRun();
  const request = run.requests.at(-1)!;
  assert.ok(requestText(request).includes("<retro>"), "flight prepare's last request should be the retro's");
  assertBothSentences(request, "flight prepare");
});
