// AC89: `flight ask`, `flight retro`, `flight propose` and `flight prepare` still send every request with `model`
// `claude-sonnet-5-5` and print their `flight: model=claude-sonnet-5-5` record lines, and a file `flight prepare`
// writes still has `model` `claude-sonnet-5-5`.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { DETAIL_EVENTS, GOOD_PROPOSAL, RETRO_REPLY, toolsThenAnswer } from "./fixtures/live.ts";
import { QUESTION_REPLIES } from "./fixtures/prepare.ts";
import { prepareSetup, prepareTo } from "./prepare-support.ts";
import { propose } from "./propose-support.ts";
import { retroSetup } from "./retro-support.ts";
import { flight, lines, setup, type Request } from "./support.ts";

const SONNET = "claude-sonnet-5-5";
const QUESTION = "Which delivery took longest?";

type Ran = { code: number; stdout: string; stderr: string; requests: Request[] };

function show(run: Ran): string {
  return `exit ${String(run.code)}, ${String(run.requests.length)} request(s)\n--- stdout ---\n${run.stdout.slice(0, 2000)}\n--- stderr ---\n${run.stderr}`;
}

/** Every request has model claude-sonnet-5-5, and stderr has `records` record lines, each naming it. */
function assertSonnet(run: Ran, records: number, what: string): void {
  assert.ok(run.requests.length > 0, `${what} sent no request\n${show(run)}`);
  for (const [i, request] of run.requests.entries()) {
    const body = JSON.parse(request.body) as { model?: unknown };
    assert.equal(body.model, SONNET, `${what}: request ${String(i + 1)} has model ${String(body.model)}\n${show(run)}`);
  }
  const recordLines = lines(run.stderr).filter((l) => l.startsWith("flight: model="));
  assert.equal(recordLines.length, records, `${what} should print ${String(records)} record line(s)\n${show(run)}`);
  for (const line of recordLines) {
    assert.ok(line.startsWith(`flight: model=${SONNET} `), `${what}: the record line names another model: ${line}`);
  }
}

test("AC89 flight ask still sends every request with model claude-sonnet-5-5 and prints its flight: model=claude-sonnet-5-5 line", async () => {
  const { log, env } = setup();
  const run = await flight(["ask", QUESTION, "--log", log], { env, replies: toolsThenAnswer(2) });
  assert.equal(run.code, 0, show(run));
  assert.equal(run.requests.length, 3, show(run));
  assertSonnet(run, 1, "flight ask");
});

test("AC89 flight retro still sends its request with model claude-sonnet-5-5 and prints its flight: model=claude-sonnet-5-5 line", async () => {
  const { log, env } = retroSetup(DETAIL_EVENTS);
  const run = await flight(["retro", "--log", log], { env, replies: [RETRO_REPLY] });
  assert.equal(run.code, 0, show(run));
  assertSonnet(run, 1, "flight retro");
});

test("AC89 flight propose still sends every request with model claude-sonnet-5-5 and prints its flight: model=claude-sonnet-5-5 lines", async () => {
  const { log, env } = retroSetup(DETAIL_EVENTS);
  const run = await propose(["--log", log], { env, replies: [RETRO_REPLY, GOOD_PROPOSAL], answer: "n" });
  assert.equal(run.requests.length, 2, show(run));
  assertSonnet(run, 2, "flight propose");
});

test("AC89 flight prepare still sends every request with model claude-sonnet-5-5, prints its record lines, and writes model claude-sonnet-5-5", async () => {
  const { dataSet, out, env } = prepareSetup();
  const run = await prepareTo(dataSet, out, { env });
  assert.equal(run.code, 0, show(run));
  // One record line for each question and one for the retro.
  assertSonnet(run, QUESTION_REPLIES.length + 1, "flight prepare");
  const prepared = JSON.parse(readFileSync(out, "utf8")) as { model?: unknown };
  assert.equal(prepared.model, SONNET, `the prepared file has model ${String(prepared.model)}`);
});
