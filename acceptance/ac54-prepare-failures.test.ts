// AC54, as the owner corrected it: when a question or the retro is withheld by the citation check or its reply is
// rejected (not in the expected form), `flight prepare` sends that step's request once more, with every check
// unchanged, and a retry that succeeds carries on to the next step. Only when the retry also fails, or on any other
// failure (the cap of model calls, the timeout, a failed model call), does it send no further request, print on
// stderr `could not prepare: "<question>"` (or `could not prepare: the retro`) and on the next line the line
// `flight ask` (or `flight retro`) prints for that failure, and exit 1; on Ctrl-C it prints `stopped: cancelled`
// and exits 130. In every case a file already at <file> keeps its bytes, and when none was there none is created.
//
// A question's step is `ask()` for that question, so its retry starts the question again: its first request is the
// question's first request, and it is served the replies after the failed attempt's.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";

import { ALL_REPLIES, EXPECTED, FIVE_QUESTIONS, IDS, PREPARE_LINES, QUESTION_REPLIES, R, RETRO_REPLY } from "./fixtures/prepare.ts";
import { HANG, answer, rawText, retroReply, toolUse, type Reply } from "./fixtures/replies.ts";
import { MISSING_ID } from "./fixtures/events.ts";
import {
  askFailureLine,
  prepareSetup,
  prepareTo,
  readPrepared,
  requestText,
  retroFailureLine,
  showR,
  type PrepareRun,
} from "./prepare-support.ts";
import { sha256 } from "./support.ts";

const EARLIER = '{"an": "earlier prepared file, which must keep its bytes"}\n';

/** The question that fails in each case: the second, so the first has already been answered. */
const FAILING = 1;
const QUESTION = FIVE_QUESTIONS[FAILING]!;
const before = QUESTION_REPLIES.slice(0, FAILING).flat();
const after = QUESTION_REPLIES.slice(FAILING + 1).flat();
const questionReplies = QUESTION_REPLIES.flat();

type Case = {
  readonly name: string;
  /** The failing attempt's own replies. */
  readonly replies: readonly Reply[];
  readonly limits?: Record<string, number>;
};

/** Failures that are tried once more: withheld by the citation check, or a reply not in the expected form. */
const RETRIED: Case[] = [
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
    name: "the reply is not in the expected form",
    replies: [rawText("PREPARE-BAD: this is not the JSON the prompt asks for")],
  },
];
const WITHHELD = RETRIED[0]!;
const BAD_FORM = RETRIED[3]!;

/** Failures that are not tried again. */
const NOT_RETRIED: (Case & { readonly sent: number; readonly served: readonly Reply[] })[] = [
  {
    name: "the question reaches its cap of 10 model calls",
    // An 11th reply is there to be served, so a further request would show.
    replies: Array.from({ length: 11 }, () => toolUse("read_delivery", { delivery: R })),
    served: [...before, ...Array.from({ length: 11 }, () => toolUse("read_delivery", { delivery: R })), ...QUESTION_REPLIES[FAILING]!, ...after],
    sent: 10,
  },
  {
    name: "the question reaches its timeout",
    replies: [HANG],
    served: [...before, HANG, ...QUESTION_REPLIES[FAILING]!, ...after],
    sent: 1,
    limits: { timeoutSeconds: 1 },
  },
  {
    // The replay has no reply left for the request and answers with an API error; any further request is answered
    // the same way, and still counted.
    name: "the model call fails",
    replies: [],
    served: [...before],
    sent: 1,
  },
];

async function run(replies: readonly Reply[], earlier: boolean, limits?: Record<string, number>) {
  const setup = prepareSetup();
  let hash: string | null = null;
  if (earlier) {
    writeFileSync(setup.out, EARLIER);
    hash = sha256(setup.out);
  }
  const r = await prepareTo(setup.dataSet, setup.out, limits ? { env: setup.env, replies, limits } : { env: setup.env, replies });
  return { ...setup, run: r, hash };
}

function assertFileAsBefore(out: string, hash: string | null, r: PrepareRun): void {
  if (hash === null) assert.ok(!existsSync(out), `a file was created at <file>\n${showR(r)}`);
  else assert.equal(sha256(out), hash, `the file already at <file> changed\n${showR(r)}`);
}

const couldNot = (r: PrepareRun): string[] => r.stderr.split("\n").filter((l) => l.startsWith("could not prepare:"));

/** The line after the `could not prepare:` line, which must be exactly `first` and the only such line. */
function lineAfter(r: PrepareRun, first: string): string | undefined {
  assert.deepEqual(couldNot(r), [first], `stderr should hold exactly one could not prepare: line, "${first}"\n${showR(r)}`);
  const lines = r.stderr.split("\n");
  return lines[lines.indexOf(first) + 1];
}

function assertNoLaterStep(r: PrepareRun): void {
  for (const req of r.requests) {
    for (const later of FIVE_QUESTIONS.slice(FAILING + 1)) assert.ok(!requestText(req).includes(later), `a later question was sent\n${showR(r)}`);
    assert.ok(!requestText(req).includes("<retro>"), `the retro was sent\n${showR(r)}`);
  }
}

/** The retry's first request is the step's first request, sent once more. */
function assertResent(r: PrepareRun, first: number, retry: number): void {
  assert.ok(r.requests.length > retry, `the step was not sent once more\n${showR(r)}`);
  assert.equal(requestText(r.requests[retry]!), requestText(r.requests[first]!), `the retry's first request is not the step's request\n${showR(r)}`);
}

// Questions: tried once more, failing again.

for (const c of RETRIED) {
  for (const earlier of [false, true]) {
    test(`AC54 when ${c.name} and again on its one retry, flight prepare stops: could not prepare and flight ask's line, exit 1${earlier ? ", an earlier file keeping its bytes" : ""}`, { timeout: 60_000 }, async () => {
      // A third attempt's and the later steps' replies are there to be served, so a request after the retry would show.
      const replies = [...before, ...c.replies, ...c.replies, ...QUESTION_REPLIES[FAILING]!, ...after, RETRO_REPLY];
      const { run: r, out, hash } = await run(replies, earlier);
      assert.equal(r.code, 1, showR(r));
      assert.equal(r.requests.length, before.length + 2 * c.replies.length, `it should send the question twice and nothing after\n${showR(r)}`);
      assertResent(r, before.length, before.length + c.replies.length);
      assertNoLaterStep(r);
      const expectedLine = await askFailureLine(PREPARE_LINES, QUESTION, c.replies);
      assert.equal(lineAfter(r, `could not prepare: "${QUESTION}"`), expectedLine, showR(r));
      assertFileAsBefore(out, hash, r);
    });
  }
}

// Questions: tried once more, succeeding.

for (const c of RETRIED) {
  test(`AC54 when ${c.name} and its one retry succeeds, flight prepare carries on to the next step and writes the file`, { timeout: 60_000 }, async () => {
    const replies = [...before, ...c.replies, ...QUESTION_REPLIES[FAILING]!, ...after, RETRO_REPLY];
    const { run: r, out } = await run(replies, false);
    assert.equal(r.code, 0, showR(r));
    assert.equal(r.requests.length, replies.length, `every reply should be used: the retry, the later questions and the retro\n${showR(r)}`);
    assertResent(r, before.length, before.length + c.replies.length);
    assert.deepEqual(couldNot(r), [], `a retry that succeeds prints no could not prepare: line\n${showR(r)}`);
    const prepared = readPrepared(out, r);
    const answers = prepared.answers as { question?: unknown; kind?: unknown; text?: unknown }[];
    assert.ok(Array.isArray(answers) && answers.length === FIVE_QUESTIONS.length, `the file should hold every answer\n${showR(r)}`);
    const expected = EXPECTED[FAILING]!;
    assert.equal(answers[FAILING]!.question, QUESTION);
    assert.equal(answers[FAILING]!.kind, expected.kind);
    if (expected.kind === "answer") assert.equal(answers[FAILING]!.text, expected.text, "the retry's answer should be written");
    assert.ok(JSON.stringify(prepared.retro).includes("PREPARE-CAUSE: builds waited on the owner."), "the retro should be written");
  });
}

// Questions: the retry fails another way, and its failure is the one printed.

test("AC54 when an answer is withheld and its retry's reply is not in the expected form, flight prepare prints the retry's failure line, exit 1", { timeout: 60_000 }, async () => {
  const replies = [...before, ...WITHHELD.replies, ...BAD_FORM.replies, ...QUESTION_REPLIES[FAILING]!, ...after, RETRO_REPLY];
  const { run: r, out } = await run(replies, false);
  assert.equal(r.code, 1, showR(r));
  assert.equal(r.requests.length, before.length + WITHHELD.replies.length + BAD_FORM.replies.length, showR(r));
  assertNoLaterStep(r);
  const expectedLine = await askFailureLine(PREPARE_LINES, QUESTION, BAD_FORM.replies);
  assert.equal(lineAfter(r, `could not prepare: "${QUESTION}"`), expectedLine, showR(r));
  assertFileAsBefore(out, null, r);
});

test("AC54 when a reply is not in the expected form and its retry's model call fails, flight prepare sends nothing more and prints the failed call's line, exit 1", { timeout: 60_000 }, async () => {
  const replies = [...before, ...BAD_FORM.replies];
  const { run: r, out } = await run(replies, false);
  assert.equal(r.code, 1, showR(r));
  assert.equal(r.requests.length, before.length + BAD_FORM.replies.length + 1, `it should try the question once more, and only once\n${showR(r)}`);
  assertResent(r, before.length, before.length + BAD_FORM.replies.length);
  const expectedLine = await askFailureLine(PREPARE_LINES, QUESTION, []);
  assert.equal(lineAfter(r, `could not prepare: "${QUESTION}"`), expectedLine, showR(r));
  assertFileAsBefore(out, null, r);
});

// Questions: failures that are not tried again.

for (const c of NOT_RETRIED) {
  test(`AC54 when ${c.name}, flight prepare does not retry: no further request, could not prepare and flight ask's line, exit 1`, { timeout: 60_000 }, async () => {
    const { run: r, out, hash } = await run(c.served, false, c.limits);
    assert.equal(r.code, 1, showR(r));
    assert.equal(r.requests.length, before.length + c.sent, `it should stop after the failing question's ${c.sent} request(s)\n${showR(r)}`);
    assertNoLaterStep(r);
    const expectedLine = await askFailureLine(PREPARE_LINES, QUESTION, c.replies, c.limits);
    assert.equal(lineAfter(r, `could not prepare: "${QUESTION}"`), expectedLine, showR(r));
    assertFileAsBefore(out, hash, r);
  });
}

test("AC54 when a question fails without a retry, a file already at <file> keeps its bytes", { timeout: 60_000 }, async () => {
  const c = NOT_RETRIED[0]!;
  const { run: r, out, hash } = await run(c.served, true, c.limits);
  assert.equal(r.code, 1, showR(r));
  assertFileAsBefore(out, hash, r);
});

test("AC54 when the first question fails and again on its retry, nothing more is sent and no file is created", async () => {
  const bad = rawText("PREPARE-BAD-FIRST: not JSON");
  const replies = [bad, bad, ...ALL_REPLIES];
  const { run: r, out } = await run(replies, false);
  assert.equal(r.code, 1, showR(r));
  assert.equal(r.requests.length, 2, showR(r));
  assertResent(r, 0, 1);
  const expectedLine = await askFailureLine(PREPARE_LINES, FIVE_QUESTIONS[0]!, [bad]);
  assert.equal(lineAfter(r, `could not prepare: "${FIVE_QUESTIONS[0]!}"`), expectedLine, showR(r));
  assertFileAsBefore(out, null, r);
});

// The retro.

const RETRO_RETRIED: { name: string; reply: Reply }[] = [
  {
    name: "the retro's reply cites an id that is not in the data it was sent",
    reply: retroReply([{ text: "PREPARE-RETRO-WITHHELD", cites: [IDS.p2, MISSING_ID] }], [{ text: "fine", cites: [IDS.r3] }]),
  },
  { name: "the retro's reply is not in the expected form", reply: rawText("PREPARE-RETRO-BAD: not JSON") },
];
const RETRO_START = questionReplies.length;

for (const c of RETRO_RETRIED) {
  for (const earlier of [false, true]) {
    test(`AC54 when ${c.name} and again on its one retry, flight prepare prints could not prepare: the retro and flight retro's line, exit 1${earlier ? ", an earlier file keeping its bytes" : ""}`, async () => {
      // A third reply is there to be served, so a request after the retry would show.
      const replies = [...questionReplies, c.reply, c.reply, RETRO_REPLY];
      const { run: r, out, hash } = await run(replies, earlier);
      assert.equal(r.code, 1, showR(r));
      assert.equal(r.requests.length, RETRO_START + 2, `every question and the retro twice should be sent, and nothing after\n${showR(r)}`);
      assertResent(r, RETRO_START, RETRO_START + 1);
      const expectedLine = await retroFailureLine(PREPARE_LINES, [c.reply]);
      assert.equal(lineAfter(r, "could not prepare: the retro"), expectedLine, showR(r));
      assertFileAsBefore(out, hash, r);
    });
  }

  test(`AC54 when ${c.name} and its one retry succeeds, flight prepare writes the file with the retry's retro`, async () => {
    const replies = [...questionReplies, c.reply, RETRO_REPLY];
    const { run: r, out } = await run(replies, false);
    assert.equal(r.code, 0, showR(r));
    assert.equal(r.requests.length, replies.length, showR(r));
    assertResent(r, RETRO_START, RETRO_START + 1);
    assert.deepEqual(couldNot(r), [], `a retry that succeeds prints no could not prepare: line\n${showR(r)}`);
    const prepared = readPrepared(out, r);
    const retro = JSON.stringify(prepared.retro);
    assert.ok(retro.includes("PREPARE-CAUSE: builds waited on the owner."), `the retry's retro should be written\n${retro}`);
    assert.ok(!retro.includes("PREPARE-RETRO-"), `the failed reply should not be written\n${retro}`);
  });
}

test("AC54 when the retro is withheld and its retry's reply is not in the expected form, flight prepare prints the retry's failure line, exit 1", async () => {
  const [withheld, bad] = RETRO_RETRIED.map((c) => c.reply) as [Reply, Reply];
  const replies = [...questionReplies, withheld, bad, RETRO_REPLY];
  const { run: r, out } = await run(replies, false);
  assert.equal(r.code, 1, showR(r));
  assert.equal(r.requests.length, RETRO_START + 2, showR(r));
  const expectedLine = await retroFailureLine(PREPARE_LINES, [bad]);
  assert.equal(lineAfter(r, "could not prepare: the retro"), expectedLine, showR(r));
  assertFileAsBefore(out, null, r);
});

const RETRO_NOT_RETRIED: { name: string; served: readonly Reply[]; replies: readonly Reply[]; limits?: Record<string, number> }[] = [
  // The replay has no reply left for the retro's request and answers with an API error.
  { name: "the retro's model call fails", served: [...questionReplies], replies: [] },
  { name: "the retro reaches its timeout", served: [...questionReplies, HANG, RETRO_REPLY], replies: [HANG], limits: { timeoutSeconds: 1 } },
];

for (const c of RETRO_NOT_RETRIED) {
  for (const earlier of [false, true]) {
    test(`AC54 when ${c.name}, flight prepare does not retry: could not prepare: the retro and flight retro's line, exit 1${earlier ? ", an earlier file keeping its bytes" : ""}`, { timeout: 60_000 }, async () => {
      const { run: r, out, hash } = await run(c.served, earlier, c.limits);
      assert.equal(r.code, 1, showR(r));
      assert.equal(r.requests.length, RETRO_START + 1, `the retro should be sent once, and nothing after\n${showR(r)}`);
      const expectedLine = await retroFailureLine(PREPARE_LINES, c.replies, c.limits);
      assert.equal(lineAfter(r, "could not prepare: the retro"), expectedLine, showR(r));
      assertFileAsBefore(out, hash, r);
    });
  }
}

// Ctrl-C.

for (const earlier of [false, true]) {
  test(`AC54 on Ctrl-C while a question waits on the model, flight prepare prints stopped: cancelled and exits 130${earlier ? ", an earlier file keeping its bytes" : ", creating no file"}`, { timeout: 60_000 }, async () => {
    const replies = [...before, HANG, ...after];
    const setup = prepareSetup();
    let hash: string | null = null;
    if (earlier) {
      writeFileSync(setup.out, EARLIER);
      hash = sha256(setup.out);
    }
    const r = await prepareTo(setup.dataSet, setup.out, { env: setup.env, replies, abortAfterRequests: before.length + 1 });
    assert.equal(r.code, 130, showR(r));
    assert.ok(r.stderr.split("\n").includes("stopped: cancelled"), `stderr has no line "stopped: cancelled"\n${showR(r)}`);
    assert.equal(r.requests.length, before.length + 1, `nothing should be sent after Ctrl-C\n${showR(r)}`);
    assertFileAsBefore(setup.out, hash, r);
  });
}
