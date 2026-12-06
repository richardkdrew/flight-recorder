// AC54: when a question ends in anything but an answer that passes the citation check or `not enough data yet`
// (withheld, the cap of model calls, the timeout, a reply not in the expected form, a failed model call), or the
// retro ends in a failure, `flight prepare` sends no further request, prints on stderr
// `could not prepare: "<question>"` (or `could not prepare: the retro`) and on the next line the line
// `flight ask` (or `flight retro`) prints for that failure, and exits 1; on Ctrl-C it prints `stopped: cancelled`
// and exits 130. In every case a file already at <file> keeps its bytes, and when none was there none is created.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";

import { FIVE_QUESTIONS, IDS, PREPARE_LINES, QUESTION_REPLIES, R } from "./fixtures/prepare.ts";
import { HANG, answer, rawText, retroReply, toolUse, type Reply } from "./fixtures/replies.ts";
import { MISSING_ID } from "./fixtures/events.ts";
import { askFailureLine, prepareSetup, prepareTo, requestText, retroFailureLine, showR, type PrepareRun } from "./prepare-support.ts";
import { sha256 } from "./support.ts";

const EARLIER = '{"an": "earlier prepared file, which must keep its bytes"}\n';

/** The question that fails in each case: the second, so the first has already been answered. */
const FAILING = 1;
const before = QUESTION_REPLIES.slice(0, FAILING).flat();

type Case = {
  readonly name: string;
  /** The failing question's own replies. */
  readonly replies: readonly Reply[];
  readonly limits?: Record<string, number>;
};

const QUESTION_FAILS: Case[] = [
  {
    name: "an answer citing an id no tool returned for the question is withheld",
    replies: [toolUse("read_delivery", { delivery: R }), answer("PREPARE-WITHHELD: cites what it did not read.", [IDS.r1, IDS.p1])],
  },
  {
    name: "an answer citing an id in no line of the data set is withheld",
    replies: [toolUse("read_delivery", { delivery: R }), answer("PREPARE-MISSING: cites what is not there.", [MISSING_ID])],
  },
  {
    name: "an answer that cites nothing is withheld",
    replies: [toolUse("read_delivery", { delivery: R }), answer("PREPARE-NOTHING: cites nothing.", [])],
  },
  {
    name: "the question reaches its cap of 10 model calls",
    replies: Array.from({ length: 11 }, () => toolUse("read_delivery", { delivery: R })),
  },
  {
    name: "the question reaches its timeout",
    replies: [HANG],
    limits: { timeoutSeconds: 1 },
  },
  {
    name: "the reply is not in the expected form",
    replies: [rawText("PREPARE-BAD: this is not the JSON the prompt asks for")],
  },
  {
    // The replay has no reply left for the request and answers with an API error.
    name: "the model call fails",
    replies: [],
  },
];

/** Requests the failing question sends before it stops, given its replies. */
function sentBy(c: Case): number {
  if (c.name.includes("cap of 10")) return 10;
  return Math.max(c.replies.length, 1);
}

async function failingRun(replies: readonly Reply[], earlier: boolean, limits?: Record<string, number>) {
  const setup = prepareSetup();
  let hash: string | null = null;
  if (earlier) {
    writeFileSync(setup.out, EARLIER);
    hash = sha256(setup.out);
  }
  const run = await prepareTo(setup.dataSet, setup.out, limits ? { env: setup.env, replies, limits } : { env: setup.env, replies });
  return { ...setup, run, hash };
}

function assertFileAsBefore(out: string, hash: string | null, run: PrepareRun): void {
  if (hash === null) assert.ok(!existsSync(out), `a file was created at <file>\n${showR(run)}`);
  else assert.equal(sha256(out), hash, `the file already at <file> changed\n${showR(run)}`);
}

/** The line after the one that is exactly `first`, which must be on stderr. */
function lineAfter(run: PrepareRun, first: string): string | undefined {
  const lines = run.stderr.split("\n");
  const at = lines.indexOf(first);
  assert.ok(at >= 0, `stderr has no line "${first}"\n${showR(run)}`);
  return lines[at + 1];
}

for (const c of QUESTION_FAILS) {
  test(`AC54 when ${c.name}, flight prepare stops: no further request, could not prepare and flight ask's line, exit 1`, { timeout: 60_000 }, async () => {
    const question = FIVE_QUESTIONS[FAILING]!;
    // Later questions' and the retro's replies are there to be served, so a request after the failure would show.
    const replies = [...before, ...c.replies, ...QUESTION_REPLIES.slice(FAILING + 1).flat()];
    const { run, out, hash } = await failingRun(c.name.includes("model call fails") ? [...before] : replies, false, c.limits);
    assert.equal(run.code, 1, showR(run));
    const expected = before.length + sentBy(c);
    assert.equal(run.requests.length, expected, `it should stop after the failing question's ${sentBy(c)} request(s)\n${showR(run)}`);
    for (const r of run.requests) {
      for (const later of FIVE_QUESTIONS.slice(FAILING + 1)) assert.ok(!requestText(r).includes(later), "a later question was sent");
      assert.ok(!requestText(r).includes("<retro>"), "the retro was sent");
    }
    const expectedLine = await askFailureLine(PREPARE_LINES, question, c.name.includes("model call fails") ? [] : c.replies, c.limits);
    assert.equal(lineAfter(run, `could not prepare: "${question}"`), expectedLine, showR(run));
    assertFileAsBefore(out, hash, run);
  });
}

test("AC54 when a question fails, a file already at <file> keeps its bytes", { timeout: 60_000 }, async () => {
  const c = QUESTION_FAILS[0]!;
  const { run, out, hash } = await failingRun([...before, ...c.replies], true);
  assert.equal(run.code, 1, showR(run));
  assertFileAsBefore(out, hash, run);
});

test("AC54 when the first question fails, nothing more is sent and no file is created", async () => {
  const replies = [rawText("PREPARE-BAD-FIRST: not JSON"), ...QUESTION_REPLIES.flat()];
  const { run, out } = await failingRun(replies, false);
  assert.equal(run.code, 1, showR(run));
  assert.equal(run.requests.length, 1, showR(run));
  const expectedLine = await askFailureLine(PREPARE_LINES, FIVE_QUESTIONS[0]!, [rawText("PREPARE-BAD-FIRST: not JSON")]);
  assert.equal(lineAfter(run, `could not prepare: "${FIVE_QUESTIONS[0]!}"`), expectedLine, showR(run));
  assertFileAsBefore(out, null, run);
});

const RETRO_FAILS: { name: string; reply: Reply }[] = [
  {
    name: "the retro's reply cites an id that is not in the data it was sent",
    reply: retroReply([{ text: "PREPARE-RETRO-WITHHELD", cites: [IDS.p2, MISSING_ID] }], [{ text: "fine", cites: [IDS.r3] }]),
  },
  { name: "the retro's reply is not in the expected form", reply: rawText("PREPARE-RETRO-BAD: not JSON") },
];

for (const c of RETRO_FAILS) {
  for (const earlier of [false, true]) {
    test(`AC54 when ${c.name}, flight prepare prints could not prepare: the retro and flight retro's line, exit 1${earlier ? ", an earlier file keeping its bytes" : ""}`, async () => {
      const replies = [...QUESTION_REPLIES.flat(), c.reply];
      const { run, out, hash } = await failingRun(replies, earlier);
      assert.equal(run.code, 1, showR(run));
      assert.equal(run.requests.length, replies.length, `every question and the retro should be sent, and nothing after\n${showR(run)}`);
      const expectedLine = await retroFailureLine(PREPARE_LINES, [c.reply]);
      assert.equal(lineAfter(run, "could not prepare: the retro"), expectedLine, showR(run));
      assertFileAsBefore(out, hash, run);
    });
  }
}

for (const earlier of [false, true]) {
  test(`AC54 on Ctrl-C while a question waits on the model, flight prepare prints stopped: cancelled and exits 130${earlier ? ", an earlier file keeping its bytes" : ", creating no file"}`, { timeout: 60_000 }, async () => {
    const replies = [...before, HANG, ...QUESTION_REPLIES.slice(FAILING + 1).flat()];
    const setup = prepareSetup();
    let hash: string | null = null;
    if (earlier) {
      writeFileSync(setup.out, EARLIER);
      hash = sha256(setup.out);
    }
    const run = await prepareTo(setup.dataSet, setup.out, { env: setup.env, replies, abortAfterRequests: before.length + 1 });
    assert.equal(run.code, 130, showR(run));
    assert.ok(run.stderr.split("\n").includes("stopped: cancelled"), `stderr has no line "stopped: cancelled"\n${showR(run)}`);
    assert.equal(run.requests.length, before.length + 1, `nothing should be sent after Ctrl-C\n${showR(run)}`);
    assertFileAsBefore(setup.out, hash, run);
  });
}
