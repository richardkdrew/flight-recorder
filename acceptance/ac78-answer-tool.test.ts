// AC78 (replaces "offering no tools" in AC12 and AC26): `flight retro`'s request offers exactly one tool, named
// `answer`, whose `input_schema` requires `kind`, with the values `retro` and `not_enough_data`, and the request has
// no `tool_choice`. When the reply's first `answer` call holds a retro that passes the citation check, it is
// printed as AC12 gives it and `flight retro` exits 0, whatever text or later `answer` call the same message holds;
// a reply given as JSON text with no call is read as before.

import { test } from "node:test";
import assert from "node:assert/strict";

import { MISSING_ID } from "./fixtures/events.ts";
import { CAUSE_A, CAUSE_B, CAUSE_D, CAUSE_DROPPED, CAUSE_F, NO_CAUSE_LEFT_REPLY, PRINTED_CAUSES, RETRO_REPLY, WELL_1, WELL_2 } from "./fixtures/propose.ts";
import { answerCall, contentReply, retroAnswer, type Reply } from "./fixtures/replies.ts";
import { DETAIL_EVENTS, DETAIL_HEADINGS } from "./fixtures/retro.ts";
import { CAUSES, assertOffersOnlyTheAnswerTool, changeHeadings, listItems, retro, retroSetup, sectionOf } from "./retro-support.ts";
import { show, type Run } from "./support.ts";

/** AC12's causes and what went well, in the order AC12's reply gives them. */
const AC12_CAUSES = [CAUSE_A, CAUSE_DROPPED, CAUSE_F, CAUSE_B, CAUSE_D];
const AC12_WELL = [WELL_1, WELL_2];
const AC12_INPUT = { kind: "retro", causes: AC12_CAUSES, went_well: AC12_WELL };

async function detailRetro(replies: Reply[]): Promise<Run> {
  const { log, env } = retroSetup(DETAIL_EVENTS);
  return retro(["--log", log], { env, replies });
}

/** The retro as AC12 gives it: the change sections, then AC12's 4 causes with their counts, in order. */
function assertAc12Retro(run: Run): void {
  assert.equal(run.code, 0, show(run));
  assert.deepEqual(changeHeadings(run.stdout), DETAIL_HEADINGS, `the detail log's 3 accepted changes should have sections\n${show(run)}`);
  const items = listItems(sectionOf(run, CAUSES));
  assert.equal(items.length, PRINTED_CAUSES.length, `"## ${CAUSES}" should list AC12's 4 causes\n${show(run)}`);
  for (const [i, [cause, counts]] of PRINTED_CAUSES.entries()) {
    assert.ok(items[i]!.startsWith(`${cause.text} ${counts}`), `cause ${String(i + 1)} should be "${cause.text} ${counts}...": ${items[i]!}`);
  }
}

test("AC78 flight retro's request offers exactly one tool, answer, requiring kind (retro or not_enough_data), and sends no tool_choice", async () => {
  const run = await detailRetro([retroAnswer(AC12_CAUSES, AC12_WELL)]);
  assert.ok(run.requests.length >= 1, show(run));
  assertOffersOnlyTheAnswerTool(run.requests[0]!, "flight retro's request");
});

test("AC78 a retro given as the reply's answer call is printed as AC12 gives it, exit 0", async () => {
  const run = await detailRetro([retroAnswer(AC12_CAUSES, AC12_WELL)]);
  assertAc12Retro(run);
  assert.equal(run.requests.length, 1, show(run));
});

test("AC78 the first answer call is the reply, whatever text or later answer call the same message holds", async () => {
  const draft = contentReply([
    // Text holding another retro, as a draft would: it must not be read.
    { type: "text", text: `Here is a draft. ${JSON.stringify({ kind: "retro", causes: [CAUSE_DROPPED], went_well: [WELL_2] })} Wait, corrected reply:` },
    answerCall(AC12_INPUT),
    // A later call whose citation check would fail: it must not be read either.
    answerCall({ kind: "retro", causes: [{ text: "AC78-LATER-CALL: rests on nothing sent", cites: [MISSING_ID] }], went_well: AC12_WELL }),
  ]);
  const run = await detailRetro([draft]);
  assertAc12Retro(run);
  assert.equal(run.requests.length, 1, show(run));
  assert.ok(!run.stdout.includes("AC78-LATER-CALL") && !run.stderr.includes("AC78-LATER-CALL"), `the later call was printed\n${show(run)}`);
});

test("AC78 a reply given as JSON text with no call prints the same retro as the same reply given as an answer call", async () => {
  const asCall = await detailRetro([retroAnswer(AC12_CAUSES, AC12_WELL)]);
  const asText = await detailRetro([RETRO_REPLY]);
  assertAc12Retro(asCall);
  assertAc12Retro(asText);
  assert.equal(asText.stdout, asCall.stdout, `the text reply and the answer call should print the same retro\n--- as a call ---\n${asCall.stdout}\n--- as text ---\n${asText.stdout}`);
  // A text reply whose retro prints no cause is read too, so the reply is not merely ignored.
  const noCause = await detailRetro([NO_CAUSE_LEFT_REPLY]);
  assert.equal(noCause.code, 0, show(noCause));
  assert.equal(listItems(sectionOf(noCause, CAUSES)).length, 0, `the text reply's retro should print no cause\n${show(noCause)}`);
});
