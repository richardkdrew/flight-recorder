// Outcome 002, criteria 3, 4 and 7, for `flight propose` on a factory log: its confirmed proposal is opened on the
// factory's repository, richardkdrew/agentic-software-factory-v3, and it rests on the retro `flight retro` gives.
// (On a log of orc's events it is still opened on orc's: AC23, and 002.8 in 002-orc-log-unchanged.test.ts.)

import { test } from "node:test";
import assert from "node:assert/strict";

import type { Event } from "./fixtures/events.ts";
import { inLogOrder, ORC_EVENTS, RETIRED_EVENTS } from "./fixtures/factory.ts";
import { ORC_ACCEPTANCES, ORC_NOTE, PROPOSAL, RANGE, RETRO, RETRO_ON_FACTORY, SMALL } from "./fixtures/factory-retro.ts";
import { proposalReply } from "./fixtures/propose.ts";
import { retroReply } from "./fixtures/replies.ts";
import { sorted } from "./factory-log-support.ts";
import { deliveriesOf, FACTORY_V3_REPO } from "./factory-retro-support.ts";
import { assertStartsWithRetro, hasProposal, issueBody, propose, showP, withRetro, type Gh, type ProposeRun } from "./propose-support.ts";
import { retroSetup } from "./retro-support.ts";
import { lines } from "./support.ts";

const ORC_REPO = "richardkdrew/agentic-orc-factory";
const URL = `https://github.com/${FACTORY_V3_REPO}/issues/7`;
const OPENED: Gh = { kind: "exited", code: 0, stdout: `${URL}\n`, stderr: "" };

function proposeOn(events: readonly Event[], answer: string | null): Promise<ProposeRun> {
  const { log, env } = retroSetup(events);
  return propose(["--log", log], { env, replies: [RETRO_ON_FACTORY, proposalReply(PROPOSAL)], answer, gh: OPENED });
}

/** It asked to open the issue on the factory's repository, ran one `gh` that does, and printed its address. */
function assertOpenedOnV3(run: ProposeRun): void {
  assert.equal(run.code, 0, showP(run));
  assert.equal(run.answers.length, 1, `it should ask once\n${showP(run)}`);
  assert.ok(run.answers[0]!.stderr.includes(`Open this proposal as an issue on ${FACTORY_V3_REPO}? [y/N] `), `the question should name ${FACTORY_V3_REPO}\n${showP(run)}`);
  assert.equal(run.runs.length, 1, `exactly one command should run\n${showP(run)}`);
  assert.equal(run.runs[0]!.file, "gh", showP(run));
  assert.deepEqual(run.runs[0]!.args, ["issue", "create", "--repo", FACTORY_V3_REPO, "--title", PROPOSAL.title, "--body-file", "-"], showP(run));
  assert.equal(run.runs[0]!.input.trimEnd(), issueBody(run.answers[0]!.stdout, run), "the issue's body should be the proposal as printed");
  assert.ok(lines(run.stdout).includes(`opened: ${URL}`), showP(run));
  assert.ok(!run.stderr.includes(ORC_REPO), `stderr names orc's repository\n${showP(run)}`);
}

test("002.3 on a factory log flight propose, once confirmed, opens its proposal on richardkdrew/agentic-software-factory-v3", async () => {
  assertOpenedOnV3(await proposeOn(RETRO, "y"));
});

test("002.3 on a factory log that also holds orc's events and retired ones, flight propose opens its proposal on richardkdrew/agentic-software-factory-v3", async () => {
  assertOpenedOnV3(await proposeOn(inLogOrder([...RETRO, ...RETIRED_EVENTS, ...ORC_EVENTS, ...ORC_ACCEPTANCES, ORC_NOTE]), "y"));
});

for (const [name, answer] of [
  ["the answer is no", "n"],
  ["there is no terminal", null],
] as const) {
  test(`002.3 on a factory log flight propose opens nothing when ${name}`, async () => {
    const run = await proposeOn(RETRO, answer);
    assert.equal(run.code, 0, showP(run));
    assert.ok(hasProposal(run.stdout), `the proposal should be printed\n${showP(run)}`);
    assert.equal(run.runs.length, 0, `it ran a command\n${showP(run)}`);
  });
}

const { again, second, before, start, later } = SMALL;

for (const [what, args, covered] of [
  ["the last 5 outcomes the Owner made Complete", [], [second, before, start, later, again]],
  ["the outcomes the Owner made Complete since --since", ["--since", "2026-10-09"], [start, later, again]],
] as const) {
  test(`002.7 flight propose covers ${what}, and prints the retro flight retro prints`, async () => {
    const cites = [start.events[1]!.id, later.events[1]!.id];
    const retroSays = retroReply([{ text: "002-CAUSE: both took a build of each task", cites }], []);
    const { log, env, retroRun } = await withRetro(RANGE, [...args], [retroSays]);
    const run = await propose([...args, "--log", log], { env, replies: [retroSays, proposalReply({ ...PROPOSAL, cites })], answer: "n" });
    assert.equal(run.code, 0, showP(run));
    assert.deepEqual(sorted(deliveriesOf(run)), sorted(covered.map((s) => s.name)), showP(run));
    assertStartsWithRetro(run, retroRun);
    assert.ok(hasProposal(run.stdout), `the proposal should be printed\n${showP(run)}`);
  });
}
