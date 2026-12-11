// AC69: the instructions `flight retro` and `flight prepare` send for the retro hold one sentence, word for word.

import { test } from "node:test";
import assert from "node:assert/strict";

import { notEnoughData } from "./fixtures/replies.ts";
import { DETAIL_EVENTS } from "./fixtures/retro.ts";
import { systemText } from "./counted-support.ts";
import { preparedRun, requestText } from "./prepare-support.ts";
import { retro, retroSetup } from "./retro-support.ts";
import { show } from "./support.ts";

const SENTENCE = "State only what the events you cite show: never a failure, a cause or an owner action that they do not record.";

test("AC69 the instructions flight retro sends hold the sentence", async () => {
  const { log, env } = retroSetup(DETAIL_EVENTS);
  const run = await retro(["--log", log], { env, replies: [notEnoughData("anything")] });
  assert.equal(run.requests.length, 1, show(run));
  assert.ok(systemText(run.requests[0]!).includes(SENTENCE), "the retro's instructions do not hold the sentence");
});

test("AC69 the instructions flight prepare sends for the retro hold the sentence", async () => {
  const { run } = await preparedRun();
  const request = run.requests.at(-1)!;
  assert.ok(requestText(request).includes("<retro>"), "flight prepare's last request should be the retro's");
  assert.ok(systemText(request).includes(SENTENCE), "the retro's instructions do not hold the sentence");
});
