// AC80 (replaces "the retro's request offers no tools" in AC18, and AC21's "sends no second request", which now
// means no proposal request): `flight propose`'s retro request is the one AC78 gives, retried as AC79 gives; its
// proposal request still offers no tools, and is sent at most once and only when the retro, after any retry, printed
// at least one cause. It sends 2 requests in all when the retro's first reply passes, 3 when that reply is withheld
// and the second passes, and no proposal request when the retro prints no cause.

import { test } from "node:test";
import assert from "node:assert/strict";

import { MISSING_ID } from "./fixtures/events.ts";
import { GOOD, NO_CAUSE_LEFT_REPLY, RETRO_REPLY, proposalReply } from "./fixtures/propose.ts";
import { notEnoughData, rawText, retroAnswer, type Reply } from "./fixtures/replies.ts";
import { DETAIL, DETAIL_EVENTS, ev } from "./fixtures/retro.ts";
import { assertOffersOnlyTheAnswerTool, offersNoTools } from "./retro-support.ts";
import { assertNothingOffered, assertStartsWithRetro, hasProposal, propose, showP, withRetro } from "./propose-support.ts";

const WELL = { text: "AC80-WELL: small-fix went through first time", cites: [DETAIL.w.id] };
const WITHHELD = retroAnswer([{ text: "AC80-WITHHELD: rests on an id in no event", cites: [ev("x", "s1"), ev("y", "s1"), MISSING_ID] }], [WELL]);
const BAD_FORM = rawText("AC80-PROSE: escalations repeat.");

/** flight retro and flight propose on the detail log, the proposal's replies queued after the retro's. */
async function both(retroReplies: Reply[], proposalReplies: Reply[] = [proposalReply(GOOD), proposalReply(GOOD)]) {
  const { log, env, retroRun } = await withRetro(DETAIL_EVENTS, [], retroReplies);
  const run = await propose(["--log", log], { env, replies: [...retroReplies, ...proposalReplies], answer: "n" });
  return { run, retroRun };
}

test("AC80 flight propose's retro request offers only the answer tool and its proposal request none, 2 requests in all when the retro's first reply passes", async () => {
  const { run } = await both([RETRO_REPLY]);
  assert.equal(run.requests.length, 2, `flight propose should send exactly 2 requests\n${showP(run)}`);
  assertOffersOnlyTheAnswerTool(run.requests[0]!, "flight propose's retro request");
  assert.ok(offersNoTools(run.requests[1]!), `the proposal's request offers tools: ${run.requests[1]!.body.slice(0, 500)}`);
  assert.ok(hasProposal(run.stdout), `no proposal was printed\n${showP(run)}`);

  // The proposal's request is sent once, even when its reply is withheld.
  const withheldProposal = await both([RETRO_REPLY], [proposalReply({ ...GOOD, cites: [MISSING_ID] }), proposalReply(GOOD)]);
  assert.equal(withheldProposal.run.requests.length, 2, `a withheld proposal should not be asked again\n${showP(withheldProposal.run)}`);
  assert.ok(!hasProposal(withheldProposal.run.stdout), `the withheld proposal was printed\n${showP(withheldProposal.run)}`);
});

for (const [name, first] of [
  ["withheld", WITHHELD],
  ["not in the expected form", BAD_FORM],
] as const) {
  test(`AC80 when the retro's first reply is ${name} and the second passes, flight propose sends 3 requests: the retro's twice, then the proposal's`, async () => {
    const { run, retroRun } = await both([first, RETRO_REPLY]);
    assert.equal(run.requests.length, 3, `flight propose should send exactly 3 requests\n${showP(run)}`);
    assert.equal(run.requests[1]!.body, run.requests[0]!.body, "the retro's retry should have the same body as its first request");
    assertOffersOnlyTheAnswerTool(run.requests[1]!, "the retro's retry");
    assert.notEqual(run.requests[2]!.body, run.requests[0]!.body, "the third request should be the proposal's, not the retro's again");
    assert.ok(offersNoTools(run.requests[2]!), `the proposal's request offers tools: ${run.requests[2]!.body.slice(0, 500)}`);
    assertStartsWithRetro(run, retroRun);
    assert.ok(hasProposal(run.stdout), `no proposal was printed\n${showP(run)}`);
    assert.ok(!run.stdout.includes("AC80-") && !run.stderr.includes("AC80-WITHHELD") && !run.stderr.includes("AC80-PROSE"), `the failed reply's text was printed\n${showP(run)}`);
  });
}

for (const [name, retroReplies] of [
  ["withheld on both tries", [WITHHELD, WITHHELD]],
  ["withheld, then not in the expected form", [WITHHELD, BAD_FORM]],
  ["withheld, then not enough data", [WITHHELD, notEnoughData("AC80: more accepted changes")]],
  ["withheld, then a retro whose only cause spans one change", [WITHHELD, NO_CAUSE_LEFT_REPLY]],
] as const) {
  test(`AC80 when the retro's reply is ${name}, flight propose sends no proposal request and ends as flight retro does`, async () => {
    const { run, retroRun } = await both([...retroReplies]);
    assert.equal(retroRun.requests.length, 2, `flight retro should try the retro twice (AC79)\n${retroRun.stderr}`);
    assert.equal(run.requests.length, 2, `flight propose should send the retro's 2 requests and no proposal request\n${showP(run)}`);
    assert.ok(run.stdout.startsWith(retroRun.stdout), `flight propose should print what flight retro prints\n--- flight retro ---\n${retroRun.stdout}\n--- flight propose ---\n${showP(run)}`);
    assert.equal(run.code, retroRun.code, `flight propose should exit as flight retro does (${String(retroRun.code)})\n${showP(run)}`);
    assertNothingOffered(run);
  });
}
