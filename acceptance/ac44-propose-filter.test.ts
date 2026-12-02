// AC44 (existing): `flight propose` still withholds a proposal whose problem holds `/Users/x`, `~/a`, `./a` or
// `a@b.co`, or the last path segment of a project in the log, with the same stderr lines as before, and still
// prints one whose change holds `and/or`.
//
// The filter moves from propose.ts to private-detail.ts in this change; these check its behaviour did not move
// with it. The log is the flight-propose fixtures' (acceptance/fixtures/propose.ts), run with --since 2026-11-01.

import { test } from "node:test";
import assert from "node:assert/strict";

import { GOOD, PROPOSE_EVENTS, RETRO_REPLY, SINCE, proposalReply, type Proposal } from "./fixtures/propose.ts";
import { assertNothingOffered, assertStartsWithRetro, propose, proposalSection, showP, stderrFrom, withRetro } from "./propose-support.ts";

const ARGS = ["--since", SINCE];

async function proposeWith(p: Proposal) {
  const { log, env, retroRun } = await withRetro(PROPOSE_EVENTS, ARGS, [RETRO_REPLY]);
  const run = await propose([...ARGS, "--log", log], { env, replies: [RETRO_REPLY, proposalReply(p)] });
  return { run, retroRun };
}

const PATH = "proposal withheld: it holds private detail: a path";
const EMAIL = "proposal withheld: it holds private detail: an email address";
const PROJECT = "proposal withheld: it holds private detail: the project ";

const CASES: [string, string, string][] = [
  ["/Users/x", "The notes in /Users/x were stale before each run.", PATH],
  ["~/a", "The owner kept ~/a open while the run waited.", PATH],
  ["./a", "The owner ran ./a before every run.", PATH],
  ["a@b.co", "Nobody read the mail sent to a@b.co about the stops.", EMAIL],
  ["the last path segment of a project in the log (beta-site)", "The beta-site runs waited a day on the owner.", `${PROJECT}beta-site`],
  ["the last path segment of a project in the log with events only before --since (delta-tools)", "The Delta-Tools runs stopped too.", `${PROJECT}delta-tools`],
];

for (const [name, problem, expected] of CASES) {
  test(`AC44 flight propose still withholds a proposal whose problem holds ${name}: '${expected}', exit 1`, async () => {
    const { run, retroRun } = await proposeWith({ ...GOOD, problem });
    assert.equal(run.code, 1, showP(run));
    assertStartsWithRetro(run, retroRun);
    assertNothingOffered(run);
    assert.equal(stderrFrom(run, "proposal withheld: "), expected, showP(run));
    assert.ok(!run.stdout.includes(problem), `the problem was printed\n${showP(run)}`);
  });
}

test("AC44 flight propose still prints a proposal whose change holds and/or", async () => {
  const p: Proposal = { ...GOOD, change: "Have orc send a notification and/or an email when a run stops for the owner." };
  const { run, retroRun } = await proposeWith(p);
  assertStartsWithRetro(run, retroRun);
  assert.ok(!run.stderr.includes("proposal withheld"), `the proposal was withheld\n${showP(run)}`);
  const section = proposalSection(run.stdout, run);
  assert.equal(section.heading, `## Proposal: ${p.title}`, showP(run));
  assert.ok(section.lines.includes(`The change: ${p.change}`), `the change was not printed as written\n${showP(run)}`);
});
