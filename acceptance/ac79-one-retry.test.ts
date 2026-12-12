// AC79 (replaces AC13's single request for a withheld reply or one not in the expected form): when `flight retro`'s
// reply is withheld or not in the expected form, it sends exactly one more request, with the same body. When that
// reply passes, it prints the retro as AC12 gives it and exits 0; when it fails too, it prints the change sections
// and the stderr line AC13 gives for that second failure, and exits 1; it never sends a third. A timeout, a failed
// model call, Ctrl-C and data over the 200 KB cap send no further request. stderr holds one `flight: model=` line
// for each request sent, in the order sent, and the text of neither reply reaches stdout or stderr.

import { test } from "node:test";
import assert from "node:assert/strict";

import { MISSING_ID } from "./fixtures/events.ts";
import { RETRO_REPLY } from "./fixtures/propose.ts";
import { HANG, answerCall, contentReply, rawText, retroAnswer, retroReply, type Reply } from "./fixtures/replies.ts";
import { ALPHA_PATH, BETA_PATH, DETAIL, DETAIL_EVENTS, DETAIL_HEADINGS, byTime, delivery, ev, friction } from "./fixtures/retro.ts";
import { flightPrepare } from "./prepare-support.ts";
import { CAUSES, WENT_WELL, changeHeadings, otherStderrLines, recordLines, retro, retroSetup, sections } from "./retro-support.ts";
import { show, type Run } from "./support.ts";

const WELL = { text: "AC79-WELL: small-fix went through first time", cites: [DETAIL.w.id] };

/** Withheld: a cause citing an id in no event. */
const WITHHELD = retroAnswer([{ text: "AC79-WITHHELD-MISSING: rests on an id in no event", cites: [ev("x", "s1"), ev("y", "s1"), MISSING_ID] }], [WELL]);
/** Withheld: a cause citing an event of a delivery the retro did not cover. */
const WITHHELD_OTHER = retroReply([{ text: "AC79-WITHHELD-OTHER: rests on an uncovered delivery", cites: [ev("x", "s1"), ev("z", "rules")] }], [WELL]);
/** Not in the expected form: text that is not JSON. */
const PROSE = rawText("AC79-PROSE: the causes are escalations and slow answers.");
/** Not in the expected form: an answer call whose input is not a retro. */
const BAD_CALL = contentReply([answerCall({ kind: "retro", causes: "AC79-BAD-CALL: not a list" })]);

const MARKERS = ["AC79-WITHHELD-MISSING", "AC79-WITHHELD-OTHER", "AC79-PROSE", "AC79-BAD-CALL", "AC79-WELL"];

const WITHHELD_LINE = (id: string): string => `causes withheld: ${id}`;
const BAD_FORM_LINE = "stopped: the model's reply was not in the expected form";

async function detailRetro(replies: Reply[], limits?: Record<string, number>): Promise<Run> {
  const { log, env } = retroSetup(DETAIL_EVENTS);
  return retro(["--log", log], { env, replies, ...(limits ? { limits } : {}) });
}

/** AC12's retro, from one passing reply: what a retried retro must print. */
async function ac12Stdout(): Promise<string> {
  const run = await detailRetro([RETRO_REPLY]);
  assert.equal(run.code, 0, show(run));
  return run.stdout;
}

function assertNoReplyText(run: Run): void {
  for (const marker of MARKERS) {
    assert.ok(!run.stdout.includes(marker), `"${marker}", a reply's text, reached stdout\n${show(run)}`);
    assert.ok(!run.stderr.includes(marker), `"${marker}", a reply's text, reached stderr\n${show(run)}`);
  }
}

function assertSectionsOnly(run: Run): void {
  assert.equal(run.code, 1, show(run));
  assert.deepEqual(changeHeadings(run.stdout), DETAIL_HEADINGS, `the change sections should still be printed\n${show(run)}`);
  const headings = sections(run.stdout).map((s) => s.heading);
  assert.ok(!headings.includes(CAUSES) && !headings.includes(WENT_WELL), `causes or what went well were printed\n${show(run)}`);
}

/** A withheld first reply is sent once more: the contrast for the failures that are not. */
async function assertWithheldIsRetried(): Promise<void> {
  const run = await detailRetro([WITHHELD, RETRO_REPLY]);
  assert.equal(run.requests.length, 2, `a withheld reply should be sent once more\n${show(run)}`);
}

for (const [name, first] of [
  ["withheld (an answer call citing an id in no event)", WITHHELD],
  ["withheld (JSON text citing a delivery the retro did not cover)", WITHHELD_OTHER],
  ["text that is not JSON", PROSE],
  ["an answer call that is not in the expected form", BAD_CALL],
] as const) {
  test(`AC79 when the first reply is ${name}, flight retro sends the same request once more and prints the retry's retro as AC12 gives it, exit 0`, async () => {
    const expected = await ac12Stdout();
    // A third reply is there to be served, so a third request would show.
    const run = await detailRetro([first, RETRO_REPLY, RETRO_REPLY]);
    assert.equal(run.requests.length, 2, `flight retro should send exactly 2 requests\n${show(run)}`);
    assert.equal(run.requests[1]!.body, run.requests[0]!.body, "the retry's request should have the same body as the first");
    assert.equal(run.code, 0, show(run));
    assert.equal(run.stdout, expected, `stdout should be the retro AC12 gives\n${show(run)}`);
    const records = recordLines(run.stderr);
    assert.equal(records.length, 2, `stderr should hold one flight: model= line per request\n${show(run)}`);
    assert.ok(!records[0]!.includes("outcome=retro") && records[1]!.includes("outcome=retro"), `the record lines should be in the order sent, the passing retry's last\n${show(run)}`);
    assertNoReplyText(run);
  });
}

for (const [name, replies, line] of [
  ["withheld, then not in the expected form", [WITHHELD, PROSE], BAD_FORM_LINE],
  ["not in the expected form, then withheld", [BAD_CALL, WITHHELD], WITHHELD_LINE(MISSING_ID)],
  ["withheld for one id, then for another", [WITHHELD, WITHHELD_OTHER], WITHHELD_LINE(ev("z", "rules"))],
  ["not in the expected form twice", [PROSE, BAD_CALL], BAD_FORM_LINE],
] as const) {
  test(`AC79 when the reply is ${name}, flight retro prints the change sections and the second failure's line, sends no third request, exit 1`, async () => {
    const run = await detailRetro([...replies, RETRO_REPLY]);
    assert.equal(run.requests.length, 2, `flight retro should send exactly 2 requests, never a third\n${show(run)}`);
    assert.equal(run.requests[1]!.body, run.requests[0]!.body, "the retry's request should have the same body as the first");
    assertSectionsOnly(run);
    assert.deepEqual(otherStderrLines(run.stderr), [line], `stderr should hold the second failure's line, and no other but the record lines\n${show(run)}`);
    assert.equal(recordLines(run.stderr).length, 2, `stderr should hold one flight: model= line per request\n${show(run)}`);
    assertNoReplyText(run);
  });
}

test("AC79 a timeout sends no further request, where a withheld reply is sent again", { timeout: 60_000 }, async () => {
  await assertWithheldIsRetried();
  const run = await detailRetro([HANG, RETRO_REPLY], { timeoutSeconds: 2 });
  assert.equal(run.requests.length, 1, `a timeout should not be retried\n${show(run)}`);
  assertSectionsOnly(run);
  assert.ok(run.stderr.includes("stopped: no answer within 2 seconds"), show(run));
  assert.equal(recordLines(run.stderr).length, 1, `stderr should hold one flight: model= line per request\n${show(run)}`);
});

test("AC79 a failed model call sends no further request, where a withheld reply is sent again", async () => {
  await assertWithheldIsRetried();
  // The replay has no reply for any request and answers each with an API error.
  const run = await detailRetro([]);
  assert.equal(run.requests.length, 1, `a failed model call should not be retried\n${show(run)}`);
  assertSectionsOnly(run);
  assert.ok(run.stderr.includes("stopped: the model call failed"), show(run));
  assert.equal(recordLines(run.stderr).length, 1, `stderr should hold one flight: model= line per request\n${show(run)}`);
});

test("AC79 Ctrl-C sends no further request, where a withheld reply is sent again", { timeout: 60_000 }, async () => {
  await assertWithheldIsRetried();
  const { log, env } = retroSetup(DETAIL_EVENTS);
  const run = await flightPrepare(["retro", "--log", log], { env, replies: [HANG, RETRO_REPLY], abortAfterRequests: 1 });
  assert.equal(run.code, 130, `Ctrl-C should exit 130\n${run.stderr}`);
  assert.equal(run.requests.length, 1, `nothing should be sent after Ctrl-C\n${run.stderr}`);
});

test("AC79 data over the 200 KB cap sends no request at all, where a withheld reply is sent again", async () => {
  await assertWithheldIsRetried();
  const one = delivery("ac79-cap-one", ALPHA_PATH, "cap-one");
  const two = delivery("ac79-cap-two", BETA_PATH, "cap-two");
  const events = byTime([
    one.command("build", "2026-11-10 10:00", "build", "succeeded"),
    one.decided("accept", "2026-11-10 12:00", "accepted"),
    friction("ac79-cap-note", "2026-11-11 09:00", ALPHA_PATH, "the cap note: " + "é".repeat(120_000)),
    two.command("build", "2026-11-12 10:00", "build", "succeeded"),
    two.decided("accept", "2026-11-12 12:00", "accepted"),
  ]);
  const { log, env } = retroSetup(events);
  const run = await retro(["--log", log], { env, replies: [WITHHELD, RETRO_REPLY] });
  const brief = show(run).slice(0, 3000);
  assert.equal(run.requests.length, 0, `no request should be sent over the cap\n${brief}`);
  assert.equal(run.code, 1, brief);
  assert.ok(run.stderr.includes("over the 200 KB limit for one request"), `stderr should give the cap's line\n${run.stderr.slice(0, 2000)}`);
});
